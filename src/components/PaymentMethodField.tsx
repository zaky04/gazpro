import { useSettings } from '../lib/hooks';
import { Field, inputCls } from './ui';

export interface PaymentMethodValue {
  method: string;
  reference: string;
}

export const CASH_VALUE: PaymentMethodValue = { method: 'cash', reference: '' };

/**
 * Choix du mode d'encaissement. N'apparaît que si un mode autre que les espèces est activé
 * dans les paramètres ; la référence de transaction s'affiche quand elle est exigée.
 */
export function PaymentMethodField({
  value,
  onChange,
  label = 'Mode d’encaissement',
}: {
  value: PaymentMethodValue;
  onChange: (value: PaymentMethodValue) => void;
  label?: string;
}) {
  const settings = useSettings();
  const methods = settings.paymentMethods.filter((method) => method.enabled);
  if (methods.length < 2) return null;
  const current = methods.find((method) => method.code === value.method) ?? methods[0];
  const needsRef = current.code !== 'cash';
  return (
    <div className="space-y-2">
      <Field label={label}>
        <select
          className={inputCls}
          value={current.code}
          onChange={(event) => onChange({ method: event.target.value, reference: '' })}
        >
          {methods.map((method) => (
            <option key={method.code} value={method.code}>
              {method.label}
            </option>
          ))}
        </select>
      </Field>
      {needsRef ? (
        <Field
          label={`Référence ${current.label}${current.requireRef ? '' : ' (facultatif)'}`}
          hint="Numéro de transaction reçu par SMS ou dans l’application."
        >
          <input
            className={inputCls}
            value={value.reference}
            maxLength={60}
            onChange={(event) => onChange({ method: current.code, reference: event.target.value })}
          />
        </Field>
      ) : null}
    </div>
  );
}
