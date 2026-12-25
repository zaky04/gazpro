import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  ArrowLeftRight,
  ClipboardList,
  Package,
  PackageOpen,
  Search,
  SlidersHorizontal,
  Truck,
  Undo2,
  Warehouse,
  Send,
} from 'lucide-react';
import { db, saveAdjustment, saveEmptyReturn, stockTypeLabel } from '../db/db';
import type { StockRow } from '../db/types';
import { useStock, useCustomers, useSettings, useWarehouses, useActiveWarehouseId } from '../lib/hooks';
import { useAuth } from '../lib/auth-context';
import { formatDateTime, formatMoney, formatNumber } from '../lib/format';
import { cx } from '../lib/cx';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Field,
  inputCls,
  Modal,
  PageHeader,
  selectCls,
  Stat,
  statBandCls,
} from '../components/ui';
import { useToast } from '../components/Toast';
import { EmptiesReturnSheet } from '../components/EmptiesReturnSheet';
import { matchesSearch } from '../lib/search';

function EmptyReturnModal({
  rows,
  initialProductId,
  onClose,
}: {
  rows: StockRow[];
  initialProductId?: number;
  onClose: () => void;
}) {
  const { show } = useToast();
  const { user } = useAuth();
  const settings = useSettings();
  const customers = useCustomers();
  const firstId = initialProductId ?? rows[0]?.id ?? 0;
  const firstRow = rows.find((row) => row.id === firstId);
  const [productId, setProductId] = useState(firstId);
  const [qty, setQty] = useState('1');
  const [refund, setRefund] = useState(String(firstRow?.depositPrice ?? 0));
  const [customer, setCustomer] = useState('');
  const [customerId, setCustomerId] = useState(0);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const selected = rows.find((row) => row.id === productId);
  const selectedCustomer = customers.find((row) => row.id === customerId);
  const quantity = Math.max(1, Number.parseInt(qty, 10) || 1);

  function changeProduct(value: number) {
    setProductId(value);
    const row = rows.find((item) => item.id === value);
    setRefund(String((row?.depositPrice ?? 0) * quantity));
  }

  function changeQty(value: string) {
    setQty(value);
    const parsed = Math.max(1, Number.parseInt(value, 10) || 1);
    setRefund(String((selected?.depositPrice ?? 0) * parsed));
  }

  async function submit() {
    if (!selected) return;
    setSaving(true);
    try {
      await saveEmptyReturn({
        productId: selected.id!,
        qty: quantity,
        depositRefund: Math.max(0, Number.parseInt(refund, 10) || 0),
        customer: customerId ? undefined : customer,
        customerId: customerId || undefined,
        note,
        createdBy: user?.name,
        labels: settings.labels,
      });
      show(
        `Enregistré : ${settings.labels.emptyReturn} (${quantity} ${settings.labels.emptyBottles.toLowerCase()}).`,
      );
      onClose();
    } catch (error) {
      show(
        error instanceof Error
          ? error.message
          : `Erreur lors de : ${settings.labels.emptyReturn.toLowerCase()}.`,
        'error',
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      title={settings.labels.emptyReturn}
      subtitle={`Le client rapporte une ${settings.labels.bottle.toLowerCase()} et récupère le montant remboursable.`}
      onClose={onClose}
      footer={
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={onClose}>
            Annuler
          </Button>
          <Button className="flex-1" onClick={submit} disabled={saving || !selected}>
            {saving ? 'Enregistrement…' : 'Enregistrer'}
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <Field label={settings.labels.product}>
          <select
            className={selectCls}
            value={productId}
            onChange={(event) => changeProduct(Number(event.target.value))}
          >
            {rows.map((row) => (
              <option key={row.id} value={row.id}>
                {row.brandName} · {row.name} ({row.empty} {settings.labels.emptyBottles.toLowerCase()})
              </option>
            ))}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Quantité rapportée">
            <input
              type="number"
              min={1}
              inputMode="numeric"
              className={inputCls}
              value={qty}
              onChange={(event) => changeQty(event.target.value)}
            />
          </Field>
          <Field label="Montant remboursé (FCFA)">
            <input
              type="number"
              min={0}
              inputMode="numeric"
              className={inputCls}
              value={refund}
              onChange={(event) => setRefund(event.target.value)}
            />
          </Field>
        </div>
        <Field label={`${settings.labels.customer} enregistré (facultatif)`} hint="Sa dette sera diminuée en priorité">
          <select
            className={selectCls}
            value={customerId}
            onChange={(event) => {
              const value = Number(event.target.value);
              setCustomerId(value);
              const row = customers.find((item) => item.id === value);
              if (row) setCustomer(row.name);
            }}
          >
            <option value={0}>Aucun {settings.labels.customer.toLowerCase()} / passage</option>
            {customers.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name}
                {row.balance > 0 ? ` — doit ${formatMoney(row.balance)}` : ''}
              </option>
            ))}
          </select>
        </Field>
        {customerId === 0 ? (
          <Field label="Nom libre (facultatif)">
            <input
              className={inputCls}
              placeholder={`Nom du ${settings.labels.customer.toLowerCase()}`}
              value={customer}
              onChange={(event) => setCustomer(event.target.value)}
            />
          </Field>
        ) : null}
        {customerId === 0 && (Number.parseInt(refund, 10) || 0) > 0 ? (
          <Field label="Remarque (facultative)" hint="Conservée au journal : un remboursement sans client est toujours tracé">
            <input
              className={inputCls}
              placeholder="Ex. client de passage, bouteille d’un voisin…"
              value={note}
              maxLength={200}
              onChange={(event) => setNote(event.target.value)}
            />
          </Field>
        ) : null}
        <div className="rounded-md border-l-2 border-clay-500 bg-clay-50 px-3 py-2.5 text-[12px] leading-snug text-clay-800">
          La {settings.labels.emptyBottle.toLowerCase()} entre en stock. Le remboursement sort de la {settings.labels.cash.toLowerCase()}.
          {selectedCustomer && selectedCustomer.balance > 0
            ? ` La ${settings.labels.deposit.toLowerCase()} sera d’abord imputée sur la dette de ${selectedCustomer.name} (${formatMoney(
                selectedCustomer.balance,
              )}).`
            : ''}
          {selected
            ? ` ${settings.labels.deposit} habituelle : ${formatMoney(selected.depositPrice)}.`
            : ''}
        </div>
      </div>
    </Modal>
  );
}

function AdjustModal({
  rows,
  initialProductId,
  onClose,
}: {
  rows: StockRow[];
  initialProductId?: number;
  onClose: () => void;
}) {
  const { show } = useToast();
  const { user } = useAuth();
  const settings = useSettings();
  const firstId = initialProductId ?? rows[0]?.id ?? 0;
  const firstRow = rows.find((row) => row.id === firstId);
  const [productId, setProductId] = useState(firstId);
  const [actualFull, setActualFull] = useState(String(firstRow?.full ?? 0));
  const [actualEmpty, setActualEmpty] = useState(String(firstRow?.empty ?? 0));
  const [reason, setReason] = useState<string>(settings.adjustmentReasons[0] ?? '');
  const [saving, setSaving] = useState(false);

  const selected = rows.find((row) => row.id === productId);
  const fullTarget = Number.parseInt(actualFull, 10);
  const emptyTarget = Number.parseInt(actualEmpty, 10);
  const fullDelta = Number.isFinite(fullTarget) ? fullTarget - (selected?.full ?? 0) : 0;
  const emptyDelta = Number.isFinite(emptyTarget) ? emptyTarget - (selected?.empty ?? 0) : 0;

  function changeProduct(value: number) {
    setProductId(value);
    const row = rows.find((item) => item.id === value);
    setActualFull(String(row?.full ?? 0));
    setActualEmpty(String(row?.empty ?? 0));
  }

  async function submit() {
    if (!selected) return;
    if (!reason.trim()) {
      show('Indiquez le motif.', 'error');
      return;
    }
    if (!Number.isFinite(fullTarget) || !Number.isFinite(emptyTarget) || fullTarget < 0 || emptyTarget < 0) {
      show('Saisissez des quantités comptées valides (nombres entiers, 0 ou plus).', 'error');
      return;
    }
    if (fullDelta === 0 && emptyDelta === 0) {
      show('Aucun écart entre le stock théorique et le comptage.', 'error');
      return;
    }
    setSaving(true);
    try {
      await saveAdjustment({
        productId: selected.id!,
        fullDelta,
        emptyDelta,
        reason,
        createdBy: user?.name,
        actorRole: user?.role,
      });
      show(`Enregistré : ${settings.labels.adjustment}.`);
      onClose();
    } catch (error) {
      show(
        error instanceof Error
          ? error.message
          : `Erreur lors de : ${settings.labels.adjustment.toLowerCase()}.`,
        'error',
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      title={settings.labels.adjustment}
      subtitle={`Saisissez le stock réellement compté dans le ${settings.labels.warehouse.toLowerCase()}.`}
      onClose={onClose}
      footer={
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={onClose}>
            Annuler
          </Button>
          <Button className="flex-1" onClick={submit} disabled={saving || !selected}>
            {saving ? 'Enregistrement…' : settings.labels.adjustment}
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <Field label={settings.labels.product}>
          <select
            className={selectCls}
            value={productId}
            onChange={(event) => changeProduct(Number(event.target.value))}
          >
            {rows.map((row) => (
              <option key={row.id} value={row.id}>
                {row.brandName} · {row.name}
              </option>
            ))}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Pleines comptées" hint={`Théorique : ${selected?.full ?? 0}`}>
            <input
              type="number"
              inputMode="numeric"
              className={inputCls}
              value={actualFull}
              onChange={(event) => setActualFull(event.target.value)}
            />
          </Field>
          <Field label="Vides comptées" hint={`Théorique : ${selected?.empty ?? 0}`}>
            <input
              type="number"
              inputMode="numeric"
              className={inputCls}
              value={actualEmpty}
              onChange={(event) => setActualEmpty(event.target.value)}
            />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-md border border-slate-200 bg-slate-50/70 px-3 py-2">
            <p className="text-[12px] font-medium text-slate-400">
              Écart {settings.labels.fullBottles.toLowerCase()}
            </p>
            <p
              className={cx(
                'text-[17px] font-semibold leading-tight tabular-nums',
                fullDelta === 0 ? 'text-slate-500' : fullDelta > 0 ? 'text-brand-700' : 'text-red-600',
              )}
            >
              {fullDelta > 0 ? '+' : ''}
              {fullDelta}
            </p>
          </div>
          <div className="rounded-md border border-slate-200 bg-slate-50/70 px-3 py-2">
            <p className="text-[12px] font-medium text-slate-400">
              Écart {settings.labels.emptyBottles.toLowerCase()}
            </p>
            <p
              className={cx(
                'text-[17px] font-semibold leading-tight tabular-nums',
                emptyDelta === 0 ? 'text-slate-500' : emptyDelta > 0 ? 'text-brand-700' : 'text-red-600',
              )}
            >
              {emptyDelta > 0 ? '+' : ''}
              {emptyDelta}
            </p>
          </div>
        </div>
        <Field label="Motif" hint="Libre : saisissez le motif de votre choix.">
          <input
            className={inputCls}
            list="adjustment-reason-options"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Ex. inventaire, casse, perte…"
          />
          <datalist id="adjustment-reason-options">
            {settings.adjustmentReasons.map((item) => (
              <option key={item} value={item} />
            ))}
          </datalist>
        </Field>
      </div>
    </Modal>
  );
}

export function StockPage() {
  const stock = useStock();
  const settings = useSettings();
  const { can } = useAuth();
  const warehouses = useWarehouses();
  const activeWarehouseId = useActiveWarehouseId();
  const activeWarehouse = warehouses.find((warehouse) => warehouse.id === activeWarehouseId);
  const [supplierFilter, setSupplierFilter] = useState<number | 'all'>('all');
  const [searchQuery] = useSearchParams();
  const [search, setSearch] = useState(() => searchQuery.get('q') ?? '');
  const [onlyAlerts, setOnlyAlerts] = useState(false);
  const [returnOpen, setReturnOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [preselect, setPreselect] = useState<number | undefined>(undefined);

  const activeRows = useMemo(() => stock.filter((row) => row.active), [stock]);
  const filteredRows = useMemo(() => {
    return activeRows.filter((row) => {
      if (supplierFilter !== 'all' && row.brandId !== supplierFilter) return false;
      if (onlyAlerts && row.full > row.lowStock) return false;
      return matchesSearch(search, row.brandName, row.name);
    });
  }, [activeRows, supplierFilter, search, onlyAlerts]);

  const suppliers = useMemo(() => {
    const map = new Map<number, string>();
    for (const row of activeRows) if (row.brandId != null) map.set(row.brandId, row.brandName);
    return [...map.entries()].map(([id, name]) => ({ id, name }));
  }, [activeRows]);

  const totalFull = activeRows.reduce((sum, row) => sum + row.full, 0);
  const totalEmpty = activeRows.reduce((sum, row) => sum + row.empty, 0);
  const stockValue = activeRows.reduce(
    (sum, row) => sum + row.full * row.purchasePrice + row.empty * row.depositPrice,
    0,
  );
  const alertsCount = activeRows.filter((row) => row.full <= row.lowStock).length;

  const recentMovements = useLiveQuery(
    async () => {
      const [movements, products, suppliersList] = await Promise.all([
        db.stockMovements.orderBy('date').reverse().limit(12).toArray(),
        db.products.toArray(),
        db.brands.toArray(),
      ]);
      const productMap = new Map(products.map((product) => [product.id!, product]));
      const supplierMap = new Map(suppliersList.map((supplier) => [supplier.id!, supplier.name]));
      return movements.map((movement) => {
        const product = productMap.get(movement.productId);
        return {
          ...movement,
          productName: product?.name ?? 'Produit supprimé',
          brandName: product?.brandId != null ? supplierMap.get(product.brandId) ?? '' : '',
        };
      });
    },
    [],
    [],
  );

  function openReturn(productId?: number) {
    setPreselect(productId);
    setReturnOpen(true);
  }

  function openAdjust(productId?: number) {
    setPreselect(productId);
    setAdjustOpen(true);
  }

  return (
    <div>
      <PageHeader
        title="Stock"
        subtitle={
          activeWarehouse
            ? `${settings.labels.fullBottles}, ${settings.labels.emptyBottles.toLowerCase()} et mouvements de « ${activeWarehouse.name} ».`
            : `${settings.labels.fullBottles}, ${settings.labels.emptyBottles.toLowerCase()} et mouvements du ${settings.labels.warehouse.toLowerCase()}.`
        }
        actions={
          <>
            <Link to="/depots">
              <Button variant="outline" size="sm">
                <Warehouse className="size-4" /> {settings.labels.warehouses}
              </Button>
            </Link>
            {can('stock.adjust') ? (
              <Link to="/inventaire">
                <Button variant="outline" size="sm">
                  <ClipboardList className="size-4" /> {settings.labels.inventory}
                </Button>
              </Link>
            ) : null}
            <Button variant="outline" size="sm" onClick={() => setSheetOpen(true)}>
              <Send className="size-4" /> Vides à rendre
            </Button>
            <Button variant="outline" size="sm" onClick={() => openReturn()}>
              <Undo2 className="size-4" /> {settings.labels.emptyReturn}
            </Button>
            <Button variant="outline" size="sm" onClick={() => openAdjust()}>
              <SlidersHorizontal className="size-4" /> {settings.labels.adjustment}
            </Button>
            <Link to="/achats">
              <Button size="sm">
                <Truck className="size-4" /> {settings.labels.purchase}
              </Button>
            </Link>
          </>
        }
      />

      <div className={`${statBandCls} grid-cols-2 lg:grid-cols-4`}>
        <Stat
          label={settings.labels.fullBottles}
          value={totalFull}
          hint={`prêtes à la ${settings.labels.sale.toLowerCase()}`}
          icon={<Package className="size-4" />}
          tone="brand"
        />
        <Stat
          label={settings.labels.emptyBottles}
          value={totalEmpty}
          hint="à rendre au fournisseur"
          icon={<PackageOpen className="size-4" />}
          tone="slate"
        />
        {can('finance.view') ? (
          <Stat
            label="Valeur du stock"
            value={formatMoney(stockValue)}
            hint={`${settings.labels.fullBottles.toLowerCase()} + ${settings.labels.deposit.toLowerCase()}`}
            icon={<ArrowLeftRight className="size-4" />}
            tone="amber"
          />
        ) : null}
        <Stat
          label="Alertes"
          value={alertsCount}
          hint="produit(s) sous le seuil"
          icon={<AlertTriangle className="size-4" />}
          tone={alertsCount > 0 ? 'amber' : 'emerald'}
        />
      </div>

      <Card className="mt-4">
        <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="relative flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <input
              className={cx(inputCls, 'pl-10')}
              placeholder={`Rechercher un ${settings.labels.product.toLowerCase()}…`}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-full sm:w-56">
              <select
                className={selectCls}
                value={supplierFilter}
                onChange={(event) =>
                  setSupplierFilter(event.target.value === 'all' ? 'all' : Number(event.target.value))
                }
              >
                <option value="all">Toutes les {settings.labels.brands.toLowerCase()}</option>
                {suppliers.map((supplier) => (
                  <option key={supplier.id} value={supplier.id}>
                    {supplier.name}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => setOnlyAlerts((value) => !value)}
              className={cx(
                'inline-flex h-10 items-center gap-1.5 rounded-md border px-3 text-[12px] font-medium transition',
                onlyAlerts
                  ? 'border-clay-300 bg-clay-50 text-clay-700'
                  : 'border-slate-200 bg-surface text-slate-600 hover:bg-slate-50',
              )}
            >
              <AlertTriangle className="size-3.5" /> Alertes
            </button>
          </div>
        </div>

        {/* Tableau PC */}
        <div className="hidden overflow-x-auto lg:block">
          <table className="w-full border-t border-slate-100 text-left">
            <thead>
              <tr className="text-[12px] font-bold uppercase tracking-[0.06em] text-slate-400">
                <th className="px-5 py-2.5">{settings.labels.product}</th>
                <th className="px-3 py-2.5 text-center">{settings.labels.fullBottles}</th>
                <th className="px-3 py-2.5 text-center">{settings.labels.emptyBottles}</th>
                <th className="px-3 py-2.5 text-center">Seuil</th>
                <th className="px-3 py-2.5 text-center">À recommander</th>
                {can('finance.view') ? <th className="px-3 py-2.5 text-right">Valeur</th> : null}
                <th className="px-5 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRows.map((row) => {
                const low = row.full <= row.lowStock;
                const recommend = low ? Math.max(0, row.lowStock * 2 - row.full) : 0;
                return (
                  <tr key={row.id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3">
                      <p className="text-[13px] font-bold text-slate-800">{row.name}</p>
                      <p className="text-[12px] text-slate-400">{row.brandName}</p>
                    </td>
                    <td className="px-3 py-3 text-center">
                      <span
                        className={cx(
                          'inline-grid min-w-8 place-items-center rounded px-2 py-1 text-[12.5px] font-semibold tabular-nums',
                          row.full === 0
                            ? 'bg-red-50 text-red-600'
                            : low
                              ? 'bg-clay-50 text-clay-700'
                              : 'bg-brand-50 text-brand-700',
                        )}
                      >
                        {row.full}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-center">
                      <span className="inline-grid min-w-8 place-items-center rounded-md bg-slate-100 px-2 py-1 text-[13px] font-bold tabular-nums text-slate-600">
                        {row.empty}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-center text-[12px] tabular-nums text-slate-400">
                      {row.lowStock}
                    </td>
                    <td className="px-3 py-3 text-center">
                      {recommend > 0 ? (
                        <Link
                          to={`/achats?produit=${row.id}`}
                          className="inline-flex items-center gap-1 rounded bg-clay-50 px-2 py-1 text-[12px] font-semibold text-clay-700 hover:bg-clay-100"
                          title={`${settings.labels.purchase} : ${recommend} ${settings.labels.bottles.toLowerCase()}`}
                        >
                          <Truck className="size-3" /> {recommend}
                        </Link>
                      ) : (
                        <span className="text-[12px] text-slate-500">—</span>
                      )}
                    </td>
                    {can('finance.view') ? (
                      <td className="px-3 py-3 text-right text-[12px] font-semibold tabular-nums text-slate-600">
                        {formatMoney(row.full * row.purchasePrice + row.empty * row.depositPrice)}
                      </td>
                    ) : null}
                    <td className="px-5 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openReturn(row.id)}
                          title={settings.labels.emptyReturn}
                        >
                          <Undo2 className="size-3.5" /> {settings.labels.emptyReturn}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openAdjust(row.id)}
                          title={settings.labels.adjustment}
                        >
                          <SlidersHorizontal className="size-3.5" />
                        </Button>
                        <Link to={`/achats?produit=${row.id}`}>
                          <Button variant="secondary" size="sm">
                            <Truck className="size-3.5" /> {settings.labels.purchase}
                          </Button>
                        </Link>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {filteredRows.length === 0 ? (
            <EmptyState
              icon={<Package className="size-5" />}
              title={`Aucun ${settings.labels.product.toLowerCase()} ne correspond`}
              description={`Modifiez le filtre ou ajoutez un ${settings.labels.product.toLowerCase()} dans les paramètres.`}
            />
          ) : null}
        </div>

        {/* Cartes mobile */}
        <div className="grid gap-2.5 border-t border-slate-100 p-3 sm:grid-cols-2 lg:hidden">
          {filteredRows.map((row) => {
            const low = row.full <= row.lowStock;
            const recommend = low ? Math.max(0, row.lowStock * 2 - row.full) : 0;
            return (
              <div key={row.id} className="rounded-md border border-slate-200 p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-[15px] font-medium text-slate-800">
                      {row.name}
                    </p>
                    <p className="text-[12px] text-slate-400">{row.brandName}</p>
                  </div>
                  {low ? (
                    <Badge tone="amber">
                      <AlertTriangle className="size-3" /> Seuil
                    </Badge>
                  ) : (
                    <Badge tone="brand">OK</Badge>
                  )}
                </div>
                {recommend > 0 ? (
                  <Link
                    to={`/achats?produit=${row.id}`}
                    className="mt-2 flex items-center justify-between rounded-md border border-clay-200 bg-clay-50 px-2.5 py-1.5 text-[12px] font-medium text-clay-800"
                  >
                    <span className="inline-flex items-center gap-1">
                      <Truck className="size-3.5" /> Réapprovisionner
                    </span>
                    <span className="font-semibold">{recommend} {settings.labels.bottles.toLowerCase()}</span>
                  </Link>
                ) : null}
                <div className="mt-2.5 grid grid-cols-2 gap-2">
                  <div className="rounded-md border border-slate-200 bg-slate-50/60 px-2.5 py-1.5">
                    <p className="text-[12px] font-medium text-slate-400">
                      {settings.labels.fullBottles}
                    </p>
                    <p className="text-[17px] font-semibold leading-tight tabular-nums text-slate-900">
                      {formatNumber(row.full)}
                    </p>
                  </div>
                  <div className="rounded-md border border-slate-200 bg-slate-50/60 px-2.5 py-1.5">
                    <p className="text-[12px] font-medium text-slate-400">
                      {settings.labels.emptyBottles}
                    </p>
                    <p className="text-[17px] font-semibold leading-tight tabular-nums text-slate-600">
                      {formatNumber(row.empty)}
                    </p>
                  </div>
                </div>
                <div className="mt-2 flex items-center gap-1.5">
                  <Button variant="outline" size="sm" className="flex-1" onClick={() => openReturn(row.id)}>
                    <Undo2 className="size-3.5" /> {settings.labels.emptyReturn}
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => openAdjust(row.id)}>
                    <SlidersHorizontal className="size-3.5" />
                  </Button>
                  <Link to={`/achats?produit=${row.id}`}>
                    <Button variant="secondary" size="sm">
                      <Truck className="size-3.5" />
                    </Button>
                  </Link>
                </div>
              </div>
            );
          })}
          {filteredRows.length === 0 ? (
            <div className="col-span-full">
              <EmptyState
                icon={<Package className="size-5" />}
                title={`Aucun ${settings.labels.product.toLowerCase()}`}
                description={`Modifiez le filtre ou ajoutez un ${settings.labels.product.toLowerCase()}.`}
              />
            </div>
          ) : null}
        </div>
      </Card>

      <Card className="mt-4">
        <CardHeader
          title="Derniers mouvements"
          subtitle={`Traçabilité des entrées et sorties de ${settings.labels.bottles.toLowerCase()}`}
        />
        <div className="px-4 pb-3 pt-1 sm:px-5">
          {recentMovements.length === 0 ? (
            <EmptyState
              icon={<ArrowLeftRight className="size-5" />}
              title="Aucun mouvement"
              description={`Les entrées et sorties de ${settings.labels.bottles.toLowerCase()} apparaîtront ici.`}
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {recentMovements.map((movement) => (
                <li key={movement.id} className="flex items-center gap-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12px] font-semibold text-slate-700">
                      {stockTypeLabel(movement.type, settings.labels)} · {movement.brandName}{' '}
                      {movement.productName}
                    </p>
                    <p className="text-[12px] text-slate-400">
                      {formatDateTime(movement.date)}
                      {movement.note ? ` · ${movement.note}` : ''}
                      {' · '}
                      <span className="text-slate-500">par {movement.createdBy ?? 'non renseigné'}</span>
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {movement.fullDelta !== 0 ? (
                      <span
                        className={cx(
                          'rounded-md px-1.5 py-0.5 text-[12px] font-bold tabular-nums',
                          movement.fullDelta > 0
                            ? 'bg-brand-50 text-brand-700'
                            : 'bg-red-50 text-red-600',
                        )}
                      >
                        {movement.fullDelta > 0 ? '+' : ''}
                        {movement.fullDelta} P
                      </span>
                    ) : null}
                    {movement.emptyDelta !== 0 ? (
                      <span
                        className={cx(
                          'rounded-md px-1.5 py-0.5 text-[12px] font-bold tabular-nums',
                          movement.emptyDelta > 0
                            ? 'bg-brand-50 text-brand-700'
                            : 'bg-clay-50 text-clay-700',
                        )}
                      >
                        {movement.emptyDelta > 0 ? '+' : ''}
                        {movement.emptyDelta} V
                      </span>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>

      {sheetOpen ? (
        <EmptiesReturnSheet rows={activeRows} store={settings} onClose={() => setSheetOpen(false)} />
      ) : null}
      {returnOpen ? (
        <EmptyReturnModal
          rows={activeRows}
          initialProductId={preselect}
          onClose={() => setReturnOpen(false)}
        />
      ) : null}
      {adjustOpen ? (
        <AdjustModal
          rows={activeRows}
          initialProductId={preselect}
          onClose={() => setAdjustOpen(false)}
        />
      ) : null}
    </div>
  );
}
