/**
 * Chiffrement d'une sauvegarde par mot de passe (S2).
 *
 * - Clé : PBKDF2-SHA256 (600 000 itérations, sel aléatoire de 16 octets) → AES-256.
 * - Chiffrement : AES-GCM, nonce aléatoire de 12 octets, authentifié (toute
 *   altération du fichier ou mot de passe erroné fait échouer le déchiffrement).
 * - Les paramètres (sel, itérations, version) sont liés au message comme
 *   données authentifiées additionnelles : les modifier invalide le fichier.
 * Rien ici n'est secret hormis le mot de passe : le format est public.
 */

export const VAULT_FORMAT = 'gazpro-vault';
export const VAULT_VERSION = 1;
export const VAULT_ITERATIONS = 600_000;
/** Plafond accepté à la lecture : évite qu'un fichier piégé fige l'appareil. */
const VAULT_MAX_ITERATIONS = 5_000_000;
export const MIN_PASSPHRASE_LENGTH = 8;

export interface VaultEnvelope {
  format: typeof VAULT_FORMAT;
  version: number;
  kdf: 'PBKDF2-SHA256';
  cipher: 'AES-256-GCM';
  iterations: number;
  salt: string;
  iv: string;
  data: string;
}

export class WrongPassphraseError extends Error {
  constructor() {
    super('Mot de passe incorrect, ou fichier chiffré altéré.');
    this.name = 'WrongPassphraseError';
  }
}

function subtle(): SubtleCrypto {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('Le chiffrement n’est pas disponible sur cet appareil (HTTPS requis).');
  }
  return crypto.subtle;
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}

function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function aad(version: number, iterations: number, salt: string): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(`${VAULT_FORMAT}|${version}|PBKDF2-SHA256|${iterations}|${salt}`);
}

async function deriveKey(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
): Promise<CryptoKey> {
  const material = await subtle().importKey(
    'raw',
    new TextEncoder().encode(passphrase.normalize('NFKC')),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return subtle().deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export function isVaultEnvelope(value: unknown): value is VaultEnvelope {
  if (!value || typeof value !== 'object') return false;
  const v = value as Partial<VaultEnvelope>;
  return (
    v.format === VAULT_FORMAT &&
    typeof v.version === 'number' &&
    typeof v.iterations === 'number' &&
    typeof v.salt === 'string' &&
    typeof v.iv === 'string' &&
    typeof v.data === 'string'
  );
}

export async function encryptText(plain: string, passphrase: string): Promise<VaultEnvelope> {
  if (passphrase.length < MIN_PASSPHRASE_LENGTH) {
    throw new Error(`Le mot de passe doit contenir au moins ${MIN_PASSPHRASE_LENGTH} caractères.`);
  }
  const saltBytes = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const salt = toBase64(saltBytes);
  const key = await deriveKey(passphrase, saltBytes, VAULT_ITERATIONS);
  const cipher = await subtle().encrypt(
    {
      name: 'AES-GCM',
      iv,
      additionalData: aad(VAULT_VERSION, VAULT_ITERATIONS, salt),
    },
    key,
    new TextEncoder().encode(plain),
  );
  return {
    format: VAULT_FORMAT,
    version: VAULT_VERSION,
    kdf: 'PBKDF2-SHA256',
    cipher: 'AES-256-GCM',
    iterations: VAULT_ITERATIONS,
    salt,
    iv: toBase64(iv),
    data: toBase64(new Uint8Array(cipher)),
  };
}

export async function decryptText(envelope: VaultEnvelope, passphrase: string): Promise<string> {
  if (envelope.version !== VAULT_VERSION) {
    throw new Error('Version de chiffrement inconnue : mettez GazPro à jour avant d’importer.');
  }
  if (
    !Number.isInteger(envelope.iterations) ||
    envelope.iterations < 100_000 ||
    envelope.iterations > VAULT_MAX_ITERATIONS
  ) {
    throw new Error('Fichier chiffré invalide (paramètres hors limites).');
  }
  let salt: Uint8Array<ArrayBuffer>;
  let iv: Uint8Array<ArrayBuffer>;
  let data: Uint8Array<ArrayBuffer>;
  try {
    salt = fromBase64(envelope.salt);
    iv = fromBase64(envelope.iv);
    data = fromBase64(envelope.data);
  } catch {
    throw new Error('Fichier chiffré invalide (encodage illisible).');
  }
  if (iv.length !== 12 || salt.length < 8) {
    throw new Error('Fichier chiffré invalide (paramètres incohérents).');
  }
  const key = await deriveKey(passphrase, salt, envelope.iterations);
  try {
    const plain = await subtle().decrypt(
      {
        name: 'AES-GCM',
        iv,
        additionalData: aad(envelope.version, envelope.iterations, envelope.salt),
      },
      key,
      data,
    );
    return new TextDecoder().decode(plain);
  } catch {
    throw new WrongPassphraseError();
  }
}
