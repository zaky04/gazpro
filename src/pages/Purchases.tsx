import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Banknote,
  ChevronDown,
  Info,
  PackageCheck,
  Plus,
  Trash2,
  Truck,
  Wallet,
} from 'lucide-react';
import {
  db,
  loadSupplierBalances,
  recordSupplierPayment,
  savePurchase,
} from '../db/db';
import type { PurchasePaymentMode, SupplierBalance, SupplierPayment } from '../db/types';
import { useStock, useSettings } from '../lib/hooks';
import { CASH_VALUE, PaymentMethodField, type PaymentMethodValue } from '../components/PaymentMethodField';
import { useAuth } from '../lib/auth-context';
import { dayKey, getPeriodRange, isInRange, type PeriodKey } from '../lib/dates';
import { PeriodPicker } from '../components/PeriodPicker';
import { PointCard } from '../components/PeriodSummary';
import { formatDate, formatMoney } from '../lib/format';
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
  textareaCls,
} from '../components/ui';
import { useToast } from '../components/Toast';
import { useVoidDialog } from '../components/VoidModal';
import { HistoryButton } from '../components/HistoryButton';
import { voidPurchase, voidSupplierPayment } from '../db/voids';

interface PurchaseLineState {
  key: number;
  productId: number;
  qty: string;
  unitCost: string;
  empties: string;
}

/* -------------------------------------------------------------------------- */
/*                          Compte courant fournisseur                        */
/* -------------------------------------------------------------------------- */

function SupplierAccountModal({
  balance,
  onClose,
}: {
  balance: SupplierBalance;
  onClose: () => void;
}) {
  const { show } = useToast();
  const { user, can } = useAuth();
  const { askVoid, canVoid, dialog } = useVoidDialog();
  const settings = useSettings();
  const [amount, setAmount] = useState(String(Math.max(0, balance.balance)));
  const [dateStr, setDateStr] = useState(dayKey(new Date()));
  const [note, setNote] = useState('');
  const [pay, setPay] = useState<PaymentMethodValue>(CASH_VALUE);
  const [saving, setSaving] = useState(false);

  const liveBalances = useLiveQuery(
    async () => loadSupplierBalances(),
    [balance.supplierId],
    [] as SupplierBalance[],
  );
  const live = liveBalances.find((row) => row.supplierId === balance.supplierId) ?? balance;

  const payments = useLiveQuery(
    async () =>
      (await db.supplierPayments.where('supplierId').equals(balance.supplierId).toArray()).filter((p) => !p.voidedAt).sort(
        (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
      ),
    [balance.supplierId],
    [] as SupplierPayment[],
  );

  const value = Math.max(0, Number.parseInt(amount, 10) || 0);
  const remaining = Math.max(0, live.balance - value);

  async function submit() {
    if (value <= 0) {
      show('Indiquez un montant supérieur à zéro.', 'error');
      return;
    }
    if (value > live.balance) {
      show('Le montant dépasse le solde dû à ce fournisseur.', 'error');
      return;
    }
    setSaving(true);
    try {
      await recordSupplierPayment({
        supplierId: balance.supplierId,
        amount: value,
        method: pay.method,
        reference: pay.reference,
        note,
        date: dateStr ? new Date(`${dateStr}T12:00:00`).toISOString() : undefined,
        createdBy: user?.name,
      });
      show('Règlement fournisseur enregistré.');
      setAmount('');
      setNote('');
    } catch (error) {
      show(error instanceof Error ? error.message : 'Règlement impossible.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
    {dialog}
    <Modal
      open
      title={`Compte — ${live.supplierName}`}
      subtitle={`${settings.labels.purchases} à ${settings.labels.credit.toLowerCase()}, règlements et solde dû`}
      onClose={onClose}
      width="md"
    >
      <div className="space-y-3">
        <div className="grid grid-cols-3 gap-2">
          {[
            { label: `${settings.labels.purchases} à ${settings.labels.credit.toLowerCase()}`, value: live.creditPurchases },
            { label: 'Déjà réglé', value: live.paid },
            { label: 'Reste dû', value: Math.max(0, live.balance) },
          ].map((item) => (
            <div key={item.label} className="rounded-md border border-slate-200 bg-slate-50/60 px-3 py-2.5">
              <p className="text-[12px] font-medium text-slate-500">{item.label}</p>
              <p className="mt-1 text-[13px] font-semibold tabular-nums text-slate-800">
                {formatMoney(item.value)}
              </p>
            </div>
          ))}
        </div>

        <div className="rounded-md border border-slate-200 p-3">
          <p className="mb-2 text-[12px] font-semibold text-slate-600">
            Enregistrer un règlement
          </p>
          <div className="space-y-2.5">
            <div className="grid grid-cols-2 gap-2.5">
              <Field label="Montant (FCFA)">
                <input
                  type="number"
                  min={0}
                  inputMode="numeric"
                  className={inputCls}
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  placeholder="0"
                />
              </Field>
              <Field label="Date">
                <input
                  type="date"
                  className={inputCls}
                  value={dateStr}
                  onChange={(event) => setDateStr(event.target.value)}
                />
              </Field>
            </div>
            <PaymentMethodField value={pay} onChange={setPay} label="Payé avec" />
            <Field label="Note (facultatif)">
              <input
                className={inputCls}
                placeholder="N° de reçu, remarque…"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                maxLength={120}
              />
            </Field>
            <div className="flex items-center justify-between gap-2">
              <p className="text-[12px] text-slate-400">
                Reste dû après règlement :{' '}
                <span className="font-semibold text-slate-600">{formatMoney(remaining)}</span>
              </p>
              <Button size="sm" onClick={submit} disabled={saving || live.balance <= 0}>
                <Wallet className="size-3.5" /> {saving ? 'Enregistrement…' : 'Régler'}
              </Button>
            </div>
          </div>
        </div>

        <div>
          <p className="mb-1.5 text-[12px] font-semibold text-slate-600">
            Historique des règlements
          </p>
          {payments.length === 0 ? (
            <p className="rounded-md border border-dashed border-slate-200 px-3 py-5 text-center text-[12px] text-slate-400">
              Aucun règlement enregistré.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
              {payments.map((payment) => (
                <li key={payment.id} className="flex items-center gap-2.5 px-3 py-2.5">
                  <Banknote className="size-4 shrink-0 text-brand-700" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12px] font-medium text-slate-800">
                      {payment.note || 'Règlement fournisseur'}
                    </p>
                    <p className="text-[12px] text-slate-400">
                      {formatDate(payment.date)} · par {payment.createdBy ?? 'non renseigné'}
                    </p>
                  </div>
                  <span className="shrink-0 text-[12.5px] font-semibold tabular-nums text-brand-700">
                    {formatMoney(payment.amount)}
                  </span>
                  <HistoryButton entity="supplierPayment" id={payment.id!} title="Règlement fournisseur" />
                  {can('records.delete') && canVoid(payment.date) ? (
                    <button
                      type="button"
                      onClick={() =>
                        askVoid({
                          title: 'Annuler ce règlement',
                          confirmLabel: 'Annuler l’opération',
                          successMessage: 'Règlement annulé.',
                          run: (o) => voidSupplierPayment(payment.id!, o),
                        })
                      }
                      className="grid size-7 shrink-0 place-items-center rounded-md text-slate-300 transition hover:bg-red-50 hover:text-red-600"
                      aria-label="Annuler le règlement"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>

        <p className="text-[12px] leading-snug text-slate-400">
          Un règlement sort de la caisse et réduit la dette fournisseur. Les achats à crédit
          n’affectent pas la caisse tant qu’ils ne sont pas réglés.
        </p>
      </div>
    </Modal>
    </>
  );
}

export function PurchasesPage() {
  const { show } = useToast();
  const { user, can } = useAuth();
  const { askVoid, canVoid, dialog } = useVoidDialog();
  const settings = useSettings();
  const stock = useStock();
  const suppliers = useLiveQuery(async () => db.suppliers.toArray(), [], []);
  const products = useLiveQuery(async () => db.products.toArray(), [], []);

  const [supplierId, setSupplierId] = useState(0);
  const [dateStr, setDateStr] = useState(dayKey(new Date()));
  const [lines, setLines] = useState<PurchaseLineState[]>([]);
  const [notes, setNotes] = useState('');
  const [paymentMode, setPaymentMode] = useState<PurchasePaymentMode>('cash');
  const [purchasePay, setPurchasePay] = useState<PaymentMethodValue>(CASH_VALUE);
  const [saving, setSaving] = useState(false);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [accountFor, setAccountFor] = useState<SupplierBalance | null>(null);
  const keyRef = useRef(1);
  const initialized = useRef(false);
  const [searchParams] = useSearchParams();
  const supplierBalances = useLiveQuery(async () => loadSupplierBalances(), [], []);

  // Le fournisseur se choisit à chaque approvisionnement : tous les produits actifs sont proposés.
  const supplierProducts = useMemo(
    () =>
      products
        .filter((product) => product.active)
        .sort((a, b) => (a.brandId ?? 0) - (b.brandId ?? 0) || a.name.localeCompare(b.name)),
    [products],
  );

  useEffect(() => {
    if (initialized.current) return;
    if (suppliers.length === 0 || products.length === 0) return;
    const requestedSupplier = Number.parseInt(searchParams.get('fournisseur') ?? '', 10);
    const requestedProduct = Number.parseInt(searchParams.get('produit') ?? '', 10);
    const active = products.filter((product) => product.active);
    const first = active.find((product) => product.id === requestedProduct) ?? supplierProducts[0];
    const chosenSupplier =
      suppliers.find((supplier) => supplier.id === requestedSupplier) ??
      suppliers.find((supplier) => supplier.id === first?.supplierId) ??
      suppliers[0];
    setSupplierId(chosenSupplier.id!);
    if (first) {
      setLines([
        {
          key: keyRef.current++,
          productId: first.id!,
          qty: '10',
          unitCost: String(first.lastPurchasePrice ?? first.purchasePrice),
          empties: '0',
        },
      ]);
    }
    initialized.current = true;
  }, [suppliers, products, supplierProducts, searchParams]);

  const purchases = useLiveQuery(
    async () => (await db.purchases.orderBy('date').reverse().toArray()).filter((p) => !p.voidedAt),
    [],
    [],
  );
  const purchaseItems = useLiveQuery(async () => db.purchaseItems.toArray(), [], []);
  const [historyPeriod, setHistoryPeriod] = useState<PeriodKey>('all');
  const historyRange = useMemo(() => getPeriodRange(historyPeriod), [historyPeriod]);
  const shownPurchases = useMemo(
    () => purchases.filter((purchase) => isInRange(purchase.date, historyRange)),
    [purchases, historyRange],
  );

  const suppliersById = useMemo(
    () => new Map(suppliers.map((supplier) => [supplier.id!, supplier.name])),
    [suppliers],
  );
  const productsById = useMemo(
    () => new Map(products.map((product) => [product.id!, product])),
    [products],
  );
  const stockById = useMemo(
    () => new Map(stock.map((row) => [row.id!, row])),
    [stock],
  );

  const total = lines.reduce((sum, line) => {
    const qty = Number.parseInt(line.qty, 10) || 0;
    const cost = Number.parseInt(line.unitCost, 10) || 0;
    return sum + qty * cost;
  }, 0);

  function changeSupplier(value: number) {
    // Changer de fournisseur ne vide plus la saisie : les produits ne lui sont pas liés.
    setSupplierId(value);
  }

  function addLine() {
    const used = new Set(lines.map((line) => line.productId));
    const candidate = supplierProducts.find((product) => !used.has(product.id!));
    if (!candidate) {
      show('Tous les produits actifs sont déjà dans cette opération.', 'info');
      return;
    }
    setLines((current) => [
      ...current,
      {
        key: keyRef.current++,
        productId: candidate.id!,
        qty: '10',
        unitCost: String(candidate.lastPurchasePrice ?? candidate.purchasePrice),
        empties: '0',
      },
    ]);
  }

  function updateLine(key: number, patch: Partial<PurchaseLineState>) {
    setLines((current) =>
      current.map((line) => (line.key === key ? { ...line, ...patch } : line)),
    );
  }

  function changeLineProduct(key: number, productId: number) {
    const product = productsById.get(productId);
    updateLine(key, {
      productId,
      unitCost: String(product?.lastPurchasePrice ?? product?.purchasePrice ?? 0),
      empties: '0',
    });
  }

  function removeLine(key: number) {
    setLines((current) => current.filter((line) => line.key !== key));
  }

  async function submit() {
    if (!supplierId) {
      show('Choisissez un fournisseur.', 'error');
      return;
    }
    const validLines = lines
      .map((line) => ({
        productId: line.productId,
        qty: Number.parseInt(line.qty, 10) || 0,
        unitCost: Number.parseInt(line.unitCost, 10) || 0,
        emptiesReturned: Number.parseInt(line.empties, 10) || 0,
      }))
      .filter((line) => line.qty > 0);
    if (validLines.length === 0) {
      show('Ajoutez au moins une ligne avec une quantité.', 'error');
      return;
    }
    setSaving(true);
    try {
      await savePurchase({
        supplierId,
        paymentMode,
        paymentMethod: purchasePay.method,
        paymentRef: purchasePay.reference,
        notes,
        lines: validLines,
        date: dateStr ? new Date(`${dateStr}T12:00:00`).toISOString() : undefined,
        createdBy: user?.name,
        labels: settings.labels,
      });
      show(`Enregistré : ${settings.labels.purchase}. Stock mis à jour.`);
      setNotes('');
      setExpandedId(null);
      const first = supplierProducts[0];
      if (first) {
        setLines([
          {
            key: keyRef.current++,
            productId: first.id!,
            qty: '10',
            unitCost: String(first.lastPurchasePrice ?? first.purchasePrice),
            empties: '0',
          },
        ]);
      }
    } catch (error) {
      show(
        error instanceof Error
          ? error.message
          : `Impossible d’enregistrer : ${settings.labels.purchase.toLowerCase()}.`,
        'error',
      );
    } finally {
      setSaving(false);
    }
  }

  function removePurchase(id: number) {
    askVoid({
      title: `Annuler : ${settings.labels.purchase}`,
      description: `Le stock de ${settings.labels.bottles.toLowerCase()} est corrigé et la sortie de caisse contre-passée. Rien n’est effacé : l’annulation est journalisée.`,
      confirmLabel: 'Annuler l’opération',
      successMessage: `${settings.labels.purchase} annulé.`,
      run: (o) => voidPurchase(id, { ...o, labels: settings.labels }),
    });
  }

  return (
    <div>
      {dialog}
      <PageHeader
        title={settings.labels.purchase}
        subtitle={`Enregistrez les entrées de gaz et reprenez les ${settings.labels.emptyBottles.toLowerCase()}.`}
        actions={
          <Link to="/stock">
            <Button variant="outline" size="sm">
              <PackageCheck className="size-4" /> Voir le stock
            </Button>
          </Link>
        }
      />

      {suppliers.length === 0 || products.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Truck className="size-5" />}
            title={`Configurez votre ${settings.labels.warehouse.toLowerCase()}`}
            description={`Ajoutez au moins un ${settings.labels.supplier.toLowerCase()} et un ${settings.labels.product.toLowerCase()} avant votre première opération.`}
            action={
              <Link to={`/parametres?section=${suppliers.length === 0 ? 'fournisseurs' : 'produits'}`}>
                <Button size="sm">Ouvrir les paramètres</Button>
              </Link>
            }
          />
        </Card>
      ) : (
        <Card>
          <CardHeader
            title={settings.labels.purchase}
            subtitle={`Les ${settings.labels.fullBottles.toLowerCase()} entrent en stock, les ${settings.labels.emptyBottles.toLowerCase()} repartent chez le ${settings.labels.supplier.toLowerCase()}.`}
          />
          <div className="space-y-4 p-4 sm:p-5">
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label={settings.labels.supplier}>
                <select
                  className={selectCls}
                  value={supplierId}
                  onChange={(event) => changeSupplier(Number(event.target.value))}
                >
                  {suppliers.map((supplier) => (
                    <option key={supplier.id} value={supplier.id}>
                      {supplier.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Date de l’opération">
                <input
                  type="date"
                  className={inputCls}
                  value={dateStr}
                  onChange={(event) => setDateStr(event.target.value)}
                />
              </Field>
              <Field label="Règlement" hint={paymentMode === 'credit' ? `Dette ${settings.labels.supplier.toLowerCase()}` : `Sortie de ${settings.labels.cash.toLowerCase()} immédiate`}>
                <select
                  className={selectCls}
                  value={paymentMode}
                  onChange={(event) => setPaymentMode(event.target.value as PurchasePaymentMode)}
                >
                  <option value="cash">Payé comptant</option>
                  <option value="credit">À {settings.labels.credit.toLowerCase()} {settings.labels.supplier.toLowerCase()}</option>
                </select>
              </Field>
            </div>
            {paymentMode === 'cash' ? (
              <PaymentMethodField value={purchasePay} onChange={setPurchasePay} label="Payé avec" />
            ) : null}

            <div>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-[12px] font-semibold text-slate-500">
                  {settings.labels.bottles} reçues
                </p>
                <Button variant="secondary" size="sm" onClick={addLine}>
                  <Plus className="size-3.5" /> Ajouter
                </Button>
              </div>

              {lines.length === 0 ? (
                <div className="rounded-md border border-dashed border-slate-200 px-3 py-6 text-center text-[12px] text-slate-400">
                  Aucun {settings.labels.product.toLowerCase()} disponible pour ce {settings.labels.supplier.toLowerCase()}. Ajoutez-en dans les paramètres.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {lines.map((line) => {
                    const row = stockById.get(line.productId);
                    const qty = Number.parseInt(line.qty, 10) || 0;
                    const cost = Number.parseInt(line.unitCost, 10) || 0;
                    return (
                      <div
                        key={line.key}
                        className="rounded-md border border-slate-200 bg-slate-50/40 p-3"
                      >
                        <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_72px_108px_92px_auto] sm:items-end">
                          <div>
                            <label className="mb-1 block text-[12px] font-semibold text-slate-500 sm:hidden">
                              Produit
                            </label>
                            <select
                              className={cx(selectCls, 'bg-surface py-2')}
                              value={line.productId}
                              onChange={(event) =>
                                changeLineProduct(line.key, Number(event.target.value))
                              }
                            >
                              {supplierProducts.map((product) => (
                                <option key={product.id} value={product.id}>
                                  {stockById.get(product.id!)?.brandName ?? '—'} · {product.name}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="mb-1 block text-[12px] font-semibold text-slate-500 sm:hidden">
                              Qté
                            </label>
                            <input
                              type="number"
                              min={0}
                              inputMode="numeric"
                              className={cx(inputCls, 'bg-surface py-2 text-center')}
                              value={line.qty}
                              onChange={(event) =>
                                updateLine(line.key, { qty: event.target.value })
                              }
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-[12px] font-semibold text-slate-500 sm:hidden">
                              {settings.labels.purchasePrice} (F)
                            </label>
                            <input
                              type="number"
                              min={0}
                              inputMode="numeric"
                              className={cx(inputCls, 'bg-surface py-2 text-right')}
                              value={line.unitCost}
                              onChange={(event) =>
                                updateLine(line.key, { unitCost: event.target.value })
                              }
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-[12px] font-semibold text-slate-500 sm:hidden">
                              Vides repris
                            </label>
                            <input
                              type="number"
                              min={0}
                              inputMode="numeric"
                              className={cx(inputCls, 'bg-surface py-2 text-center')}
                              value={line.empties}
                              onChange={(event) =>
                                updateLine(line.key, { empties: event.target.value })
                              }
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => removeLine(line.key)}
                            className="hidden size-9 place-items-center rounded-md text-slate-300 transition hover:bg-red-50 hover:text-red-600 sm:grid"
                            aria-label="Supprimer la ligne"
                          >
                            <Trash2 className="size-4" />
                          </button>
                        </div>
                        <div className="mt-1.5 flex items-center justify-between text-[12px] text-slate-400">
                          <span>
                            Vides en stock : {row?.empty ?? 0}
                            {Number.parseInt(line.empties, 10) > (row?.empty ?? 0)
                              ? ' · quantité trop élevée'
                              : ''}
                          </span>
                          <span className="font-semibold tabular-nums text-slate-600">
                            {formatMoney(qty * cost)}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeLine(line.key)}
                          className="mt-2 inline-flex items-center gap-1 text-[12px] font-semibold text-red-600 sm:hidden"
                        >
                          <Trash2 className="size-3.5" /> Retirer
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <Field label="Note (facultatif)">
              <textarea
                className={textareaCls}
                placeholder="N° de bordereau, chauffeur, remarques…"
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
              />
            </Field>

            <div className="flex flex-col gap-3 border-t border-slate-100 pt-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-[12px] font-semibold text-slate-500">
                  Total à payer
                </p>
                <p className="text-[20px] font-semibold leading-tight tabular-nums text-slate-900">
                  {formatMoney(total)}
                </p>
                <p className="mt-0.5 flex items-center gap-1 text-[12px] text-slate-400">
                  <Info className="size-3" /> Le {settings.labels.purchasePrice.toLowerCase()} moyen des produits sera recalculé (stock existant + arrivage).
                </p>
              </div>
              <Button size="lg" onClick={submit} disabled={saving || lines.length === 0}>
                <Truck className="size-4.5" />
                {saving ? 'Enregistrement…' : 'Enregistrer'}
              </Button>
            </div>
          </div>
        </Card>
      )}

      <Card className="mt-4">
        <CardHeader
          title={`Comptes ${settings.labels.suppliers.toLowerCase()}`}
          subtitle={`${settings.labels.purchases} à ${settings.labels.credit.toLowerCase()}, règlements et reste dû`}
          action={
            <Badge tone="amber">
              Total dû{' '}
              {formatMoney(
                supplierBalances.reduce((sum, row) => sum + Math.max(0, row.balance), 0),
              )}
            </Badge>
          }
        />
        <div className="px-4 pb-3 sm:px-5">
          {supplierBalances.length === 0 ? (
            <EmptyState
              icon={<Truck className="size-5" />}
              title={`Aucun ${settings.labels.supplier.toLowerCase()}`}
              description={`Ajoutez vos ${settings.labels.suppliers.toLowerCase()} dans les paramètres.`}
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {supplierBalances.map((row) => (
                <li key={row.supplierId} className="flex flex-wrap items-center gap-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12.5px] font-semibold text-slate-700">
                      {row.supplierName}
                    </p>
                    <p className="text-[12px] text-slate-400">
                      Crédit : {formatMoney(row.creditPurchases)} · Réglé : {formatMoney(row.paid)}
                    </p>
                  </div>
                  <p
                    className={
                      row.balance > 0.5
                        ? 'shrink-0 text-[13px] font-semibold tabular-nums text-clay-700'
                        : 'shrink-0 text-[13px] font-semibold tabular-nums text-slate-400'
                    }
                  >
                    {formatMoney(Math.max(0, row.balance))}
                  </p>
                  <Button
                    variant={row.balance > 0.5 ? 'amber' : 'outline'}
                    size="sm"
                    onClick={() => setAccountFor(row)}
                  >
                    <Wallet className="size-3.5" /> {row.balance > 0.5 ? 'Régler' : 'Compte'}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>

      <Card className="mt-4">
        <CardHeader
          title={`Historique — ${settings.labels.purchases}`}
          subtitle={`${historyRange.label} · ${shownPurchases.length} réception(s)`}
        />
        <div className="px-4 pb-3 sm:px-5">
          <div className="mb-3">
            <PeriodPicker value={historyPeriod} onChange={setHistoryPeriod} />
          </div>
          {historyPeriod !== 'all' ? (
            <div className="mb-3">
              <PointCard
                title="Le point"
                range={historyRange.label}
                lines={[
                  {
                    label: 'Réceptions payées comptant',
                    count: shownPurchases.filter((p) => p.paymentMode !== 'credit').length,
                    amount: shownPurchases.filter((p) => p.paymentMode !== 'credit').reduce((sum, p) => sum + p.total, 0),
                  },
                  {
                    label: 'Réceptions à crédit',
                    count: shownPurchases.filter((p) => p.paymentMode === 'credit').length,
                    amount: shownPurchases.filter((p) => p.paymentMode === 'credit').reduce((sum, p) => sum + p.total, 0),
                  },
                  {
                    label: `${settings.labels.bottles} reçues`,
                    count: purchaseItems
                      .filter((item) => shownPurchases.some((p) => p.id === item.purchaseId))
                      .reduce((sum, item) => sum + item.qty, 0),
                    amount: shownPurchases.reduce((sum, p) => sum + p.total, 0),
                  },
                ]}
              />
            </div>
          ) : null}
          {shownPurchases.length === 0 ? (
            <EmptyState
              icon={<Truck className="size-5" />}
              title="Aucun enregistrement"
              description={`Enregistrez votre première réception de ${settings.labels.fullBottles.toLowerCase()}.`}
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {shownPurchases.map((purchase) => {
                const items = purchaseItems.filter((item) => item.purchaseId === purchase.id);
                const expanded = expandedId === purchase.id;
                return (
                  <li key={purchase.id} className="py-2.5">
                    <div className="flex items-center gap-3">
                      <span className="shrink-0 text-brand-700">
                        <Truck className="size-4" />
                      </span>
                      <button
                        type="button"
                        onClick={() => setExpandedId(expanded ? null : purchase.id!)}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <p className="truncate text-[12.5px] font-semibold text-slate-700">
                              {suppliersById.get(purchase.supplierId) ?? '—'}
                            </p>
                            {purchase.paymentMode === 'credit' ? (
                              <Badge tone="amber">À {settings.labels.credit.toLowerCase()}</Badge>
                            ) : null}
                          </div>
                          <p className="text-[12px] text-slate-400">
                            {formatDate(purchase.date)}
                            {purchase.number ? ` · ${purchase.number}` : ''} · {items.length}{' '}
                            {settings.labels.product.toLowerCase()}(s)
                          </p>
                        </div>
                        <p className="shrink-0 text-[14px] font-medium tabular-nums text-slate-800">
                          {formatMoney(purchase.total)}
                        </p>
                        <ChevronDown
                          className={cx(
                            'size-4 shrink-0 text-slate-400 transition',
                            expanded && 'rotate-180',
                          )}
                        />
                      </button>
                      <HistoryButton
                        entity="purchase"
                        id={purchase.id!}
                        title={purchase.number ?? `#${purchase.id}`}
                        size="md"
                      />
                      {can('records.delete') && canVoid(purchase.date) ? (
                        <button
                          type="button"
                          onClick={() => removePurchase(purchase.id!)}
                          className="grid size-8 shrink-0 place-items-center rounded-md text-slate-300 transition hover:bg-red-50 hover:text-red-600"
                          aria-label={`Annuler : ${settings.labels.purchase}`}
                        >
                          <Trash2 className="size-4" />
                        </button>
                      ) : null}
                    </div>
                    {expanded ? (
                      <div className="ml-12 mt-2 space-y-1.5 rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5">
                        {items.map((item) => {
                          const product = productsById.get(item.productId);
                          return (
                            <div
                              key={item.id}
                              className="flex items-center justify-between gap-2 text-[12px]"
                            >
                              <span className="text-slate-600">
                                {product?.name ?? 'Produit supprimé'} × {item.qty}
                                {item.emptiesReturned > 0
                                  ? ` · ${item.emptiesReturned} ${settings.labels.emptyBottles.toLowerCase()} repris`
                                  : ''}
                              </span>
                              <span className="font-semibold tabular-nums text-slate-700">
                                {formatMoney(item.unitCost * item.qty)}
                              </span>
                            </div>
                          );
                        })}
                        {purchase.notes ? (
                          <p className="border-t border-slate-200 pt-1.5 text-[12px] text-slate-400">
                            {purchase.notes}
                          </p>
                        ) : null}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </Card>

      {accountFor ? (
        <SupplierAccountModal balance={accountFor} onClose={() => setAccountFor(null)} />
      ) : null}
    </div>
  );
}
