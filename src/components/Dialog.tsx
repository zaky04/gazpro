import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { Button, Field, Modal, inputCls } from './ui';

/**
 * S14 : dialogues internes à l'application, en remplacement de window.confirm /
 * window.prompt (bloquants, non stylés, parfois désactivés dans une PWA installée).
 */

export interface ConfirmOptions {
  title: string;
  message?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Action destructrice : bouton d'action en rouge. */
  danger?: boolean;
}

export interface AskOptions {
  title: string;
  message?: ReactNode;
  label: string;
  hint?: string;
  confirmLabel?: string;
  type?: 'text' | 'password';
  /** Longueur minimale de la réponse (après suppression des espaces). */
  minLength?: number;
  initialValue?: string;
  multiline?: boolean;
}

interface DialogApi {
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  /** Renvoie le texte saisi, ou null si l'utilisateur annule. */
  ask: (options: AskOptions) => Promise<string | null>;
}

type Pending =
  | { kind: 'confirm'; options: ConfirmOptions; resolve: (value: boolean) => void }
  | { kind: 'ask'; options: AskOptions; resolve: (value: string | null) => void };

const DialogContext = createContext<DialogApi | null>(null);

/**
 * Accès impératif (depuis un gestionnaire d'événement ou une fonction hors
 * composant) : même dialogue interne, sans hook. Le fournisseur l'enregistre.
 */
let activeApi: DialogApi | null = null;

export function confirmDialog(options: ConfirmOptions): Promise<boolean> {
  if (!activeApi) return Promise.resolve(false);
  return activeApi.confirm(options);
}

export function askDialog(options: AskOptions): Promise<string | null> {
  if (!activeApi) return Promise.resolve(null);
  return activeApi.ask(options);
}

export function DialogProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null);
  const [value, setValue] = useState('');
  const queue = useRef<Pending[]>([]);

  const show = useCallback((next: Pending) => {
    setPending((current) => {
      if (current) {
        queue.current.push(next);
        return current;
      }
      setValue(next.kind === 'ask' ? (next.options.initialValue ?? '') : '');
      return next;
    });
  }, []);

  const api = useMemo<DialogApi>(
    () => ({
      confirm: (options) =>
        new Promise<boolean>((resolve) => show({ kind: 'confirm', options, resolve })),
      ask: (options) =>
        new Promise<string | null>((resolve) => show({ kind: 'ask', options, resolve })),
    }),
    [show],
  );

  useEffect(() => {
    activeApi = api;
    return () => {
      if (activeApi === api) activeApi = null;
    };
  }, [api]);

  function close(result: boolean | string | null) {
    const current = pending;
    if (!current) return;
    if (current.kind === 'confirm') current.resolve(result === true);
    else current.resolve(typeof result === 'string' ? result : null);
    const next = queue.current.shift() ?? null;
    setValue(next?.kind === 'ask' ? (next.options.initialValue ?? '') : '');
    setPending(next);
  }

  const askOptions = pending?.kind === 'ask' ? pending.options : null;
  const minLength = askOptions?.minLength ?? 0;
  const askValid = value.trim().length >= minLength;

  function submitAsk(event: FormEvent) {
    event.preventDefault();
    if (askValid) close(value.trim());
  }

  return (
    <DialogContext.Provider value={api}>
      {children}
      {pending?.kind === 'confirm' ? (
        <Modal
          guardClose={false}
          open
          onClose={() => close(false)}
          title={pending.options.title}
          width="sm"
          footer={
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => close(false)}>
                {pending.options.cancelLabel ?? 'Annuler'}
              </Button>
              <Button
                variant={pending.options.danger ? 'danger' : 'primary'}
                onClick={() => close(true)}
                autoFocus
              >
                {pending.options.confirmLabel ?? 'Confirmer'}
              </Button>
            </div>
          }
        >
          {pending.options.message ? (
            <div className="text-[13px] leading-relaxed text-slate-600">{pending.options.message}</div>
          ) : null}
        </Modal>
      ) : null}
      {askOptions ? (
        <Modal open guardClose={false} onClose={() => close(null)} title={askOptions.title} width="sm">
          <form onSubmit={submitAsk} className="space-y-3">
            {askOptions.message ? (
              <div className="text-[13px] leading-relaxed text-slate-600">{askOptions.message}</div>
            ) : null}
            <Field label={askOptions.label} hint={askOptions.hint}>
              {askOptions.multiline ? (
                <textarea
                  className={inputCls}
                  rows={3}
                  value={value}
                  onChange={(event) => setValue(event.target.value)}
                  autoFocus
                />
              ) : (
                <input
                  className={inputCls}
                  type={askOptions.type ?? 'text'}
                  value={value}
                  onChange={(event) => setValue(event.target.value)}
                  autoFocus
                  autoComplete={askOptions.type === 'password' ? 'new-password' : 'off'}
                />
              )}
            </Field>
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="secondary" onClick={() => close(null)}>
                Annuler
              </Button>
              <Button type="submit" disabled={!askValid}>
                {askOptions.confirmLabel ?? 'Valider'}
              </Button>
            </div>
          </form>
        </Modal>
      ) : null}
    </DialogContext.Provider>
  );
}

export function useDialog(): DialogApi {
  const context = useContext(DialogContext);
  if (!context) throw new Error('useDialog doit être utilisé dans DialogProvider.');
  return context;
}
