import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';
import { db, savePurchase } from '../../db/db';
import { useAuth } from '../../lib/auth-context';
import { useSettings, useStock } from '../../lib/hooks';
import { formatMoney } from '../../lib/format';
import { spokenAmount } from '../../lib/speech';
import { cx } from '../../lib/cx';
import { Button } from '../../components/ui';
import { BrandMark } from '../../components/BrandLook';
import { SpeakButton, Stepper, useSpoken } from '../../components/simple';
import { confirmDialog } from '../../components/Dialog';
import { useToast } from '../../components/Toast';

/** « J'ai reçu du gaz » : les quantités, puis « J'ai payé » ou « Je paierai plus tard ». */
export function SimpleReceivePage() {
  const { labels } = useSettings();
  const { user } = useAuth();
  const stock = useStock();
  const suppliers = useLiveQuery(() => db.suppliers.toArray(), [], []);
  const { show } = useToast();
  const [chosenSupplier, setChosenSupplier] = useState<number | null>(null);
  const [full, setFull] = useState<Record<number, number>>({});
  const [empties, setEmpties] = useState<Record<number, number>>({});
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<{ phrase: 'purchasePaid' | 'purchaseOwed'; text: string; amount: number } | null>(null);

  const supplierId = chosenSupplier ?? (suppliers.length === 1 ? suppliers[0].id! : null);
  const rows = stock.filter((row) => row.active);
  const lines = rows
    .filter((row) => (full[row.id!] ?? 0) > 0)
    .map((row) => ({
      productId: row.id!,
      qty: full[row.id!]!,
      emptiesReturned: empties[row.id!] ?? 0,
      unitCost: row.lastPurchasePrice ?? row.purchasePrice,
    }));
  const total = lines.reduce((sum, line) => sum + line.qty * line.unitCost, 0);

  useSpoken(done);

  async function save(paymentMode: 'cash' | 'credit') {
    if (!supplierId || lines.length === 0) return;
    const count = lines.reduce((sum, line) => sum + line.qty, 0);
    const ok = await confirmDialog({
      title: `${count} ${(count > 1 ? labels.bottles : labels.bottle).toLowerCase()} · ${formatMoney(total)}`,
      message:
        paymentMode === 'cash'
          ? `L’argent sort de la caisse : ${formatMoney(total)}.`
          : `Vous devrez ${formatMoney(total)} au ${labels.supplier.toLowerCase()}.`,
      confirmLabel: 'Oui, enregistrer',
    });
    if (!ok) return;
    setSaving(true);
    try {
      await savePurchase({ supplierId, paymentMode, lines, createdBy: user?.name, labels });
      setDone(
        paymentMode === 'cash'
          ? { phrase: 'purchasePaid', text: `Enregistré. Vous avez payé ${spokenAmount(total)}.`, amount: total }
          : { phrase: 'purchaseOwed', text: `Enregistré. Vous devez ${spokenAmount(total)}.`, amount: total },
      );
      setFull({});
      setEmpties({});
    } catch (error) {
      show(error instanceof Error ? error.message : 'Enregistrement impossible.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-md space-y-3">
      <Link to="/" className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-brand-800">
        <ArrowLeft className="size-5" /> Retour
      </Link>
      <h1 className="font-serif text-[26px] font-medium text-slate-900">{labels.simpleReceive}</h1>

      {done ? (
        <div className="space-y-3 rounded-lg border-2 border-brand-700 bg-brand-50 p-4 text-center">
          <CheckCircle2 className="mx-auto size-14 text-brand-700" />
          <p className="text-[18px] font-bold">{done.text}</p>
          <Button className="w-full" size="lg" onClick={() => setDone(null)}>
            Continuer
          </Button>
        </div>
      ) : suppliers.length === 0 || rows.length === 0 ? (
        <p className="rounded-md border-2 border-slate-200 bg-surface p-4 text-center text-[16px] font-semibold">
          Il faut d’abord créer les {labels.products.toLowerCase()} et le {labels.supplier.toLowerCase()} dans
          Paramètres.
        </p>
      ) : (
        <>
          {suppliers.length > 1 ? (
            <div className="grid grid-cols-2 gap-2" role="group" aria-label={labels.supplier}>
              {suppliers.map((supplier) => (
                <button
                  key={supplier.id}
                  type="button"
                  aria-pressed={supplierId === supplier.id}
                  onClick={() => setChosenSupplier(supplier.id!)}
                  className={cx(
                    'min-h-12 rounded-md border-2 px-2 text-[16px] font-bold',
                    supplierId === supplier.id
                      ? 'border-brand-700 tone-solid bg-brand-700 text-white'
                      : 'border-slate-300 bg-surface text-slate-800',
                  )}
                >
                  {supplier.name}
                </button>
              ))}
            </div>
          ) : null}

          {rows.map((row) => (
            <div key={row.id} className="space-y-2 rounded-md border-2 border-slate-200 bg-surface p-3">
              <p className="flex items-center gap-2 text-[18px] font-bold">
                <BrandMark color={row.brandColor} photo={row.brandPhoto} />
                {row.brandName} · {row.name}
              </p>
              <p className="text-[13px] text-slate-600">
                {formatMoney(row.lastPurchasePrice ?? row.purchasePrice)} l’unité
              </p>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[15px] font-semibold">Pleines reçues</span>
                <Stepper
                  label={`${row.name} : ${labels.fullBottles}`}
                  value={full[row.id!] ?? 0}
                  onChange={(value) => setFull((current) => ({ ...current, [row.id!]: value }))}
                />
              </div>
              {(full[row.id!] ?? 0) > 0 && row.kind !== 'accessory' && row.empty > 0 ? (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[15px] font-semibold">Vides rendues</span>
                  <Stepper
                    label={`${row.name} : ${labels.emptyBottles}`}
                    value={empties[row.id!] ?? 0}
                    max={row.empty}
                    onChange={(value) => setEmpties((current) => ({ ...current, [row.id!]: value }))}
                  />
                </div>
              ) : null}
            </div>
          ))}

          <div className="flex items-center justify-between gap-3 rounded-md border-2 border-brand-700 bg-brand-50 p-3">
            <div>
              <p className="text-[14px] font-semibold">Total</p>
              <p className="figure text-[32px] font-bold leading-tight">{formatMoney(total)}</p>
            </div>
            <SpeakButton text={`Total : ${spokenAmount(total)}`} />
          </div>
          <Button className="w-full" size="lg" disabled={saving || !supplierId || lines.length === 0} onClick={() => save('cash')}>
            J’ai payé
          </Button>
          <Button
            className="w-full"
            size="lg"
            variant="amber"
            disabled={saving || !supplierId || lines.length === 0}
            onClick={() => save('credit')}
          >
            Je paierai plus tard
          </Button>
          <Link to="/achats" className="block text-center text-[14px] font-semibold text-brand-800 underline">
            Le prix a changé ?
          </Link>
        </>
      )}
    </div>
  );
}
