/**
 * Sauvegarde facultative sur Google Drive, à la demande, sans serveur.
 *
 * - Connexion par Google Identity Services : jeton d'accès d'une heure, gardé en mémoire seulement.
 * - Portée `drive.file` : l'application ne voit que les fichiers qu'elle a créés elle-même.
 * - Le fichier envoyé est toujours la sauvegarde chiffrée (mot de passe choisi par l'utilisateur).
 * - Rien n'est chargé depuis Google tant que la fonction n'est pas activée sur l'appareil.
 */
import { recordAudit } from '../db/audit';
import { assertRoleCan, saveSettings } from '../db/db';
import { backupFileName, exportBackupBlob } from './backup';
import { MIN_PASSPHRASE_LENGTH } from './vault';

/**
 * Identifiant client OAuth « application Web » : public, il identifie le projet Google Cloud et
 * n'autorise rien sans la connexion de l'utilisateur. L'origine du site doit figurer dans ses
 * « origines JavaScript autorisées ».
 */
const CLIENT_ID: string =
  import.meta.env?.VITE_GOOGLE_CLIENT_ID ||
  '187113968960-e4olo5rv5u8km7ma2pde33mjh511sovd.apps.googleusercontent.com';

const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const GIS_URL = 'https://accounts.google.com/gsi/client';
const FOLDER_NAME = 'GazPro — sauvegardes';
const FOLDER_MIME = 'application/vnd.google-apps.folder';
const APP_TAG = 'gazpro-backup';
const FOLDER_TAG = 'gazpro-folder';
/** Copies gardées sur Drive **par appareil** ; les plus anciennes vont à la corbeille. */
export const DRIVE_KEEP = 10;
const ENABLED_KEY = 'gazpro.drive.enabled';
const DEVICE_KEY = 'gazpro.drive.device';
/** Durée de jeton exigée au clic : de quoi saisir le mot de passe sans rouvrir Google. */
const CLICK_MARGIN_MS = 5 * 60_000;

export interface DriveBackupFile {
  id: string;
  name: string;
  createdTime: string;
  size?: string;
  appProperties?: { app?: string; device?: string; kind?: string };
  parents?: string[];
}

interface TokenResponse {
  access_token?: string;
  expires_in?: number | string;
  scope?: string;
  error?: string;
}

interface GoogleOAuth {
  initTokenClient(config: {
    client_id: string;
    scope: string;
    prompt?: string;
    callback: (response: TokenResponse) => void;
    error_callback?: (error: { type?: string }) => void;
  }): { requestAccessToken(): void };
}

type GoogleWindow = Window & { google?: { accounts?: { oauth2?: GoogleOAuth } } };

/** Activation propre à l'appareil : volontairement hors des réglages sauvegardés. */
export function isDriveEnabled(): boolean {
  try {
    return localStorage.getItem(ENABLED_KEY) === '1';
  } catch {
    return false;
  }
}

export function setDriveEnabled(enabled: boolean): void {
  try {
    if (enabled) localStorage.setItem(ENABLED_KEY, '1');
    else localStorage.removeItem(ENABLED_KEY);
  } catch {
    // Stockage indisponible : l'activation ne sera simplement pas mémorisée.
  }
  if (!enabled) forgetDriveToken();
}

let memoryDevice = '';

/**
 * Identifiant de cet appareil. Chaque appareil a sa propre base : la rotation ne doit jamais
 * toucher les copies d'un autre. Hors des réglages sauvegardés, pour ne pas suivre une restauration.
 */
export function driveDeviceId(): string {
  try {
    const stored = localStorage.getItem(DEVICE_KEY);
    if (stored) return stored;
  } catch {
    // Stockage indisponible : identifiant valable pour cette session seulement.
  }
  memoryDevice ||= crypto.randomUUID();
  try {
    localStorage.setItem(DEVICE_KEY, memoryDevice);
  } catch {
    // Idem.
  }
  return memoryDevice;
}

const deviceKind = () =>
  typeof navigator !== 'undefined' && /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)
    ? 'Téléphone'
    : 'Ordinateur';

const oauth = () => (window as GoogleWindow).google?.accounts?.oauth2;

let gisPromise: Promise<GoogleOAuth> | null = null;

/**
 * Charge la bibliothèque de connexion Google. À appeler avant le clic : la fenêtre de connexion
 * n'est autorisée par le navigateur que si elle suit immédiatement un geste de l'utilisateur.
 */
export function loadGoogleSignIn(): Promise<GoogleOAuth> {
  const ready = oauth();
  if (ready) return Promise.resolve(ready);
  gisPromise ??= new Promise<GoogleOAuth>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = GIS_URL;
    script.async = true;
    const fail = () => {
      script.remove();
      gisPromise = null;
      reject(new Error('Impossible de joindre Google. Vérifiez la connexion internet.'));
    };
    script.onload = () => {
      const loaded = oauth();
      if (loaded) resolve(loaded);
      else fail();
    };
    script.onerror = fail;
    document.head.appendChild(script);
  });
  return gisPromise;
}

let token: { value: string; expiresAt: number } | null = null;
/** Change à chaque oubli : une connexion commencée avant ne doit plus rien mémoriser. */
let tokenGeneration = 0;

/** Adresse du compte Google connecté : en mémoire seulement, jamais enregistrée ni sauvegardée. */
let account: string | null = null;
const accountListeners = new Set<() => void>();

function setAccount(next: string | null): void {
  if (next === account) return;
  account = next;
  for (const listener of accountListeners) listener();
}

export const driveAccount = () => account;

export function subscribeDriveAccount(listener: () => void): () => void {
  accountListeners.add(listener);
  return () => void accountListeners.delete(listener);
}

/** Demande à Google à qui appartient le Drive connecté. Une simple information : l'échec est toléré. */
export async function loadDriveAccount(): Promise<string | null> {
  const generation = tokenGeneration;
  try {
    const response = await request(`${API}/about?fields=user(emailAddress)`);
    const body = await readBody<{ user?: { emailAddress?: string } }>(response.json());
    if (generation === tokenGeneration) setAccount(body.user?.emailAddress ?? null);
  } catch {
    return null;
  }
  return account;
}

/** À la déconnexion et au verrouillage : la personne suivante ne doit pas hériter du compte Google. */
export function forgetDriveToken(): void {
  token = null;
  tokenGeneration += 1;
  setAccount(null);
}

/** Ouvre si besoin la fenêtre Google et renvoie un jeton d'accès valide. */
export async function connectDrive(minValidityMs = CLICK_MARGIN_MS): Promise<string> {
  if (token && token.expiresAt > Date.now() + minValidityMs) return token.value;
  const generation = tokenGeneration;
  const client = await loadGoogleSignIn();
  return new Promise<string>((resolve, reject) => {
    client
      .initTokenClient({
        client_id: CLIENT_ID,
        scope: SCOPE,
        // Appareil partagé : la personne choisit son compte au lieu d'hériter de celui du navigateur.
        prompt: 'select_account',
        callback: (response) => {
          if (response.error || !response.access_token) {
            reject(new Error('Connexion Google refusée.'));
          } else if (response.scope && !response.scope.split(' ').includes(SCOPE)) {
            reject(new Error('L’accès à Google Drive n’a pas été accordé : recommencez et cochez la case.'));
          } else if (generation !== tokenGeneration) {
            reject(new Error('Session GazPro fermée pendant la connexion : recommencez.'));
          } else {
            token = {
              value: response.access_token,
              expiresAt: Date.now() + Number(response.expires_in ?? 3600) * 1000,
            };
            resolve(token.value);
          }
        },
        error_callback: (error) => {
          reject(
            new Error(
              error?.type === 'popup_closed'
                ? 'Fenêtre Google fermée avant la fin.'
                : 'La fenêtre Google n’a pas pu s’ouvrir. Autorisez les fenêtres surgissantes, ou ouvrez GazPro dans le navigateur.',
            ),
          );
        },
      })
      .requestAccessToken();
  });
}

async function request(url: string, init: RequestInit = {}): Promise<Response> {
  // En cours d'opération, tout jeton encore valable sert : il n'y a plus de clic pour rouvrir Google.
  const access = await connectDrive(0);
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${access}`);
  let response: Response;
  try {
    response = await fetch(url, { ...init, headers });
  } catch {
    throw new Error(UNREACHABLE);
  }
  if (response.ok) return response;
  if (response.status === 401) {
    token = null;
    setAccount(null);
    throw new Error('Connexion Google expirée : recommencez.');
  }
  const detail = await response
    .json()
    .then((body: { error?: { message?: string } }) => body.error?.message ?? '')
    .catch(() => '');
  throw new Error(`Google Drive a refusé l’opération (${response.status}). ${detail}`.trim());
}

const UNREACHABLE = 'Google Drive injoignable. Vérifiez la connexion internet.';

/** Lit le corps d'une réponse : la connexion peut aussi tomber à ce moment-là. */
async function readBody<T>(read: Promise<T>): Promise<T> {
  try {
    return await read;
  } catch {
    throw new Error(UNREACHABLE);
  }
}

async function listTagged(tag: string, device?: string): Promise<DriveBackupFile[]> {
  const own = device ? ` and appProperties has { key='device' and value='${device}' }` : '';
  const query = new URLSearchParams({
    q: `appProperties has { key='app' and value='${tag}' }${own} and trashed=false`,
    orderBy: 'createdTime desc',
    pageSize: '100',
    fields: 'files(id,name,createdTime,size,appProperties,parents)',
  });
  const response = await request(`${API}/files?${query}`);
  const body = await readBody<{ files?: DriveBackupFile[] }>(response.json());
  return body.files ?? [];
}

/** Sauvegardes présentes sur Drive, la plus récente d'abord. */
export function listDriveBackups(): Promise<DriveBackupFile[]> {
  return listTagged(APP_TAG);
}

const SEEN_KEY = 'gazpro.drive.seen.';
const seenFallback = new Map<string, string>();

/**
 * Repère « jusqu'où cet appareil est à jour » : date de la dernière copie envoyée ou restaurée.
 * Rangé par dossier Drive (un par compte Google), propre à l'appareil, hors sauvegarde.
 */
export function markDriveSeen(folder: string | undefined, createdTime: string): void {
  seenFallback.set(folder ?? '', createdTime);
  try {
    localStorage.setItem(SEEN_KEY + (folder ?? ''), createdTime);
  } catch {
    // Stockage indisponible : repère valable pour cette session seulement.
  }
}

function driveSeen(folder: string | undefined): string {
  try {
    const stored = localStorage.getItem(SEEN_KEY + (folder ?? ''));
    if (stored) return stored;
  } catch {
    // Idem.
  }
  return seenFallback.get(folder ?? '') ?? '';
}

/**
 * La copie la plus récente si elle vient d'un autre appareil et que celui-ci ne l'a pas encore
 * reprise : envoyer sans la regarder ferait passer des données en retard pour les dernières.
 */
export async function findNewerDriveBackup(): Promise<DriveBackupFile | null> {
  const [latest] = await listDriveBackups();
  if (!latest || latest.appProperties?.device === driveDeviceId()) return null;
  const seen = driveSeen(latest.parents?.[0]);
  return seen && Date.parse(latest.createdTime) <= Date.parse(seen) ? null : latest;
}

async function folderId(): Promise<string> {
  const [existing] = await listTagged(FOLDER_TAG);
  if (existing) return existing.id;
  const response = await request(`${API}/files?fields=id`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: FOLDER_NAME, mimeType: FOLDER_MIME, appProperties: { app: FOLDER_TAG } }),
  });
  return (await readBody<{ id: string }>(response.json())).id;
}

/** Chiffre la base et l'envoie sur Drive ; les copies de cet appareil au-delà de `DRIVE_KEEP` vont à la corbeille. */
export async function uploadToDrive(passphrase: string): Promise<void> {
  assertRoleCan(undefined, 'backup.export');
  if (passphrase.length < MIN_PASSPHRASE_LENGTH) {
    throw new Error(`Le mot de passe doit contenir au moins ${MIN_PASSPHRASE_LENGTH} caractères.`);
  }
  const parent = await folderId();
  // La date retenue est celle de l'instantané, pas celle de la fin de l'envoi.
  const takenAt = new Date().toISOString();
  const blob = await exportBackupBlob(passphrase);
  const device = driveDeviceId();
  // Envoi « reprenable » : l'envoi simple est limité à 5 Mo.
  const session = await request(`${UPLOAD}/files?uploadType=resumable&fields=id,createdTime`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify({
      name: backupFileName({ passphrase }),
      parents: [parent],
      appProperties: { app: APP_TAG, device, kind: deviceKind() },
    }),
  });
  const target = session.headers.get('Location');
  if (!target) throw new Error('Google Drive n’a pas ouvert l’envoi. Réessayez.');
  const sent = await request(target, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: blob });
  // La copie est arrivée : une réponse illisible ne doit pas faire croire à un échec.
  await recordAudit({ action: 'export', entity: 'backup', summary: 'Sauvegarde chiffrée envoyée sur Google Drive' });
  const created = await sent
    .json()
    .then((body: { createdTime?: string }) => body.createdTime)
    .catch(() => undefined);
  markDriveSeen(parent, created ?? takenAt);
  await saveSettings({ lastBackupAt: takenAt });

  // Le ménage n'est pas vital : son échec ne doit pas faire croire que la copie a échoué.
  try {
    for (const old of (await listTagged(APP_TAG, device)).slice(DRIVE_KEEP)) {
      await request(`${API}/files/${encodeURIComponent(old.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trashed: true }),
      });
    }
  } catch {
    // La prochaine sauvegarde refera le ménage.
  }
}

/** Contenu d'une sauvegarde Drive (encore chiffré). L'import garde ses propres contrôles. */
export async function downloadFromDrive(id: string): Promise<string> {
  assertRoleCan(undefined, 'backup.import');
  const response = await request(`${API}/files/${encodeURIComponent(id)}?alt=media`);
  return readBody(response.text());
}
