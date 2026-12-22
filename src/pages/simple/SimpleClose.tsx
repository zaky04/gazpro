import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, CheckCircle2, TriangleAlert } from 'lucide-react';
import { closeDay, expectedCashFor, getDayClosure } from '../../db/db';
import { useAuth } from '../../lib/auth-context';
import { useSettings } from '../../lib/hooks';
import { dayKey } from '../../lib/dates';
import { countTotal, parseDenominations } from '../../lib/cash';
import { formatMoney, formatNumber } from '../../lib/format';
import { spokenAmount, type Spoken } from '../../lib/speech';
import { cx } from '../../lib/cx';
import { Button } from '../../components/ui';
import { SpeakButton, Stepper, useSpoken } from '../../components/simple';
import { confirmDialog } from '../../components/Dialog';
import { useToast } from '../../components/Toast';
import { SendBackupButton } from '../../components/DashboardNotices';

function verdict(difference: number): string {
  if (difference === 0) return 'La caisse est juste';
  return difference < 0 ? `Il manque ${formatMoney(-difference)}` : `Il y a ${formatMoney(difference)} en trop`;
}

function spokenVerdict(difference: number): Spoken {
  if (difference === 0) return { phrase: 'cashOk', text: 'La caisse est juste' };
  return difference < 0
    ? { phrase: 'cashShort', text: `Il manque ${spokenAmount(difference)}`, amount: difference }
    : { phrase: 'cashOver', text: `Il y a ${spokenAmount(difference)} en trop`, amount: difference };
}

function Verdict({ difference }: { difference: number }) {
  const ok = difference === 0;
  const Icon = ok ? CheckCircle2 : TriangleAlert;
  return (
    <div
      role="status"
      className={cx(
        'rounded-lg border-2 p-5 text-center',
        ok ? 'border-emerald-700 bg-emerald-50 text-emerald-900' : 'border-red-600 bg-red-50 text-red-800',
      )}
    >
      <Icon className="mx-auto size-16" />
      <p className="figure mt-2 text-[28px] font-bold leading-tight">{verdict(difference)}</p>
      <div className="mt-2 flex justify-center">
        <SpeakButton text={spokenVerdict(difference)} />
      </div>
    </div>
  );
}

/** « Fermer la journée » : compter billet par billet, puis une réponse claire. */
export function SimpleClosePage() {
  const { cashDenominations } = useSettings();
  const { user } = useAuth();
  const { show } = useToast();
  const day = dayKey(new Date());
  const closure = useLiveQuery(async () => (await getDayClosure(day)) ?? null, [day]);
  const expected = useLiveQuery(() => expectedCashFor(day), [day]);
  const [counts, setCounts] = useState<Record<number, number>>({});
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);

  const total = countTotal(counts);
  const difference = total - Math.round(expected ?? 0);

  useSpoken(checked && !closure ? spokenVerdict(difference) : null);

  async function close() {
    const ok = await confirmDialog({
      title: 'Fermer la journée ?',
      message: 'Après la fermeture, on ne peut plus vendre ni rien changer pour aujourd’hui.',
      confirmLabel: 'Oui, fermer',
      danger: true,
    });
    if (!ok) return;
    setSaving(true);
    try {
      await closeDay({ day, countedCash: total, createdBy: user?.name });
    } catch (error) {
      show(error instanceof Error ? error.message : 'Fermeture impossible.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-md space-y-3">
      <Link to="/" className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-brand-800">
        <ArrowLeft className="size-5" /> Retour
      </Link>
      <h1 className="font-serif text-[26px] font-medium text-slate-900">Compter la caisse</h1>

      {closure === undefined || expected === undefined ? null : closure ? (
        <>
          <p className="text-center text-[17px] font-bold">La journée est fermée.</p>
          <Verdict difference={Math.round(closure.difference)} />
          <SendBackupButton large />
        </>
      ) : checked ? (
        <>
          <Verdict difference={difference} />
          <p className="text-center text-[15px]">Vous avez compté {formatMoney(total)}.</p>
          <Button className="w-full" size="lg" variant="outline" onClick={() => setChecked(false)}>
            Recompter
          </Button>
          <Button className="w-full" size="lg" disabled={saving} onClick={close}>
            Fermer la journée
          </Button>
        </>
      ) : (
        <>
          <p className="text-[15px] text-slate-700">Combien de billets et de pièces avez-vous ?</p>
          {parseDenominations(cashDenominations).map((value) => (
            <div key={value} className="flex items-center justify-between gap-2">
              <span className="figure text-[22px] font-bold">{formatNumber(value)}</span>
              <Stepper
                label={`${value} francs`}
                value={counts[value] ?? 0}
                onChange={(qty) => setCounts((current) => ({ ...current, [value]: qty }))}
              />
            </div>
          ))}
          <div className="sticky bottom-20 space-y-2 rounded-md border-2 border-brand-700 bg-brand-50 p-3 lg:bottom-2">
            <p className="figure text-center text-[30px] font-bold">{formatMoney(total)}</p>
            <Button className="w-full" size="lg" onClick={() => setChecked(true)}>
              Vérifier
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
