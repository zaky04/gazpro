import { authorizeWipe, confirmAdminPin, newWipeWord, type WipeAction } from '../lib/wipe-guard';
import { askDialog } from './Dialog';

/** Code PIN puis mot à recopier, avant une opération destructrice. `false` si annulé. */
export async function promptWipeAuthorization(action: WipeAction): Promise<boolean> {
  const pin = await askDialog({
    title: 'Votre code PIN',
    label: 'Code PIN administrateur',
    type: 'password',
    confirmLabel: 'Continuer',
  });
  if (pin === null) return false;
  // Un PIN faux est signalé tout de suite, avant de faire recopier le mot.
  await confirmAdminPin(pin);
  const expected = newWipeWord();
  const word = await askDialog({
    title: 'Dernière confirmation',
    message:
      action === 'reset'
        ? `L’historique va être effacé. Pour confirmer, recopiez le mot ${expected}.`
        : `Les données actuelles vont être remplacées. Pour confirmer, recopiez le mot ${expected}.`,
    label: `Tapez ${expected}`,
    confirmLabel: action === 'reset' ? 'Effacer' : 'Remplacer',
  });
  if (word === null) return false;
  await authorizeWipe({ action, pin, word });
  return true;
}
