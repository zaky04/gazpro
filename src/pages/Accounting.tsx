import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BadgePercent,
  Banknote,
  CalendarCheck,
  ChevronDown,
  CreditCard,
  Download,
  FileSpreadsheet,
  Lock,
  PackageOpen,
  Plus,
  Receipt,
  ShoppingCart,
  Trash2,
  TrendingUp,
  Truck,
  Unlock,
  Wallet,
} from 'lucide-react';
import {
  closeDay,
  db,
  dayMethodTotals,
  isCashMovement,
  loadDayClosures,
  saveCashEntry,
  saveExpense,
} from '../db/db';
import type { DayClosure, MethodTotal, Product, StoreLabels } from '../db/types';
import { CASH_VALUE, PaymentMethodField, type PaymentMethodValue } from '../components/PaymentMethodField';
import { useReport, useSettings } from '../lib/hooks';
import { useAuth } from '../lib/auth-context';
import { dayKey, getPeriodRange, isInRange, PERIODS, type PeriodKey } from '../lib/dates';
import { formatDate, formatDayShort, formatMoney, formatNumber, percent, plural } from '../lib/format';
import { cx } from '../lib/cx';
import {
  exportExpensesCsv,
  exportMarginsCsv,
  exportReceivablesCsv,
  exportSalesCsv,
  exportStockCsv,
} from '../lib/exports';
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
  Segmented,
  textareaCls,
} from '../components/ui';
import { useToast } from '../components/Toast';
import { useVoidDialog } from '../components/VoidModal';
import { AuditLogModal } from '../components/AuditLogModal';
import { PeriodPicker } from '../components/PeriodPicker';
import { AuditActions, PointCard, type SummaryLine } from '../components/PeriodSummary';
import { TreasuryPanel } from '../components/TreasuryPanel';
import { DebtsPanel } from '../components/DebtsPanel';
import { HistoryButton } from '../components/HistoryButton';
import type { HistoryEntity } from '../db/history';
import {
  reopenDay,
  voidCashEntry,
  voidCommissionPayment,
  voidCreditPayment,
  voidEmptyReturn,
  voidExpense,
  voidPurchase,
  voidSale,
  voidSupplierPayment,
} from '../db/voids';

type Tab = 'resume' | 'journal' | 'depenses' | 'tresorerie' | 'dettes' | 'cloture' | 'exports';

interface JournalEntry {
  key: string;
  kind:
    | 'sale'
    | 'credit_payment'
    | 'purchase'
    | 'supplier_payment'
    | 'delivery_prepayment'
    | 'driver_settlement'
    | 'commission_payment'
    | 'expense'
    | 'empty_return'
    | 'cash_in'
    | 'cash_out';
  date: string;
  title: string;
  subtitle: string;
  amount: number;
  /** Impact réel sur la caisse (0 pour une vente ou un achat à crédit) */
  cashImpact?: number;
  refId: number;
  /** Nom de l'utilisateur qui a enregistré l'opération */
  actor?: string;
}

function kindMeta(
  labels: StoreLabels,
): Record<JournalEntry['kind'], { label: string; icon: typeof ShoppingCart; className: string }> {
  return {
    sale: { label: labels.sale, icon: ShoppingCart, className: 'text-brand-700' },
    credit_payment: {
      label: labels.creditPayment,
      icon: Banknote,
      className: 'text-violet-700',
    },
    purchase: { label: labels.purchase, icon: Truck, className: 'text-brand-700' },
    supplier_payment: {
      label: `Règlement ${labels.supplier.toLowerCase()}`,
      icon: Banknote,
      className: 'text-brand-700',
    },
    delivery_prepayment: {
      label: `Acompte ${labels.delivery.toLowerCase()}`,
      icon: Truck,
      className: 'text-sky-600',
    },
    driver_settlement: {
      label: 'Remise livreur',
      icon: Banknote,
      className: 'text-brand-600',
    },
    commission_payment: {
      label: labels.commission,
      icon: BadgePercent,
      className: 'text-clay-600',
    },
    expense: { label: labels.expense, icon: Receipt, className: 'text-red-600' },
    empty_return: { label: labels.emptyReturn, icon: PackageOpen, className: 'text-clay-600' },
    cash_in: { label: labels.cashIn, icon: ArrowDownLeft, className: 'text-brand-600' },
    cash_out: { label: labels.cashOut, icon: ArrowUpRight, className: 'text-slate-500' },
  };
}

function Kpi({
  label,
  value,
  hint,
  icon,
  tone = 'slate',
}: {
  label: string;
  value: string;
  hint?: string;
  icon: React.ReactNode;
  tone?: 'brand' | 'amber' | 'rose' | 'slate';
}) {
  const accents = {
    brand: 'border-t-brand-600',
    amber: 'border-t-clay-500',
    rose: 'border-t-red-500',
    slate: 'border-t-slate-300',
  };
  const tones = {
    brand: 'text-brand-600',
    amber: 'text-clay-600',
    rose: 'text-red-600',
    slate: 'text-slate-400',
  };
  return (
    <Card className={cx('flex flex-col justify-between border-t-2 p-4', accents[tone])}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-slate-500">
          {label}
        </p>
        <span className={cx('shrink-0', tones[tone])}>{icon}</span>
      </div>
      <div className="mt-3">
        <p className="figure text-[27px] leading-none text-slate-900">{value}</p>
        {hint ? (
          <p className="mt-2.5 text-[12px] leading-relaxed text-slate-500">{hint}</p>
        ) : null}
      </div>
    </Card>
  );
}

function SaleDetailModal({ saleId, onClose }: { saleId: number; onClose: () => void }) {
  const settings = useSettings();
  const data = useLiveQuery(async () => {
    const sale = await db.sales.get(saleId);
    if (!sale) return null;
    const items = await db.saleItems.where('saleId').equals(saleId).toArray();
    const products = (await db.products.bulkGet(items.map((item) => item.productId))).filter(
      Boolean,
    ) as Product[];
    const productMap = new Map(products.map((product) => [product.id!, product]));
    return { sale, items, productMap };
  }, [saleId]);

  return (
    <Modal
      open
      title={
        data?.sale.number
          ? `${settings.labels.sale} ${data.sale.number}`
          : `${settings.labels.sale} #${saleId}`
      }
      onClose={onClose}
      subtitle={data?.sale.customer}
    >
      {!data ? (
        <p className="py-6 text-center text-sm text-slate-400">Chargement…</p>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-[12px] text-slate-500">
            <Badge tone={data.sale.mode === 'exchange' ? 'brand' : 'amber'}>
              {data.sale.mode === 'exchange'
                ? settings.labels.exchange
                : settings.labels.withBottle}
            </Badge>
            {data.sale.paymentMode === 'credit' ? (
              <Badge tone="violet">À {settings.labels.credit.toLowerCase()}</Badge>
            ) : null}
            <span>{formatDate(data.sale.date)}</span>
            <span>·</span>
            <span>{data.sale.customer || settings.labels.walkInCustomer}</span>
            <span>·</span>
            <span>par {data.sale.createdBy ?? 'non renseigné'}</span>
          </div>

          <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
            {data.items.map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-2 px-3 py-2.5">
                <div>
                  <p className="text-[12.5px] font-semibold text-slate-800">
                    {productMap(data.productMap, item.productId)} × {item.qty}
                  </p>
                  <p className="text-[12px] text-slate-400">
                    {formatMoney(item.unitPrice)} / unité
                    {item.unitDeposit > 0
                      ? ` + ${formatMoney(item.unitDeposit)} ${settings.labels.deposit.toLowerCase()}`
                      : ''}
                  </p>
                </div>
                <p className="text-[12.5px] font-bold tabular-nums text-slate-800">
                  {formatMoney((item.unitPrice + item.unitDeposit) * item.qty)}
                </p>
              </li>
            ))}
          </ul>

          <div className="space-y-1 rounded-md bg-slate-50 px-3 py-2.5 text-[12px]">
            <div className="flex justify-between text-slate-600">
              <span>{settings.labels.products}</span>
              <span className="tabular-nums">{formatMoney(data.sale.gasTotal)}</span>
            </div>
            {data.sale.depositTotal > 0 ? (
              <div className="flex justify-between text-slate-600">
                <span>{settings.labels.deposit}</span>
                <span className="tabular-nums">{formatMoney(data.sale.depositTotal)}</span>
              </div>
            ) : null}
            {data.sale.deliveryFee && data.sale.deliveryFee > 0 ? (
              <div className="flex justify-between text-slate-600">
                <span>{settings.labels.deliveryFee}</span>
                <span className="tabular-nums">{formatMoney(data.sale.deliveryFee)}</span>
              </div>
            ) : null}
            <div className="flex justify-between border-t border-slate-200 pt-1 font-bold text-slate-900">
              <span>
                {data.sale.paymentMode === 'credit'
                  ? `Total à ${settings.labels.credit.toLowerCase()}`
                  : 'Total encaissé'}
              </span>
              <span className="tabular-nums">{formatMoney(data.sale.total)}</span>
            </div>
            <div className="flex justify-between text-[12px] text-slate-500">
              <span>{settings.labels.costPrice}</span>
              <span className="tabular-nums">{formatMoney(data.sale.costTotal)}</span>
            </div>
            <div className="flex justify-between text-[12px] font-semibold text-brand-700">
              <span>Marge</span>
              <span className="tabular-nums">
                {formatMoney(data.sale.gasTotal - data.sale.costTotal)}
              </span>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}

function productMap(map: Map<number, Product>, id: number) {
  const product = map.get(id);
  return product ? product.name : 'Produit supprimé';
}

function PurchaseDetailModal({ purchaseId, onClose }: { purchaseId: number; onClose: () => void }) {
  const settings = useSettings();
  const data = useLiveQuery(async () => {
    const purchase = await db.purchases.get(purchaseId);
    if (!purchase) return null;
    const items = await db.purchaseItems.where('purchaseId').equals(purchaseId).toArray();
    const products = (await db.products.bulkGet(items.map((item) => item.productId))).filter(
      Boolean,
    ) as Product[];
    const supplier = await db.suppliers.get(purchase.supplierId);
    return {
      purchase,
      items,
      supplierName: supplier?.name ?? '—',
      productMap: new Map(products.map((product) => [product.id!, product])),
    };
  }, [purchaseId]);

  return (
    <Modal
      open
      title={
        data?.purchase.number
          ? `${settings.labels.purchase} ${data.purchase.number}`
          : `${settings.labels.purchase} #${purchaseId}`
      }
      onClose={onClose}
      subtitle={data ? formatDate(data.purchase.date) : undefined}
    >
      {!data ? (
        <p className="py-6 text-center text-sm text-slate-400">Chargement…</p>
      ) : (
        <div className="space-y-3">
          <p className="text-[13px] font-semibold text-slate-800">{data.supplierName}</p>
          <p className="text-[12px] text-slate-400">
            Enregistrée par {data.purchase.createdBy ?? 'non renseigné'}
          </p>
          {data.purchase.paymentMode === 'credit' ? (
            <Badge tone="amber">À {settings.labels.credit.toLowerCase()} {settings.labels.supplier.toLowerCase()} — non réglé</Badge>
          ) : null}
          <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
            {data.items.map((item) => {
              const product = data.productMap.get(item.productId);
              return (
                <li key={item.id} className="flex items-center justify-between gap-2 px-3 py-2.5">
                  <div>
                    <p className="text-[12.5px] font-semibold text-slate-800">
                      {product?.name ?? 'Produit supprimé'} × {item.qty}
                    </p>
                    <p className="text-[12px] text-slate-400">
                      {formatMoney(item.unitCost)} / {settings.labels.bottle.toLowerCase()}
                      {item.emptiesReturned > 0
                        ? ` · ${item.emptiesReturned} ${settings.labels.emptyBottles.toLowerCase()} repris`
                        : ''}
                    </p>
                  </div>
                  <p className="text-[12.5px] font-bold tabular-nums text-slate-800">
                    {formatMoney(item.unitCost * item.qty)}
                  </p>
                </li>
              );
            })}
          </ul>
          <div className="flex items-center justify-between rounded-md bg-slate-50 px-3 py-2.5 text-[13px] font-semibold text-slate-900">
            <span>
              {data.purchase.paymentMode === 'credit' ? 'Total à crédit' : 'Total payé'}
            </span>
            <span className="tabular-nums">{formatMoney(data.purchase.total)}</span>
          </div>
          {data.purchase.notes ? (
            <p className="text-[12px] text-slate-500">{data.purchase.notes}</p>
          ) : null}
        </div>
      )}
    </Modal>
  );
}

function CashEntryModal({
  direction,
  onClose,
}: {
  direction: 'in' | 'out';
  onClose: () => void;
}) {
  const { show } = useToast();
  const { user } = useAuth();
  const settings = useSettings();
  const [amount, setAmount] = useState('');
  const [label, setLabel] = useState('');
  const [pay, setPay] = useState<PaymentMethodValue>(CASH_VALUE);
  const [dateStr, setDateStr] = useState(dayKey(new Date()));
  const [saving, setSaving] = useState(false);

  async function submit() {
    const value = Number.parseInt(amount, 10) || 0;
    if (value <= 0) {
      show('Indiquez un montant supérieur à zéro.', 'error');
      return;
    }
    setSaving(true);
    try {
      await saveCashEntry({
        direction,
        amount: value,
        label,
        method: pay.method,
        reference: pay.reference,
        date: dateStr ? new Date(`${dateStr}T12:00:00`).toISOString() : undefined,
        createdBy: user?.name,
        labels: settings.labels,
      });
      show(
        direction === 'in'
          ? `Enregistré : ${settings.labels.cashIn}.`
          : `Enregistré : ${settings.labels.cashOut}.`,
      );
      onClose();
    } catch (error) {
      show(error instanceof Error ? error.message : 'Opération impossible.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      title={direction === 'in' ? settings.labels.cashIn : settings.labels.cashOut}
      subtitle={
        direction === 'in'
          ? 'Apport du gérant, remboursement reçu…'
          : 'Retrait du gérant, avance, autre sortie…'
      }
      onClose={onClose}
      footer={
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={onClose}>
            Annuler
          </Button>
          <Button className="flex-1" onClick={submit} disabled={saving}>
            {saving ? 'Enregistrement…' : 'Enregistrer'}
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <Field label="Montant (FCFA)">
          <input
            type="number"
            min={0}
            inputMode="numeric"
            className={inputCls}
            placeholder="0"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            autoFocus
          />
        </Field>
        <PaymentMethodField value={pay} onChange={setPay} label="Compte concerné" />
        <Field label="Libellé">
          <input
            className={inputCls}
            placeholder={direction === 'in' ? 'Apport de caisse' : 'Retrait du gérant'}
            value={label}
            onChange={(event) => setLabel(event.target.value)}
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
    </Modal>
  );
}

function ClosureModal({ onClose }: { onClose: () => void }) {
  const { show } = useToast();
  const { user } = useAuth();
  const settings = useSettings();
  const [day, setDay] = useState(dayKey(new Date()));
  const [counted, setCounted] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const summary = useLiveQuery(
    async () => {
      const all = await db.cashMovements.toArray();
      const movements = all.filter(isCashMovement);
      const upTo = movements.filter((movement) => dayKey(movement.date) <= day);
      const onDay = movements.filter((movement) => dayKey(movement.date) === day);
      const sumType = (type: string) =>
        onDay
          .filter((movement) => movement.type === type)
          .reduce((sum, movement) => sum + Math.abs(movement.amount), 0);
      return {
        expected: upTo.reduce((sum, movement) => sum + movement.amount, 0),
        dayNet: onDay.reduce((sum, movement) => sum + movement.amount, 0),
        sales: sumType('sale'),
        expenses: sumType('expense'),
        payments: sumType('credit_payment'),
        purchases: sumType('purchase'),
        supplierPayments: sumType('supplier_payment'),
        depositRefunds: sumType('empty_return'),
        cashIn: sumType('cash_in'),
        cashOut: sumType('cash_out'),
        methods: await dayMethodTotals(all, day),
      };
    },
    [day],
    {
      expected: 0,
      dayNet: 0,
      sales: 0,
      expenses: 0,
      payments: 0,
      purchases: 0,
      supplierPayments: 0,
      depositRefunds: 0,
      cashIn: 0,
      cashOut: 0,
      methods: [] as MethodTotal[],
    },
  );

  const value = Math.max(0, Number.parseInt(counted, 10) || 0);
  const difference = value - summary.expected;

  async function submit() {
    if (!counted.trim()) {
      show('Saisissez le montant compté en caisse.', 'error');
      return;
    }
    setSaving(true);
    try {
      await closeDay({ day, countedCash: value, note, createdBy: user?.name });
      show('Journée clôturée. Les écritures de ce jour sont verrouillées.');
      onClose();
    } catch (error) {
      show(error instanceof Error ? error.message : 'Clôture impossible.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      title="Clôturer la journée"
      subtitle={`Comptez la ${settings.labels.cash.toLowerCase()}, comparez au théorique et verrouillez les écritures.`}
      onClose={onClose}
      footer={
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={onClose}>
            Annuler
          </Button>
          <Button className="flex-1" onClick={submit} disabled={saving}>
            <Lock className="size-4" /> {saving ? 'Clôture…' : 'Clôturer'}
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Journée">
            <input
              type="date"
              className={inputCls}
              value={day}
              max={dayKey(new Date())}
              onChange={(event) => setDay(event.target.value)}
            />
          </Field>
          <Field label={`${settings.labels.cash} comptée (FCFA)`} hint="Montant réellement présent.">
            <input
              type="number"
              min={0}
              inputMode="numeric"
              className={inputCls}
              value={counted}
              onChange={(event) => setCounted(event.target.value)}
              placeholder="0"
              autoFocus
            />
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-md border border-slate-200 bg-slate-50/70 px-3 py-2.5">
            <p className="text-[12px] font-medium text-slate-500">Théorique en {settings.labels.cash.toLowerCase()}</p>
            <p className="mt-1 text-[17px] font-semibold tabular-nums text-slate-900">
              {formatMoney(summary.expected)}
            </p>
            <p className="mt-0.5 text-[12px] text-slate-400">
              Mouvement du jour : {summary.dayNet >= 0 ? '+' : ''}
              {formatMoney(summary.dayNet)}
            </p>
          </div>
          <div
            className={
              Math.abs(difference) < 1
                ? 'rounded-md border border-brand-200 bg-brand-50/60 px-3 py-2.5'
                : 'rounded-md border border-red-200 bg-red-50/60 px-3 py-2.5'
            }
          >
            <p className="text-[12px] font-medium text-slate-500">Écart</p>
            <p
              className={
                Math.abs(difference) < 1
                  ? 'mt-1 text-[17px] font-semibold tabular-nums text-brand-700'
                  : 'mt-1 text-[17px] font-semibold tabular-nums text-red-600'
              }
            >
              {difference > 0 ? '+' : ''}
              {formatMoney(difference)}
            </p>
            <button
              type="button"
              onClick={() => setCounted(String(Math.max(0, Math.round(summary.expected))))}
              className="mt-0.5 text-[12px] font-semibold text-brand-700 underline-offset-2 hover:underline"
            >
              Reprendre le théorique
            </button>
          </div>
        </div>

        <div className="rounded-md border border-slate-200 bg-slate-50/50 px-3 py-2.5">
          <p className="mb-1.5 text-[12px] font-semibold uppercase tracking-[0.06em] text-slate-500">
            Détail de la journée
          </p>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[12px]">
            {[
              [`${settings.labels.sales} encaissées`, summary.sales],
              [settings.labels.creditPayments, summary.payments],
              [settings.labels.expenses, -summary.expenses],
              [settings.labels.purchases, -summary.purchases],
              ['Règlements fournisseurs', -summary.supplierPayments],
              [`Remboursements ${settings.labels.deposit.toLowerCase()}`, -summary.depositRefunds],
              [settings.labels.cashIn, summary.cashIn],
              [settings.labels.cashOut, -summary.cashOut],
            ].map(([label, amount]) => (
              <div key={label as string} className="flex justify-between gap-2">
                <span className="truncate text-slate-500">{label}</span>
                <span className="shrink-0 font-medium tabular-nums text-slate-700">
                  {(amount as number) > 0 ? '+' : ''}
                  {formatMoney(amount as number)}
                </span>
              </div>
            ))}
          </div>
        </div>

        {summary.methods.length > 0 ? (
          <div className="rounded-md border border-clay-200 bg-clay-50/50 px-3 py-2.5">
            <p className="mb-1.5 text-[12px] font-semibold uppercase tracking-[0.06em] text-clay-700">
              Encaissements hors {settings.labels.cash.toLowerCase()}
            </p>
            <p className="mb-1.5 text-[12px] text-slate-500">
              Ils ne sont pas dans la caisse à compter : vérifiez-les sur le téléphone de chaque service.
            </p>
            <div className="space-y-1 text-[12px]">
              {summary.methods.map((row) => (
                <div key={row.code} className="flex justify-between gap-2">
                  <span className="text-slate-600">{row.label}</span>
                  <span className="font-medium tabular-nums text-slate-800">
                    {row.amount > 0 ? '+' : ''}
                    {formatMoney(row.amount)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        <Field label="Note (facultatif)">
          <textarea
            className={textareaCls}
            placeholder={`Observations sur la ${settings.labels.cash.toLowerCase()}, écart constaté…`}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={200}
          />
        </Field>
        <p className="text-[12px] leading-snug text-slate-400">
          Après clôture, aucune vente, dépense, règlement ou mouvement de caisse ne pourra plus être
          saisi à cette date. La journée pourra être rouverte depuis la liste ci-dessous.
        </p>
      </div>
    </Modal>
  );
}

/** Entité d'historique correspondant à une ligne du journal. */
function historyEntityOf(kind: string): HistoryEntity {
  switch (kind) {
    case 'sale':
      return 'sale';
    case 'purchase':
      return 'purchase';
    case 'supplier_payment':
      return 'supplierPayment';
    case 'expense':
      return 'expense';
    case 'commission_payment':
      return 'commissionPayment';
    case 'empty_return':
      return 'emptyReturn';
    case 'credit_payment':
      return 'creditPayment';
    default:
      return 'cashEntry';
  }
}

function ClosurePanel() {
  const { show } = useToast();
  const { can } = useAuth();
  const { askVoid, dialog: voidDialog } = useVoidDialog();
  const settings = useSettings();
  const [open, setOpen] = useState(false);
  const closures = useLiveQuery(async () => loadDayClosures(), [], [] as DayClosure[]);
  const cashBalance = useLiveQuery(
    async () =>
      (await db.cashMovements.toArray())
        .filter(isCashMovement)
        .reduce((sum, movement) => sum + movement.amount, 0),
    [],
    0,
  );
  const today = dayKey(new Date());
  const todayClosure = closures.find((closure) => closure.day === today);

  return (
    <div>
      {voidDialog}
      <Card>
        <CardHeader
          title={`Clôture de ${settings.labels.cash.toLowerCase()}`}
          subtitle={`Verrouillez la journée une fois la ${settings.labels.cash.toLowerCase()} comptée.`}
          action={<CalendarCheck className="size-4 text-slate-300" />}
        />
        <div className="grid gap-3 p-4 pt-3 sm:grid-cols-3 sm:p-5 sm:pt-3">
          <div className="rounded-md border border-slate-200 bg-slate-50/60 px-3.5 py-3">
            <p className="text-[12px] font-medium text-slate-500">{settings.labels.cash} théorique</p>
            <p className="mt-1 text-[20px] font-semibold leading-none tabular-nums text-slate-900">
              {formatMoney(cashBalance)}
            </p>
          </div>
          <div className="rounded-md border border-slate-200 bg-slate-50/60 px-3.5 py-3">
            <p className="text-[12px] font-medium text-slate-500">Journée en cours</p>
            <p className="mt-1 text-[13px] font-semibold text-slate-800">
              {formatDate(new Date())}
            </p>
            <p className="mt-0.5 text-[12px] text-slate-400">
              {todayClosure
                ? `Clôturée par ${todayClosure.closedBy ?? 'non renseigné'}`
                : 'Ouverte : saisies autorisées'}
            </p>
          </div>
          <div className="flex items-center">
            <Button
              className="w-full"
              onClick={() => setOpen(true)}
              disabled={!can('cash.manage') || Boolean(todayClosure)}
            >
              <Lock className="size-4" />{' '}
              {todayClosure ? 'Journée clôturée' : 'Clôturer la journée'}
            </Button>
          </div>
        </div>
      </Card>

      <Card className="mt-4">
        <CardHeader
          title="Journées clôturées"
          subtitle={`${closures.length} clôture(s) enregistrée(s)`}
        />
        <div className="px-4 pb-3 sm:px-5">
          {closures.length === 0 ? (
            <EmptyState
              icon={<Lock className="size-5" />}
              title="Aucune clôture"
              description={`Clôturez la ${settings.labels.cash.toLowerCase()} le soir pour figer les chiffres de la journée.`}
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {closures.map((closure) => {
                const gap = Math.abs(closure.difference) < 1;
                return (
                  <li key={closure.id} className="py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-[12.5px] font-semibold text-slate-800">
                          {formatDate(new Date(`${closure.day}T12:00:00`))}
                        </p>
                        <p className="text-[12px] text-slate-400">
                          Clôturée par {closure.closedBy ?? 'non renseigné'} ·{' '}
                          {formatDate(closure.closedAt)}
                          {closure.note ? ` · ${closure.note}` : ''}
                        </p>
                      </div>
                      <div className="text-right text-[12px] text-slate-500">
                        <p>
                          Théorique {formatMoney(closure.expectedCash)} · Compté{' '}
                          {formatMoney(closure.countedCash)}
                        </p>
                        <p
                          className={
                            gap
                              ? 'font-semibold text-brand-700'
                              : 'font-semibold text-red-600'
                          }
                        >
                          Écart {closure.difference > 0 ? '+' : ''}
                          {formatMoney(closure.difference)}
                        </p>
                      </div>
                      <HistoryButton
                        entity="dayClosure"
                        id={closure.id!}
                        title={`Clôture du ${closure.day}`}
                      />
                      {can('records.delete') ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            askVoid({
                              title: `Rouvrir la journée du ${formatDate(new Date(`${closure.day}T12:00:00`))}`,
                              description:
                                'Les saisies redeviendront possibles à cette date. La réouverture est inscrite au journal d’audit.',
                              confirmLabel: 'Rouvrir la journée',
                              successMessage: 'Journée rouverte.',
                              run: (o) => reopenDay(closure.id!, o),
                            })
                          }
                        >
                          <Unlock className="size-3.5" /> Rouvrir
                        </Button>
                      ) : null}
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[12px] text-slate-400">
                      <span>{settings.labels.sales} : {formatMoney(closure.salesTotal)}</span>
                      <span>{settings.labels.creditPayments} : {formatMoney(closure.paymentsTotal)}</span>
                      <span>{settings.labels.expenses} : {formatMoney(closure.expensesTotal)}</span>
                      <span>{settings.labels.purchases} : {formatMoney(closure.purchasesCashTotal)}</span>
                      <span>{settings.labels.cashIn} : {formatMoney(closure.cashInTotal)}</span>
                      <span>{settings.labels.cashOut} : {formatMoney(closure.cashOutTotal)}</span>
                      {(closure.methodTotals ?? []).map((row) => (
                        <span key={row.code} className="font-semibold text-clay-700">
                          {row.label} : {formatMoney(row.amount)}
                        </span>
                      ))}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </Card>

      {open ? <ClosureModal onClose={() => setOpen(false)} /> : null}
    </div>
  );
}

function ExportsPanel({ period }: { period: PeriodKey }) {
  const { show } = useToast();
  const settings = useSettings();
  const [busy, setBusy] = useState<string | null>(null);

  const exports = [
    {
      key: 'sales',
      title: settings.labels.sales,
      description: `Tickets, ${settings.labels.customers.toLowerCase()}, modes de paiement, coûts et marges de la période.`,
      run: () => exportSalesCsv(period),
    },
    {
      key: 'stock',
      title: 'Stock',
      description: `${settings.labels.bottles}, seuils, quantités à recommander et valeur du stock.`,
      run: () => exportStockCsv(),
    },
    {
      key: 'receivables',
      title: `Encours ${settings.labels.customers.toLowerCase()}`,
      description: 'Dettes, plafonds et balance âgée (0-30 / 31-60 / 61-90 / +90 j).',
      run: () => exportReceivablesCsv(),
    },
    {
      key: 'expenses',
      title: settings.labels.expenses,
      description: 'Charges de la période par catégorie, avec leur auteur.',
      run: () => exportExpensesCsv(period),
    },
    {
      key: 'margins',
      title: `Marges par ${settings.labels.product.toLowerCase()}`,
      description: `Chiffre d’affaires, coût, marge et taux de marge par ${settings.labels.product.toLowerCase()}.`,
      run: () => exportMarginsCsv(period),
    },
  ];

  async function run(key: string, action: () => Promise<void>) {
    setBusy(key);
    try {
      await action();
      show('Export CSV généré. Il s’ouvre dans Excel.');
    } catch (error) {
      show(error instanceof Error ? error.message : 'Export impossible.', 'error');
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card>
      <CardHeader
        title="Exports"
        subtitle="Fichiers CSV compatibles Excel, prêts pour le comptable."
        action={<FileSpreadsheet className="size-4 text-slate-300" />}
      />
      <div className="grid gap-2.5 p-4 pt-3 sm:grid-cols-2 sm:p-5 sm:pt-3">
        {exports.map((item) => (
          <div
            key={item.key}
            className="flex items-start gap-3 rounded-md border border-slate-200 px-3.5 py-3"
          >
            <span className="grid size-8 shrink-0 place-items-center rounded-md bg-brand-50 text-brand-700">
              <Download className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[12.5px] font-semibold text-slate-800">{item.title}</p>
              <p className="mt-0.5 text-[12px] leading-snug text-slate-500">{item.description}</p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => run(item.key, item.run)}
              disabled={busy !== null}
            >
              {busy === item.key ? '…' : 'Exporter'}
            </Button>
          </div>
        ))}
      </div>
      <p className="px-4 pb-4 text-[12px] leading-snug text-slate-400 sm:px-5">
        Les fichiers sont générés localement, sans connexion. Le séparateur « ; » et l’encodage
        UTF-8 sont compatibles avec Excel en français.
      </p>
    </Card>
  );
}

export function AccountingPage() {
  const { askVoid, canVoid, dialog: voidDialog } = useVoidDialog();
  const [auditOpen, setAuditOpen] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const tab: Tab =
    rawTab === 'journal' ||
    rawTab === 'depenses' ||
    rawTab === 'tresorerie' ||
    rawTab === 'dettes' ||
    rawTab === 'cloture' ||
    rawTab === 'exports'
      ? rawTab
      : 'resume';
  const [period, setPeriod] = useState<PeriodKey>('month');
  const report = useReport(period);
  const settings = useSettings();
  const { show } = useToast();
  const { user, can } = useAuth();
  const [detail, setDetail] = useState<{ type: 'sale' | 'purchase'; id: number } | null>(null);
  const [cashModal, setCashModal] = useState<'in' | 'out' | null>(null);
  const [expandedEntry, setExpandedEntry] = useState<string | null>(null);
  const [kindFilter, setKindFilter] = useState<'all' | JournalEntry['kind']>(
    searchParams.get('kind') === 'sale' ? 'sale' : 'all',
  );
  const kindMetaMap = useMemo(() => kindMeta(settings.labels), [settings.labels]);

  function changeTab(next: Tab) {
    const params = new URLSearchParams(searchParams);
    params.set('tab', next);
    setSearchParams(params, { replace: true });
  }

  const data = useLiveQuery(
    async () => {
      const labels = settings.labels;
      let [
        sales,
        purchases,
        expenses,
        emptyReturns,
        cashMovements,
        supplierPayments,
        suppliers,
        products,
        deliveries,
        commissionPayments,
      ] = await Promise.all([
        db.sales.toArray(),
        db.purchases.toArray(),
        db.expenses.toArray(),
        db.emptyReturns.toArray(),
        db.cashMovements.toArray(),
        db.supplierPayments.toArray(),
        db.suppliers.toArray(),
        db.products.toArray(),
        db.deliveries.toArray(),
        db.commissionPayments.toArray(),
      ]);
      // Les opérations annulées quittent le journal (elles restent dans le journal d'audit).
      sales = sales.filter((row) => !row.voidedAt);
      purchases = purchases.filter((row) => !row.voidedAt);
      expenses = expenses.filter((row) => !row.voidedAt);
      emptyReturns = emptyReturns.filter((row) => !row.voidedAt);
      supplierPayments = supplierPayments.filter((row) => !row.voidedAt);
      commissionPayments = commissionPayments.filter((row) => !row.voidedAt);
      cashMovements = cashMovements.filter((row) => !row.voidedAt && row.type !== 'void');
      const supplierMap = new Map(suppliers.map((supplier) => [supplier.id!, supplier.name]));
      const productMap = new Map(products.map((product) => [product.id!, product]));
      const prepaidSaleIds = new Set(
        deliveries
          .filter(
            (delivery) =>
              delivery.paymentMode === 'cash' &&
              delivery.paymentTiming === 'order' &&
              delivery.saleId,
          )
          .map((delivery) => delivery.saleId!),
      );
      const emptyCash = new Map<number, number>();
      for (const movement of cashMovements) {
        if (movement.type !== 'empty_return' || !movement.ref?.startsWith('empty:')) continue;
        const returnId = Number.parseInt(movement.ref.slice('empty:'.length), 10);
        emptyCash.set(returnId, (emptyCash.get(returnId) ?? 0) + movement.amount);
      }

      const entries: JournalEntry[] = [];
      for (const sale of sales) {
        entries.push({
          key: `sale-${sale.id}`,
          kind: 'sale',
          date: sale.date,
          title: sale.customer ? `${labels.sale} — ${sale.customer}` : labels.sale,
          subtitle: `${sale.mode === 'exchange' ? labels.exchange : labels.withBottle} · ${
            sale.number ?? `#${sale.id}`
          }${sale.paymentMode === 'credit' ? ` · ${labels.credit.toLowerCase()}` : ''}`,
          amount: sale.total,
          cashImpact:
            sale.paymentMode === 'credit' || prepaidSaleIds.has(sale.id!) ? 0 : sale.total,
          refId: sale.id!,
          actor: sale.createdBy,
        });
      }
      for (const purchase of purchases) {
        entries.push({
          key: `purchase-${purchase.id}`,
          kind: 'purchase',
          date: purchase.date,
          title: labels.purchase,
          subtitle: `${supplierMap.get(purchase.supplierId) ?? 'Fournisseur'} · ${
            purchase.number ?? `#${purchase.id}`
          }${purchase.paymentMode === 'credit' ? ` · ${labels.credit.toLowerCase()}` : ''}`,
          amount: -purchase.total,
          cashImpact: purchase.paymentMode === 'credit' ? 0 : -purchase.total,
          refId: purchase.id!,
          actor: purchase.createdBy,
        });
      }
      for (const payment of supplierPayments) {
        entries.push({
          key: `supplierpay-${payment.id}`,
          kind: 'supplier_payment',
          date: payment.date,
          title: `Règlement — ${supplierMap.get(payment.supplierId) ?? 'Fournisseur'}`,
          subtitle: payment.note || 'Règlement fournisseur',
          amount: -payment.amount,
          cashImpact: -payment.amount,
          refId: payment.id!,
          actor: payment.createdBy,
        });
      }
      for (const expense of expenses) {
        entries.push({
          key: `expense-${expense.id}`,
          kind: 'expense',
          date: expense.date,
          title: expense.category,
          subtitle: expense.note || labels.expense,
          amount: -expense.amount,
          cashImpact: -expense.amount,
          refId: expense.id!,
          actor: expense.createdBy,
        });
      }
      for (const payment of commissionPayments) {
        entries.push({
          key: `commission-${payment.id}`,
          kind: 'commission_payment',
          date: payment.date,
          title: `${labels.commission} — ${payment.userName}`,
          subtitle: `Mois ${payment.period}${payment.note ? ` · ${payment.note}` : ''}`,
          amount: -payment.amount,
          cashImpact: -payment.amount,
          refId: payment.id!,
          actor: payment.createdBy,
        });
      }
      for (const row of emptyReturns) {
        entries.push({
          key: `empty-${row.id}`,
          kind: 'empty_return',
          date: row.date,
          title: labels.emptyReturn,
          subtitle: `${productMap.get(row.productId)?.name ?? 'Produit'} × ${row.qty}${
            row.customer ? ` · ${row.customer}` : ''
          }`,
          amount: -row.depositRefund,
          cashImpact: emptyCash.get(row.id!) ?? 0,
          refId: row.id!,
          actor: row.createdBy,
        });
      }
      for (const movement of cashMovements) {
        if (movement.type === 'credit_payment') {
          entries.push({
            key: `credit-${movement.id}`,
            kind: 'credit_payment',
            date: movement.date,
            title: movement.label,
            subtitle: labels.creditPayment,
            amount: movement.amount,
            // Le règlement s'annule par son écriture de crédit (ref « credit:<id> »).
            refId: Number.parseInt(movement.ref?.replace('credit:', '') ?? '', 10) || movement.id!,
            actor: movement.createdBy,
          });
          continue;
        }
        if (movement.type === 'delivery_prepayment') {
          entries.push({
            key: `deliveryprepay-${movement.id}`,
            kind: 'delivery_prepayment',
            date: movement.date,
            title: movement.label,
            subtitle:
              movement.amount >= 0 ? 'Encaissé à la commande' : 'Acompte remboursé',
            amount: movement.amount,
            cashImpact: movement.amount,
            refId: movement.id!,
            actor: movement.createdBy,
          });
          continue;
        }
        if (movement.type !== 'cash_in' && movement.type !== 'cash_out') continue;
        if (movement.ref?.startsWith('delivery-settlement:')) {
          entries.push({
            key: `settlement-${movement.id}`,
            kind: 'driver_settlement',
            date: movement.date,
            title: movement.label,
            subtitle: `Remise de ${settings.labels.cash.toLowerCase()} livreur`,
            amount: movement.amount,
            cashImpact: movement.amount,
            refId: movement.id!,
            actor: movement.createdBy,
          });
          continue;
        }
        entries.push({
          key: `cash-${movement.id}`,
          kind: movement.type,
          date: movement.date,
          title: movement.label,
          subtitle: settings.labels.cash,
          amount: movement.amount,
          refId: movement.id!,
          actor: movement.createdBy,
        });
      }
      entries.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
      return { entries, expenses, productMap, supplierMap };
    },
    [settings.labels],
    { entries: [], expenses: [], productMap: new Map(), supplierMap: new Map() },
  );

  const range = getPeriodRange(period);
  const filteredEntries = useMemo(
    () =>
      data.entries.filter(
        (entry) => isInRange(entry.date, range) && (kindFilter === 'all' || entry.kind === kindFilter),
      ),
    [data.entries, range, kindFilter],
  );
  const filteredExpenses = useMemo(
    () => data.expenses.filter((expense) => isInRange(expense.date, range)),
    [data.expenses, range],
  );

  const groupedEntries = useMemo(() => {
    const groups = new Map<string, JournalEntry[]>();
    for (const entry of filteredEntries) {
      const key = dayKey(entry.date);
      const list = groups.get(key) ?? [];
      list.push(entry);
      groups.set(key, list);
    }
    return [...groups.entries()];
  }, [filteredEntries]);

  const daily = report?.daily ?? [];
  const journalPoint = useMemo<SummaryLine[]>(() => {
    const lines = new Map<string, SummaryLine>();
    for (const entry of filteredEntries) {
      const label = kindMetaMap[entry.kind].label;
      const line = lines.get(label) ?? { label, count: 0, amount: 0 };
      line.count += 1;
      line.amount += entry.amount;
      lines.set(label, line);
    }
    return [...lines.values()].sort((a, b) => b.count - a.count);
  }, [filteredEntries, kindMetaMap]);
  const maxDaily = Math.max(...daily.map((day) => day.revenue), 1);
  const totalExpenses = filteredExpenses.reduce((sum, expense) => sum + expense.amount, 0);
  const periodCommissions = filteredEntries
    .filter((entry) => entry.kind === 'commission_payment')
    .reduce((sum, entry) => sum + Math.abs(entry.amount), 0);
  const expenseBreakdown = useMemo(() => {
    const rows = [...(report?.expenseRows ?? [])];
    if (periodCommissions > 0) {
      rows.push({ category: `${settings.labels.commissions} versées`, amount: periodCommissions });
      rows.sort((a, b) => b.amount - a.amount);
    }
    return rows;
  }, [report?.expenseRows, periodCommissions, settings.labels.commissions]);

  function removeEntry(entry: JournalEntry) {
    const labels = settings.labels;
    const blocked = (message: string) => show(message, 'error');
    const ask = (
      title: string,
      successMessage: string,
      run: Parameters<typeof askVoid>[0]['run'],
    ) => askVoid({ title, confirmLabel: 'Annuler l’opération', successMessage, run });
    switch (entry.kind) {
      case 'sale':
        return ask(`Annuler : ${labels.sale}`, `${labels.sale} annulée.`, (o) =>
          voidSale(entry.refId, { ...o, labels }),
        );
      case 'credit_payment':
        return ask(`Annuler : ${labels.creditPayment}`, `${labels.creditPayment} annulé.`, (o) =>
          voidCreditPayment(entry.refId, { ...o, labels }),
        );
      case 'purchase':
        return ask(`Annuler : ${labels.purchase}`, `${labels.purchase} annulé.`, (o) =>
          voidPurchase(entry.refId, { ...o, labels }),
        );
      case 'supplier_payment':
        return ask('Annuler ce règlement fournisseur', 'Règlement annulé.', (o) =>
          voidSupplierPayment(entry.refId, o),
        );
      case 'delivery_prepayment':
        return blocked(
          'Cet acompte est lié à une livraison : annulez la livraison depuis la tournée pour rembourser et retirer l’opération.',
        );
      case 'driver_settlement':
        return blocked(
          'Cette remise est la trace de la caisse livreur : elle ne s’annule pas. Les livraisons restent soldées.',
        );
      case 'expense':
        return ask(`Annuler : ${labels.expense}`, `${labels.expense} annulée.`, (o) =>
          voidExpense(entry.refId, { ...o, labels }),
        );
      case 'commission_payment':
        return ask(`Annuler : ${labels.commission}`, 'Versement annulé.', (o) =>
          voidCommissionPayment(entry.refId, { ...o, labels }),
        );
      case 'empty_return':
        return ask(`Annuler : ${labels.emptyReturn}`, `${labels.emptyReturn} annulée.`, (o) =>
          voidEmptyReturn(entry.refId, { ...o, labels }),
        );
      case 'cash_in':
      case 'cash_out':
        return ask('Annuler ce mouvement de caisse', 'Mouvement annulé.', (o) =>
          voidCashEntry(entry.refId, o),
        );
    }
  }

  return (
    <div>
      {voidDialog}
      {auditOpen ? <AuditLogModal onClose={() => setAuditOpen(false)} initialPeriod={period} /> : null}
      <PageHeader
        title="Comptabilité"
        subtitle={`${report?.rangeLabel ?? 'Période'} · ${report?.salesCount ?? 0} ${plural(report?.salesCount ?? 0, settings.labels.sale, settings.labels.sales)}`}
        actions={
          <div className="flex gap-2">
            {can('audit.view') ? (
              <Button variant="outline" size="sm" onClick={() => setAuditOpen(true)}>
                Journal d’audit
              </Button>
            ) : null}
            <Button variant="outline" size="sm" onClick={() => setCashModal('in')}>
              <Wallet className="size-4" /> {settings.labels.cash}
            </Button>
          </div>
        }
      />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Segmented
          value={tab}
          onChange={(value) => changeTab(value as Tab)}
          options={[
            { value: 'resume', label: 'Résumé' },
            { value: 'journal', label: 'Journal' },
            { value: 'depenses', label: settings.labels.expenses },
            { value: 'tresorerie', label: 'Trésorerie' },
            { value: 'dettes', label: 'Dettes & créances' },
            { value: 'cloture', label: 'Clôture' },
            { value: 'exports', label: 'Exports' },
          ]}
        />
        <PeriodPicker value={period} onChange={setPeriod} />
      </div>

      {tab === 'resume' ? (
        <div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            <Kpi
              label="Chiffre d’affaires"
              value={formatMoney(report?.revenue ?? 0)}
              hint={`${report?.salesCount ?? 0} ${plural(report?.salesCount ?? 0, settings.labels.sale, settings.labels.sales)} · ${formatMoney(
                report?.creditSales ?? 0,
              )} en ${settings.labels.credit.toLowerCase()}`}
              icon={<Banknote className="size-4" />}
              tone="brand"
            />
            <Kpi
              label={settings.simpleMode ? settings.labels.salesGain : 'Marge brute'}
              value={formatMoney(report?.margin ?? 0)}
              hint={`Coût marchandises : ${formatMoney(report?.cost ?? 0)}`}
              icon={<TrendingUp className="size-4" />}
              tone="brand"
            />
            <Kpi
              label={settings.simpleMode ? settings.labels.moneyOut : settings.labels.expenses}
              value={formatMoney(report?.expenses ?? 0)}
              hint={`${report?.expenseRows.length ?? 0} poste(s)`}
              icon={<Receipt className="size-4" />}
              tone="rose"
            />
            <Kpi
              label={`${settings.labels.commissions} versées`}
              value={formatMoney(periodCommissions)}
              hint={
                periodCommissions > 0
                  ? 'Rémunération variable de l’équipe'
                  : 'Aucun versement sur la période'
              }
              icon={<BadgePercent className="size-4" />}
              tone="amber"
            />
            <Kpi
              label={settings.simpleMode ? settings.labels.realGain : 'Résultat net'}
              value={formatMoney((report?.net ?? 0) - periodCommissions)}
              hint={`Marge brute${(report?.deliveryFees ?? 0) > 0 ? ` + frais de livraison (${formatMoney(report!.deliveryFees)})` : ''} − ${settings.labels.expenses.toLowerCase()} − ${settings.labels.commissions.toLowerCase()}`}
              icon={<TrendingUp className="size-4" />}
              tone={(report?.net ?? 0) - periodCommissions >= 0 ? 'brand' : 'rose'}
            />
            <Kpi
              label={settings.simpleMode ? settings.labels.moneyAvailable : 'Trésorerie'}
              value={formatMoney(report?.cashBalance ?? 0)}
              hint={
                (report?.methods.length ?? 0) > 1
                  ? (report?.methods ?? [])
                      .map((row) => `${row.label} ${formatMoney(row.balance)}`)
                      .join(' · ')
                  : (report?.cashBalance ?? 0) < 0
                    ? 'Négatif : fonds de départ non enregistré (voir l’onglet Trésorerie)'
                    : `${settings.labels.cash} actuellement en caisse`
              }
              icon={<Wallet className="size-4" />}
              tone={(report?.cashBalance ?? 0) < 0 ? 'rose' : 'amber'}
            />
            <Kpi
              label={settings.simpleMode ? settings.labels.owedToMe : `Créances (${settings.labels.credit.toLowerCase()})`}
              value={formatMoney(report?.receivables ?? 0)}
              hint={`${report?.debtorCount ?? 0} ${settings.labels.customers.toLowerCase()} débiteur(s)`}
              icon={<CreditCard className="size-4" />}
              tone="amber"
            />
            <Kpi
              label={settings.labels.creditPayment}
              value={formatMoney(report?.creditPayments ?? 0)}
              hint="Reçus sur la période"
              icon={<Banknote className="size-4" />}
              tone="brand"
            />
            <Kpi
              label={`${settings.labels.deposit} en circulation`}
              value={formatMoney(report?.depositLiability ?? 0)}
              hint={`${report?.bottlesInCirculation ?? 0} ${settings.labels.bottles.toLowerCase()} chez les clients`}
              icon={<PackageOpen className="size-4" />}
              tone="amber"
            />
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader
                title={`Performance par ${settings.labels.product.toLowerCase()}`}
                subtitle={report?.rangeLabel}
                action={
                  <Badge tone="brand">
                    Marge {percent(report?.margin ?? 0, report?.revenue ?? 0)}
                  </Badge>
                }
              />
              <div className="overflow-x-auto">
                <table className="w-full min-w-[480px] border-t border-slate-100 text-left">
                  <thead>
                    <tr className="text-[12px] font-semibold text-slate-500">
                      <th className="px-4 py-2">{settings.labels.product}</th>
                      <th className="px-3 py-2 text-center">Qté</th>
                      <th className="px-3 py-2 text-right">CA</th>
                      <th className="px-3 py-2 text-right">Coût</th>
                      <th className="px-4 py-2 text-right">Marge</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(report?.productRows ?? []).map((row) => (
                      <tr key={row.productId}>
                        <td className="px-4 py-2.5">
                          <p className="text-[12px] font-semibold text-slate-800">{row.name}</p>
                          <p className="text-[12px] text-slate-400">{row.brandName}</p>
                        </td>
                        <td className="px-3 py-2.5 text-center text-[12px] font-bold tabular-nums text-slate-700">
                          {row.qty}
                        </td>
                        <td className="px-3 py-2.5 text-right text-[12px] tabular-nums text-slate-600">
                          {formatMoney(row.revenue)}
                        </td>
                        <td className="px-3 py-2.5 text-right text-[12px] tabular-nums text-slate-500">
                          {formatMoney(row.cost)}
                        </td>
                        <td
                          className={cx(
                            'px-4 py-2.5 text-right text-[12px] font-bold tabular-nums',
                            row.margin >= 0 ? 'text-brand-700' : 'text-red-600',
                          )}
                        >
                          {formatMoney(row.margin)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  {(report?.productRows.length ?? 0) === 0 ? (
                    <tbody>
                      <tr>
                        <td colSpan={5} className="px-4 py-8 text-center text-[12px] text-slate-400">
                          Aucun enregistrement sur cette période.
                        </td>
                      </tr>
                    </tbody>
                  ) : null}
                </table>
              </div>
            </Card>

            <div className="space-y-4">
              <Card>
                <CardHeader title={`Flux de ${settings.labels.cash.toLowerCase()}`} subtitle="Sur la période" />
                <div className="space-y-2 px-4 pb-4 pt-2 text-[12px] sm:px-5">
                  {[
                    {
                      label: `${settings.labels.sales} encaissées (${settings.labels.cash.toLowerCase()})`,
                      value: report?.cashSales ?? 0,
                      tone: 'text-brand-700',
                    },
                    {
                      label: settings.labels.creditPayment,
                      value: report?.creditPayments ?? 0,
                      tone: 'text-violet-700',
                    },
                    { label: settings.labels.purchases, value: -(report?.purchasesCash ?? 0), tone: 'text-slate-700' },
                    {
                      label: `Règlements ${settings.labels.suppliers.toLowerCase()}`,
                      value: -(report?.supplierPayments ?? 0),
                      tone: 'text-slate-700',
                    },
                    { label: settings.labels.expenses, value: -(report?.expenses ?? 0), tone: 'text-red-600' },
                    {
                      label: `${settings.labels.commissions} versées`,
                      value: -periodCommissions,
                      tone: 'text-clay-700',
                    },
                    {
                      label: `Remboursements — ${settings.labels.deposit.toLowerCase()}`,
                      value: -(report?.depositRefunds ?? 0),
                      tone: 'text-clay-700',
                    },
                    {
                      label: `Apports / retraits de ${settings.labels.cash.toLowerCase()}`,
                      value:
                        (report?.cashFlow ?? 0) -
                        ((report?.cashSales ?? 0) +
                          (report?.creditPayments ?? 0) -
                          (report?.purchasesCash ?? 0) -
                          (report?.supplierPayments ?? 0) -
                          (report?.expenses ?? 0) -
                          periodCommissions -
                          (report?.depositRefunds ?? 0)),
                      tone: 'text-slate-700',
                    },
                  ].map((line) => (
                    <div key={line.label} className="flex justify-between">
                      <span className="text-slate-500">{line.label}</span>
                      <span className={cx('font-semibold tabular-nums', line.tone)}>
                        {line.value > 0 ? '+' : ''}
                        {formatMoney(Math.abs(line.value) < 0.5 ? 0 : line.value)}
                      </span>
                    </div>
                  ))}
                  <div className="flex items-center justify-between border-t border-slate-200 pt-2">
                    <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-slate-500">
                      Flux net
                    </span>
                    <span
                      className={cx(
                        'text-[18px] font-medium leading-none tabular-nums',
                        (report?.cashFlow ?? 0) >= 0 ? 'text-brand-800' : 'text-red-600',
                      )}
                    >
                      {(report?.cashFlow ?? 0) > 0 ? '+' : ''}
                      {formatMoney(report?.cashFlow ?? 0)}
                    </span>
                  </div>
                </div>
              </Card>

              <Card>
                <CardHeader title={`${settings.labels.expenses} par poste`} subtitle={report?.rangeLabel} />
                <div className="space-y-2.5 px-4 pb-4 pt-2 sm:px-5">
                  {(report?.expenseRows ?? []).length === 0 && periodCommissions === 0 ? (
                    <p className="py-3 text-center text-[12px] text-slate-400">
                      Aucun enregistrement sur la période.
                    </p>
                  ) : (
                    expenseBreakdown.map((row) => (
                      <div key={row.category}>
                        <div className="flex justify-between text-[12px]">
                          <span className="truncate text-slate-600">{row.category}</span>
                          <span className="shrink-0 font-semibold tabular-nums text-slate-700">
                            {formatMoney(row.amount)}
                          </span>
                        </div>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-clay-400"
                            style={{
                              width: `${Math.max(
                                4,
                                (row.amount /
                                  ((report?.expenses ?? 0) + periodCommissions || 1)) *
                                  100,
                              )}%`,
                            }}
                          />
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </Card>
            </div>
          </div>

          <Card className="mt-4">
            <CardHeader title={`Évolution des ${settings.labels.sales.toLowerCase()}`} subtitle={report?.rangeLabel} />
            <div className="px-4 pb-4 pt-3 sm:px-5">
              {daily.length <= 1 ? (
                <p className="py-4 text-center text-[12px] text-slate-400">
                  Sélectionnez une période plus large pour voir l’évolution.
                </p>
              ) : (
                <div className="flex h-24 items-end gap-1">
                  {daily.map((day) => {
                    const height =
                      day.revenue > 0 ? Math.max(4, Math.round((day.revenue / maxDaily) * 88)) : 2;
                    return (
                      <div
                        key={day.key}
                        className="group flex h-full min-w-0 flex-1 flex-col justify-end"
                        title={`${formatDayShort(day.date)} : ${formatMoney(day.revenue)}`}
                      >
                        <div
                          className={cx(
                            'w-full rounded-t transition',
                            day.revenue > 0
                              ? 'bg-brand-600/80 group-hover:bg-brand-700'
                              : 'bg-slate-100',
                          )}
                          style={{ height: `${height}px` }}
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </Card>
        </div>
      ) : null}

      {tab === 'journal' ? (
        <div>
          <div className="mb-4 space-y-4">
            <PointCard title="Le point" range={getPeriodRange(period).label} lines={journalPoint} />
            <AuditActions period={period} />
          </div>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <select
                className={`${inputCls} !w-auto !py-1.5`}
                value={kindFilter}
                onChange={(event) => setKindFilter(event.target.value as typeof kindFilter)}
                aria-label="Type d’opération"
              >
                <option value="all">Toutes les opérations</option>
                {(Object.keys(kindMetaMap) as JournalEntry['kind'][]).map((kind) => (
                  <option key={kind} value={kind}>
                    {kindMetaMap[kind].label}
                  </option>
                ))}
              </select>
              <p className="text-[12px] text-slate-500">
                {filteredEntries.length} opération(s) · {formatMoney(report?.cashFlow ?? 0)} de flux net
              </p>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => setCashModal('in')}>
                <ArrowDownLeft className="size-3.5 text-brand-600" /> {settings.labels.cashIn}
              </Button>
              <Button variant="outline" size="sm" onClick={() => setCashModal('out')}>
                <ArrowUpRight className="size-3.5 text-red-600" /> {settings.labels.cashOut}
              </Button>
            </div>
          </div>

          <Card>
            {groupedEntries.length === 0 ? (
              <EmptyState
                icon={<Receipt className="size-5" />}
                title="Aucune opération sur la période"
                description={`Les entrées et sorties de ${settings.labels.cash.toLowerCase()} apparaîtront dans ce journal.`}
              />
            ) : (
              <div className="divide-y divide-slate-100">
                {groupedEntries.map(([key, entries]) => {
                  const [year, month, day] = key.split('-').map(Number);
                  const date = new Date(year, month - 1, day);
                  const isToday = key === dayKey(new Date());
                  const dayTotal = entries.reduce(
                    (sum, entry) => sum + (entry.cashImpact ?? entry.amount),
                    0,
                  );
                  return (
                    <div key={key}>
                      <div className="flex items-center justify-between bg-slate-50/80 px-4 py-1.5 sm:px-5">
                        <p className="text-[12px] font-semibold text-slate-500">
                          {isToday ? "Aujourd'hui" : formatDate(date)}
                        </p>
                        <p
                          className={cx(
                            'text-[12px] font-bold tabular-nums',
                            dayTotal >= 0 ? 'text-brand-700' : 'text-slate-500',
                          )}
                        >
                          {dayTotal > 0 ? '+' : ''}
                          {formatMoney(dayTotal)}
                        </p>
                      </div>
                      <ul className="divide-y divide-slate-100">
                        {entries.map((entry) => {
                          const meta = kindMetaMap[entry.kind];
                          const Icon = meta.icon;
                          const isOpen = expandedEntry === entry.key;
                          const clickable =
                            entry.kind === 'sale' || entry.kind === 'purchase';
                          return (
                            <li key={entry.key}>
                              <div className="flex items-center gap-3 px-4 py-2.5 sm:px-5">
                                <span className={cx('shrink-0', meta.className)}>
                                  <Icon className="size-4" />
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (!clickable) return;
                                    if (entry.kind === 'sale') {
                                      setDetail({ type: 'sale', id: entry.refId });
                                    } else {
                                      setDetail({ type: 'purchase', id: entry.refId });
                                    }
                                    setExpandedEntry(isOpen ? null : entry.key);
                                  }}
                                  className={cx(
                                    'min-w-0 flex-1 text-left',
                                    clickable && 'cursor-pointer',
                                  )}
                                >
                                  <p className="truncate text-[12.5px] font-semibold text-slate-800">
                                    {entry.title}
                                  </p>
                                  <p className="truncate text-[12px] text-slate-400">
                                    {entry.subtitle}
                                    {' · '}
                                    <span className="text-slate-500">
                                      par {entry.actor ?? 'non renseigné'}
                                    </span>
                                  </p>
                                </button>
                                <p
                                  className={cx(
                                    'shrink-0 whitespace-nowrap text-[13px] font-medium tabular-nums',
                                    (entry.cashImpact ?? entry.amount) === 0
                                      ? 'text-slate-400'
                                      : entry.amount >= 0
                                        ? 'text-brand-700'
                                        : 'text-slate-700',
                                  )}
                                  title={
                                    (entry.cashImpact ?? entry.amount) === 0
                                      ? 'Aucun mouvement de caisse (à crédit)'
                                      : undefined
                                  }
                                >
                                  {entry.amount > 0 ? '+' : ''}
                                  {formatMoney(entry.amount)}
                                  {(entry.cashImpact ?? entry.amount) === 0 ? (
                                    <span className="ml-1 text-[12px] font-medium uppercase tracking-wide">
                                      hors caisse
                                    </span>
                                  ) : null}
                                </p>
                                {clickable ? (
                                  <ChevronDown
                                    className={cx(
                                      'size-3.5 shrink-0 text-slate-300 transition',
                                      isOpen && 'rotate-180',
                                    )}
                                  />
                                ) : (
                                  <span className="w-3.5" />
                                )}
                                <HistoryButton
                                  entity={historyEntityOf(entry.kind)}
                                  id={entry.refId}
                                  title={entry.title}
                                />
                                {can('records.delete') && canVoid(entry.date) ? (
                                  <button
                                    type="button"
                                    onClick={() => removeEntry(entry)}
                                    className="grid size-7 shrink-0 place-items-center rounded-md text-slate-300 transition hover:bg-red-50 hover:text-red-600"
                                    aria-label="Annuler l’opération"
                                  >
                                    <Trash2 className="size-3.5" />
                                  </button>
                                ) : null}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
          <p className="mt-2 px-1 text-[12px] text-slate-400">
            Touchez une opération pour voir le détail. La corbeille annule l’opération et
            recalcule stock et caisse sans rien effacer : un motif est demandé et l’annulation est journalisée.
          </p>
        </div>
      ) : null}

      {tab === 'depenses' ? (
        <div className="grid gap-4 lg:grid-cols-[340px_minmax(0,1fr)]">
          <ExpenseForm onSaved={() => undefined} />
          <Card>
            <CardHeader
              title={`${settings.labels.expenses} de la période`}
              subtitle={report?.rangeLabel}
              action={
                <Badge tone="rose">
                  Total {formatMoney(totalExpenses)}
                </Badge>
              }
            />
            <div className="px-4 pb-3 sm:px-5">
              {filteredExpenses.length === 0 ? (
                <EmptyState
                  icon={<Receipt className="size-5" />}
                  title="Aucun enregistrement"
                  description="Enregistrez vos charges (transport, salaires, loyer…)."
                />
              ) : (
                <ul className="divide-y divide-slate-100">
                  {filteredExpenses.map((expense) => (
                    <li key={expense.id} className="flex items-center gap-3 py-2.5">
                      <span className="shrink-0 text-red-600">
                        <Receipt className="size-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12.5px] font-medium text-slate-800">
                          {expense.category}
                        </p>
                        <p className="truncate text-[12px] text-slate-400">
                          {formatDate(expense.date)}
                          {expense.note ? ` · ${expense.note}` : ''}
                          {' · '}
                          <span className="text-slate-500">par {expense.createdBy ?? 'non renseigné'}</span>
                        </p>
                      </div>
                      <p className="shrink-0 text-[13px] font-medium tabular-nums text-red-600">
                        −{formatMoney(expense.amount)}
                      </p>
                      <HistoryButton entity="expense" id={expense.id!} title={expense.category} size="md" />
                      <button
                        type="button"
                        onClick={() =>
                          askVoid({
                            title: `Annuler : ${settings.labels.expense}`,
                            confirmLabel: 'Annuler l’opération',
                            successMessage: `${settings.labels.expense} annulée.`,
                            run: (o) => voidExpense(expense.id!, { ...o, labels: settings.labels }),
                          })
                        }
                        className="grid size-7 shrink-0 place-items-center rounded-md text-slate-300 transition hover:bg-red-50 hover:text-red-600"
                        aria-label="Annuler"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Card>
        </div>
      ) : null}

      {tab === 'tresorerie' ? <TreasuryPanel /> : null}

      {tab === 'dettes' ? <DebtsPanel /> : null}

      {tab === 'cloture' ? <ClosurePanel /> : null}

      {tab === 'exports' ? <ExportsPanel period={period} /> : null}

      {detail?.type === 'sale' ? (
        <SaleDetailModal saleId={detail.id} onClose={() => setDetail(null)} />
      ) : null}
      {detail?.type === 'purchase' ? (
        <PurchaseDetailModal purchaseId={detail.id} onClose={() => setDetail(null)} />
      ) : null}
      {cashModal ? (
        <CashEntryModal direction={cashModal} onClose={() => setCashModal(null)} />
      ) : null}
    </div>
  );
}

function ExpenseForm({ onSaved }: { onSaved: () => void }) {
  const { show } = useToast();
  const { user } = useAuth();
  const settings = useSettings();
  const [category, setCategory] = useState<string>(settings.expenseCategories[0] ?? '');
  const [pay, setPay] = useState<PaymentMethodValue>(CASH_VALUE);
  const [amount, setAmount] = useState('');
  const [dateStr, setDateStr] = useState(dayKey(new Date()));
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit() {
    const value = Number.parseInt(amount, 10) || 0;
    if (!category.trim()) {
      show('Indiquez une catégorie.', 'error');
      return;
    }
    if (value <= 0) {
      show('Indiquez un montant supérieur à zéro.', 'error');
      return;
    }
    setSaving(true);
    try {
      await saveExpense({
        category,
        amount: value,
        method: pay.method,
        reference: pay.reference,
        note,
        date: dateStr ? new Date(`${dateStr}T12:00:00`).toISOString() : undefined,
        createdBy: user?.name,
        labels: settings.labels,
      });
      show(`Enregistré : ${settings.labels.expense}.`);
      setAmount('');
      setNote('');
      onSaved();
    } catch (error) {
      show(error instanceof Error ? error.message : 'Enregistrement impossible.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader title={settings.labels.expense} subtitle="Transport, salaires, loyer, entretien…" />
      <div className="space-y-3 p-4 pt-3 sm:p-5 sm:pt-3">
        <Field label="Catégorie" hint="Libre : saisissez le nom de votre choix.">
          <input
            className={inputCls}
            list="expense-category-options"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
            placeholder="Ex. Transport, salaires, loyer…"
          />
          <datalist id="expense-category-options">
            {settings.expenseCategories.map((item) => (
              <option key={item} value={item} />
            ))}
          </datalist>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Montant (FCFA)">
            <input
              type="number"
              min={0}
              inputMode="numeric"
              className={inputCls}
              placeholder="0"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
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
          <textarea
            className={textareaCls}
            placeholder="Détail…"
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </Field>
        <Button className="w-full" onClick={submit} disabled={saving}>
          <Plus className="size-4" /> {saving ? 'Enregistrement…' : 'Ajouter'}
        </Button>
      </div>
    </Card>
  );
}
