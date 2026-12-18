import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { cx } from '../lib/cx';

type ToastKind = 'success' | 'error' | 'info';

interface ToastItem {
  id: number;
  message: string;
  kind: ToastKind;
}

const ToastContext = createContext<{ show: (message: string, kind?: ToastKind) => void }>({
  show: () => undefined,
});

export function useToast() {
  return useContext(ToastContext);
}

const kindStyles: Record<ToastKind, { box: string; icon: ReactNode }> = {
  success: {
    box: 'border-brand-200 bg-surface text-slate-800',
    icon: <CheckCircle2 className="size-5 shrink-0 text-brand-600" />,
  },
  error: {
    box: 'border-red-200 bg-surface text-slate-800',
    icon: <AlertTriangle className="size-5 shrink-0 text-red-600" />,
  },
  info: {
    box: 'border-slate-300 bg-surface text-slate-800',
    icon: <Info className="size-5 shrink-0 text-slate-500" />,
  },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const counter = useRef(0);

  const dismiss = useCallback((id: number) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const show = useCallback(
    (message: string, kind: ToastKind = 'success') => {
      const id = (counter.current += 1);
      setItems((current) => [...current, { id, message, kind }]);
      window.setTimeout(() => dismiss(id), 3400);
    },
    [dismiss],
  );

  const value = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-[80] flex flex-col items-center gap-2 px-4 lg:bottom-6"
      >
        {items.map((item) => (
          <div
            key={item.id}
            role={item.kind === 'error' ? 'alert' : 'status'}
            className={cx(
              'pointer-events-auto flex w-full max-w-sm items-start gap-2.5 rounded-md border px-3.5 py-3 shadow-[0_14px_36px_-16px_rgba(35,32,25,0.4)] animate-slide-up',
              kindStyles[item.kind].box,
            )}
          >
            {kindStyles[item.kind].icon}
            <p className="flex-1 text-[13px] font-medium leading-snug">{item.message}</p>
            <button
              type="button"
              onClick={() => dismiss(item.id)}
              className="text-slate-300 transition hover:text-slate-500"
              aria-label="Fermer"
            >
              <X className="size-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
