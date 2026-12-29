/**
 * Verrou des opérations qui effacent ou remplacent les données : effacer l'historique et importer
 * une sauvegarde. Il faut être administrateur, redonner son code PIN et recopier un mot tiré au
 * hasard et affiché à l'écran. L'autorisation obtenue ne sert qu'une fois.
 *
 * Le PIN est le seul secret : le mot évite les fausses manipulations. Ce verrou protège
 * l'application, pas les données du navigateur (« effacer les données du site » reste possible).
 */
import { getActorRole, getActorUserId, isActorRequired } from './actor';
import { authenticate } from './auth';

/**
 * Ancien réglage (mot de passe de suppression, abandonné). Son empreinte peut rester sur un
 * appareil : elle n'entre dans aucune sauvegarde et un import ne la reprend pas.
 */
export const LEGACY_WIPE_KEY = 'wipeGuard';

export type WipeAction = 'reset' | 'import';

/** Sans I, O ni Q : lettres faciles à confondre. */
const LETTERS = 'ABCDEFGHJKLMNPRSTUVWXYZ';
const WORD_LENGTH = 6;
const GRANT_MS = 10 * 60_000;

let challenge: string | null = null;
let grant: { action: WipeAction; userId: number; expiresAt: number } | null = null;

/** Tire le mot à recopier ; il ne vaut que pour la prochaine tentative. */
export function newWipeWord(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(WORD_LENGTH));
  challenge = Array.from(bytes, (byte) => LETTERS[byte % LETTERS.length]).join('');
  return challenge;
}

/** Vérifie que la personne connectée est administrateur et connaît son code PIN. */
export async function confirmAdminPin(pin: string): Promise<number> {
  const userId = getActorUserId();
  if (getActorRole() !== 'admin' || userId === undefined) {
    throw new Error('Seul un administrateur peut effacer ou remplacer les données.');
  }
  await authenticate(userId, pin);
  return userId;
}

/** Contrôle le mot et le PIN, et ouvre, pour une seule opération, le droit d'agir. */
export async function authorizeWipe(input: { action: WipeAction; pin: string; word: string }): Promise<void> {
  grant = null;
  const expected = challenge;
  challenge = null;
  if (!expected || input.word.trim().toUpperCase() !== expected) {
    throw new Error('Le mot recopié ne correspond pas. Recommencez.');
  }
  const userId = await confirmAdminPin(input.pin);
  grant = { action: input.action, userId, expiresAt: Date.now() + GRANT_MS };
}

/**
 * Appelée par la couche données juste avant d'effacer. Les tests et scripts, qui n'exigent pas de
 * session, restent libres (voir `actor.ts`).
 */
export function consumeWipeGrant(action: WipeAction): void {
  if (!isActorRequired()) return;
  const current = grant;
  grant = null;
  if (
    !current ||
    current.action !== action ||
    current.userId !== getActorUserId() ||
    getActorRole() !== 'admin' ||
    current.expiresAt < Date.now()
  ) {
    throw new Error('Opération verrouillée : confirmez avec votre PIN et le mot affiché.');
  }
}
