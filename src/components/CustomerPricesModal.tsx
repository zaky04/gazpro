import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { BadgePercent, RotateCcw } from 'lucide-react';
import { db, loadCustomerPriceMap, priceFor, setCustomerPrice } from '../db/db';
import type { Customer } from '../db/types';
import { useAuth } from '../lib/auth-context';
import { formatMoney } from '../lib/format';
import { useSettings } from '../lib/hooks';
import { Button, inputCls, Modal } from './ui';
import { useToast } from './Toast';

/**
 * Modale « Prix négociés » : fixe un prix unitaire par produit pour un client.
 * Un champ vide applique le tarif standard (détail, ou gros si le client y a droit).
 */
export function CustomerPricesModal({
  customer,
  onClose,
}: {
  customer: Customer;
  onClose: () => void;
}) {
  const { show } = useToast();
  const { user } = useAuth();
  const settings = useSettings();
  const [values, setValues] = useState<Record<number, string>>({});
  const [seeded, setSeeded] = useState(false);
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);

  const rows = useLiveQuery(async () => {
    const [products, suppliers, prices] = await Promise.all([
      db.products.toArray(),
      db.suppliers.toArray(),
      loadCustomerPriceMap(customer.id!),
    ]);
    const supplierNames = new Map(suppliers.map((supplier) => [supplier.id!, supplier.name]));
    return products
      .map((product) => ({
        product,
        supplierName: supplierNames.get(product.supplierId) ?? '—',
        custom: prices.get(product.id!),
        standard: priceFor(product, {
          priceLevel: customer.priceLevel,
          qty: 1,
        }),
      }))
      .sort(
        (a, b) =>
          a.supplierName.localeCompare(b.supplierName) || a.product.name.localeCompare(b.product.name),
      );
  }, [customer.id, customer.priceLevel]);

  useEffect(() => {
    if (!rows || seeded) return;
    const next: Record<number, string> = {};
    for (const row of rows) {
      if (row.custom) next[row.product.id!] = String(row.custom);
    }
    setValues(next);
    setSeeded(true);
  }, [rows, seeded]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return rows ?? [];
    return (rows ?? []).filter((row) =>
      `${row.supplierName} ${row.product.name}`.toLowerCase().includes(term),
    );
  }, [rows, search]);

  const negotiatedCount = Object.values(values).filter((value) => (Number.parseInt(value, 10) || 0) > 0).length;

  async function save() {
    setSaving(true);
    try {
      for (const row of rows ?? []) {
        const id = row.product.id!;
        const price = Math.max(0, Number.parseInt(values[id] ?? '', 10) || 0);
        if (price === (row.custom ?? 0)) continue;
        await setCustomerPrice({
          customerId: customer.id!,
          productId: id,
          price,
          updatedBy: user?.name,
        });
      }
      show('Prix client enregistrés.');
      onClose();
    } catch (error) {
      show(error instanceof Error ? error.message : 'Enregistrement impossible.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      title="Prix négociés"
      subtitle={`${customer.name} · ${
        customer.priceLevel === 'wholesale' ? 'Tarif de gros' : 'Tarif détail'
      } · laissez vide pour appliquer le tarif standard.`}
      onClose={onClose}
      width="lg"
      footer={
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={onClose}>
            Annuler
          </Button>
          <Button className="flex-1" onClick={save} disabled={saving}>
            {saving ? 'Enregistrement…' : 'Enregistrer les prix'}
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            className={inputCls}
            placeholder={`Rechercher un ${settings.labels.product.toLowerCase()}…`}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <Button
            variant="outline"
            size="sm"
            onClick={() => setValues({})}
            disabled={negotiatedCount === 0}
          >
            <RotateCcw className="size-3.5" /> Tarifs standard
          </Button>
        </div>

        <p className="rounded-md border-l-2 border-clay-400 bg-clay-50/60 px-3 py-2 text-[10.5px] leading-snug text-clay-800">
          Un prix saisi ici s’applique à chaque <strong>{settings.labels.sale.toLowerCase()}</strong> et{' '}
          <strong>{settings.labels.delivery.toLowerCase()}</strong> de ce {settings.labels.customer.toLowerCase()},
          quel que soit le vendeur. {negotiatedCount} prix négocié(s) sur cette fiche.
        </p>

        {(rows ?? []).length === 0 ? (
          <p className="py-6 text-center text-[11.5px] text-slate-400">
            Aucun {settings.labels.product.toLowerCase()} dans le catalogue.
          </p>
        ) : (
          <ul className="max-h-[48vh] divide-y divide-slate-100 overflow-y-auto pr-1">
            {filtered.map((row) => {
              const value = values[row.product.id!] ?? '';
              const entered = Math.max(0, Number.parseInt(value, 10) || 0);
              return (
                <li key={row.product.id} className="py-2.5">
                  <div className="flex items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12.5px] font-semibold text-slate-800">
                        {row.product.name}
                        <span className="ml-1.5 font-normal text-slate-400">
                          · {row.supplierName}
                        </span>
                      </p>
                      <p className="text-[10.5px] text-slate-400">
                        Standard : {formatMoney(row.standard.unitPrice)}
                        {row.standard.tier === 'wholesale' ? ' (gros)' : ''}
                        {row.product.wholesalePrice ? (
                          <>
                            {' '}· Gros : {formatMoney(row.product.wholesalePrice)}
                            {row.product.wholesaleMinQty
                              ? ` dès ${row.product.wholesaleMinQty}`
                              : ''}
                          </>
                        ) : null}
                      </p>
                    </div>
                    <div className="w-[132px] shrink-0">
                      <input
                        type="number"
                        min={0}
                        step={100}
                        inputMode="numeric"
                        className={`${inputCls} py-1.5 text-right tabular-nums`}
                        placeholder={String(row.standard.unitPrice)}
                        value={value}
                        onChange={(event) =>
                          setValues((current) => ({
                            ...current,
                            [row.product.id!]: event.target.value,
                          }))
                        }
                      />
                    </div>
                    <span className="w-[42px] shrink-0 text-right">
                      {entered > 0 ? (
                        <BadgePercent className="ml-auto size-4 text-clay-600" />
                      ) : null}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Modal>
  );
}
