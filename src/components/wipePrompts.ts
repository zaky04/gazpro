import {
  authorizeWipe,
  confirmAdminPin,
  hasWipePassword,
  MIN_WIPE_PASSWORD_LENGTH,
  saveWipePassword,
  WIPE_WORDS,
  type WipeAction,
} from '../lib/wipe-guard';
import { askDialog } from './Dialog';

const askPin = () =>
  askDialog({ title: 'Votre code PIN', label: 'Code PIN administrateur', type: 'password', confirmLabel: 'Continuer' });

/** Demande de définir (ou changer) le mot de passe de suppression. `false` si annulé. */
export async function promptSetWipePassword(): Promise<boolean> {
  const pin = await askPin();
  if (pin === null) return false;
  await confirmAdminPin(pin);
  let current: string | undefined;
  if (await hasWipePassword()) {
    const given = await askDialog({
      title: 'Mot de passe actuel',
      label: 'Mot de passe de suppression actuel',
      type: 'password',
      confirmLabel: 'Continuer',
    });
    if (given === null) return false;
    current = given;
  }
  const password = await askDialog({
    title: 'Nouveau mot de passe de suppression',
    message:
      'Il sera exigé, en plus de votre PIN, pour effacer ou remplacer les données. Notez-le en lieu sûr : il ne peut pas être récupéré.',
    label: 'Mot de passe de suppression',
    hint: `${MIN_WIPE_PASSWORD_LENGTH} caractères minimum, différent du PIN.`,
    type: 'password',
    confirmLabel: 'Continuer',
  });
  if (password === null) return false;
  const again = await askDialog({
    title: 'Confirmer',
    label: 'Saisissez-le une seconde fois',
    type: 'password',
    confirmLabel: 'Enregistrer',
  });
  if (again === null) return false;
  if (again !== password) throw new Error('Les deux mots de passe ne correspondent pas.');
  await saveWipePassword({ pin, password, current });
  return true;
}

/** Les trois saisies avant une opération destructrice. `false` si annulé ; erreur si refusé. */
export async function promptWipeAuthorization(action: WipeAction): Promise<boolean> {
  if (!(await hasWipePassword())) {
    throw new Error('Définissez d’abord le mot de passe de suppression (Sauvegarde & données), puis recommencez.');
  }
  const pin = await askPin();
  if (pin === null) return false;
  const password = await askDialog({
    title: 'Mot de passe de suppression',
    label: 'Mot de passe de suppression',
    type: 'password',
    confirmLabel: 'Continuer',
  });
  if (password === null) return false;
  const word = await askDialog({
    title: 'Dernière confirmation',
    label: `Tapez ${WIPE_WORDS[action]}`,
    confirmLabel: WIPE_WORDS[action] === 'EFFACER' ? 'Effacer' : 'Remplacer',
  });
  if (word === null) return false;
  await authorizeWipe({ action, pin, password, word });
  return true;
}
