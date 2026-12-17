import { useCallback, useState, type ReactNode } from 'react';
import { useAuth } from '../lib/auth-context';
import { canVoidDocument } from '../lib/permissions';
import type { Actor } from '../db/voids';
import { Button, Field, Modal, inputCls } from './ui';
import { useToast } from './Toast';

interface Pending {
  title: string;
  description?: ReactNode;
  confirmLabel: string;
  successMessage: string;
  run: (options: { reason: string; actor: Actor }) => Promise<void>;
}

/**
 * Dialogue d'annulation : motif obligatoire, erreurs métier affichées dans la fenêtre
 * (le refus d'une annulation incohérente reste lisible, il ne disparaît pas en 3 secondes).
 */
export function useVoidDialog() {
  const { user } = useAuth();
  const { show } = useToast();
  const [pending, setPending] = useState<Pending | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);


  const askVoid = useCallback((next: Pending) => {
    setReason('');
    setError('');
    setPending(next);
  }, []);

  /** Le bouton d'annulation est-il proposé pour un document de cette date ? */
  const canVoid = useCallback(
    (documentDate: string | Date) => canVoidDocument(user?.role, documentDate),
    [user?.role],
  );

  const submit = async () => {
    if (!pending || busy) return;
    setBusy(true);
    setError('');
    try {
      if (!user) throw new Error('Annulation impossible : utilisateur non identifié.');
      const actor: Actor = { id: user.id, name: user.name, role: user.role };
      await pending.run({ reason, actor });
      show(pending.successMessage);
      setPending(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Annulation impossible.');
    } finally {
      setBusy(false);
    }
  };

  const dialog = pending ? (
    <Modal
      open
      onClose={() => (busy ? undefined : setPending(null))}
      title={pending.title}
      footer={
        <>
          <Button variant="secondary" onClick={() => setPending(null)} disabled={busy}>
            Garder l’opération
          </Button>
          <Button variant="danger" onClick={submit} disabled={busy || reason.trim().length < 3}>
            {pending.confirmLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-slate-600">
          {pending.description ??
            'L’opération n’est pas effacée : une écriture inverse est ajoutée à la date du jour et l’annulation est inscrite au journal d’audit.'}
        </p>
        <Field label="Motif (obligatoire)">
          <textarea
            className={inputCls + ' h-20'}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Ex. erreur de saisie, client parti sans payer…"
            autoFocus
          />
        </Field>
        {error ? (
          <p role="alert" className="rounded-[4px] border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        ) : null}
      </div>
    </Modal>
  ) : null;

  return { askVoid, canVoid, dialog };
}
