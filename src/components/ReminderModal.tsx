import { useMemo, useState } from 'react';
import { Copy, MessageCircle, Phone, Send } from 'lucide-react';
import { saveCreditReminder } from '../db/db';
import type { RecoveryRow, ReminderChannel } from '../db/types';
import { useAuth } from '../lib/auth-context';
import { dayKey } from '../lib/dates';
import { formatMoney } from '../lib/format';
import { useSettings } from '../lib/hooks';
import {
  buildCreditMessage,
  REMINDER_CHANNELS,
  smsUrl,
  telUrl,
  whatsappUrl,
} from '../lib/reminders';
import { Button, Field, inputCls, Modal, Segmented, textareaCls } from './ui';
import { useToast } from './Toast';

/** Rédaction et enregistrement d'une relance de crédit. */
export function ReminderModal({
  row,
  onClose,
}: {
  row: RecoveryRow;
  onClose: () => void;
}) {
  const settings = useSettings();
  const { user } = useAuth();
  const { show } = useToast();
  const [channel, setChannel] = useState<ReminderChannel>(row.phone ? 'whatsapp' : 'call');
  const [message, setMessage] = useState(() => buildCreditMessage(row, settings));
  const [promisedDate, setPromisedDate] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const wa = useMemo(
    () => whatsappUrl(row.phone, message, settings.phonePrefix),
    [row.phone, message, settings.phonePrefix],
  );
  const sms = useMemo(() => smsUrl(row.phone, message), [row.phone, message]);
  const tel = useMemo(() => telUrl(row.phone), [row.phone]);

  function openChannel() {
    if (channel === 'whatsapp') {
      if (!wa) {
        show('Ce client n’a pas de numéro WhatsApp exploitable.', 'error');
        return;
      }
      window.open(wa, '_blank', 'noopener');
      return;
    }
    if (channel === 'sms') {
      if (!sms) {
        show('Ce client n’a pas de numéro de téléphone.', 'error');
        return;
      }
      window.location.href = sms;
      return;
    }
    if (channel === 'call') {
      if (!tel) {
        show('Ce client n’a pas de numéro de téléphone.', 'error');
        return;
      }
      window.location.href = tel;
      return;
    }
    show('Notez la visite une fois effectuée.');
  }

  async function submit() {
    setSaving(true);
    try {
      await saveCreditReminder({
        customerId: row.customerId,
        amount: row.balance,
        channel,
        promisedDate: promisedDate || null,
        note,
        createdBy: user?.name,
      });
      show(`${settings.labels.reminder} enregistrée.`);
      onClose();
    } catch (error) {
      show(error instanceof Error ? error.message : 'Enregistrement impossible.', 'error');
    } finally {
      setSaving(false);
    }
  }

  const channelAction =
    channel === 'whatsapp' ? 'Ouvrir WhatsApp' : channel === 'sms' ? 'Envoyer par SMS' : channel === 'call' ? 'Appeler' : null;

  return (
    <Modal
      open
      title={`${settings.labels.reminder} — ${row.name}`}
      subtitle={`Dette de ${formatMoney(row.balance)}${
        row.overdueDays > 0 ? ` · en retard de ${row.overdueDays} j` : ''
      }`}
      onClose={onClose}
      width="md"
      footer={
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={onClose}>
            Annuler
          </Button>
          <Button className="flex-1" onClick={submit} disabled={saving}>
            {saving ? 'Enregistrement…' : 'Marquer comme relancé'}
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <Field label="Canal utilisé">
          <Segmented
            value={channel}
            onChange={(value) => setChannel(value as ReminderChannel)}
            options={REMINDER_CHANNELS.map((item) => ({
              value: item.value,
              label: item.label,
            }))}
            className="w-full"
          />
        </Field>

        <Field
          label="Message"
          hint="Modifiable avant l’envoi. Il n’est pas enregistré dans la fiche."
        >
          <textarea
            className={`${textareaCls} h-36`}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
          />
        </Field>

        <div className="flex flex-wrap gap-2">
          {channelAction ? (
            <Button variant="outline" size="sm" onClick={openChannel}>
              {channel === 'whatsapp' ? (
                <MessageCircle className="size-4" />
              ) : (
                <Phone className="size-4" />
              )}
              {channelAction}
            </Button>
          ) : null}
          <Button
            variant="outline"
            size="sm"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(message);
                show('Message copié.');
              } catch {
                show('Copie impossible sur cet appareil.', 'error');
              }
            }}
          >
            <Copy className="size-4" /> Copier
          </Button>
          <span className="inline-flex items-center gap-1.5 self-center text-[10.5px] text-slate-400">
            <Send className="size-3.5" />
            {row.phone ? row.phone : 'Sans téléphone'}
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Promesse de paiement (facultatif)">
            <input
              type="date"
              className={inputCls}
              min={dayKey(new Date())}
              value={promisedDate}
              onChange={(event) => setPromisedDate(event.target.value)}
            />
          </Field>
          <Field label="Note (facultatif)">
            <input
              className={inputCls}
              placeholder="Ex. passe samedi, promesse par téléphone…"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={160}
            />
          </Field>
        </div>

        <p className="rounded-md border-l-2 border-brand-300 bg-brand-50/60 px-3 py-2 text-[11px] leading-snug text-brand-800">
          En enregistrant, la relance est datée et visible dans l’historique. Pour une relance par
          WhatsApp, envoyez d’abord le message puis marquez-la comme relancée.
        </p>
      </div>
    </Modal>
  );
}
