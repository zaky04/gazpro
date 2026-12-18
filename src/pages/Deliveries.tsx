import { askDialog, confirmDialog } from '../components/Dialog';
import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useNavigate } from 'react-router-dom';
import {
  Banknote,
  CheckCircle2,
  ClipboardList,
  Clock,
  MapPin,
  MessageCircle,
  Phone,
  Plus,
  Printer,
  Truck,
  UserRound,
  XCircle,
} from 'lucide-react';
import {
  cancelDelivery,
  db,
  loadDeliveries,
  loadDeliverySettlements,
  loadDriverCash,
  loadUsers,
  settleDriverCash,
  updateDelivery,
  validateDelivery,
} from '../db/db';
import type {
  Delivery,
  DeliverySettlement,
  DeliverySlot,
  DriverCash,
  Product,
  StoreLabels,
  User,
} from '../db/types';
import { useAuth } from '../lib/auth-context';
import { useSettings } from '../lib/hooks';
import { toWhatsAppNumber } from '../lib/reminders';
import { dayKey } from '../lib/dates';
import { formatDate, formatMoney, formatTime } from '../lib/format';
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
  Segmented,
  selectCls,
  Stat,
  statBandCls,
} from '../components/ui';
import { RouteSheetModal } from '../components/RouteSheetModal';
import { useToast } from '../components/Toast';

type Tab = 'pending' | 'delivered' | 'all';

const SLOT_LABELS: Record<DeliverySlot, string> = {
  any: 'Dès que possible',
  morning: 'Matin',
  afternoon: 'Après-midi',
  evening: 'Soir',
};

const SLOT_ORDER: Record<DeliverySlot, number> = {
  morning: 1,
  afternoon: 2,
  evening: 3,
  any: 4,
};

const STATUS_LABELS: Record<Delivery['status'], string> = {
  pending: 'À livrer',
  delivered: 'Livrée',
  failed: 'Client absent',
  cancelled: 'Annulée',
};

function areaOf(delivery: Delivery): string {
  return delivery.area?.trim() || 'Sans quartier';
}

function itemsLabel(delivery: Delivery, productNames: Map<number, string>, labels: StoreLabels) {
  const parts = delivery.items.map(
    (item) => `${item.qty} × ${productNames.get(item.productId) ?? labels.withBottle}`,
  );
  return parts.join(', ');
}

function paymentLabel(delivery: Delivery, labels: StoreLabels): { text: string; tone: 'brand' | 'amber' | 'blue' } {
  if (delivery.paymentMode === 'credit') {
    return { text: `À ${labels.credit.toLowerCase()}`, tone: 'amber' };
  }
  if (delivery.paymentTiming === 'order') {
    return { text: 'Payé à la commande', tone: 'brand' };
  }
  return { text: `À encaisser ${formatMoney(delivery.total)}`, tone: 'blue' };
}

export function DeliveriesPage() {
  const deliveries = useLiveQuery(async () => loadDeliveries(), [], [] as Delivery[]);
  const users = useLiveQuery(async () => loadUsers(), [], [] as User[]);
  const products = useLiveQuery(async () => db.products.toArray(), [], [] as Product[]);
  const driverCash = useLiveQuery(async () => loadDriverCash(), [], [] as DriverCash[]);
  const settlements = useLiveQuery(
    async () => loadDeliverySettlements(),
    [],
    [] as DeliverySettlement[],
  );
  const settings = useSettings();
  const { user, can } = useAuth();
  const { show } = useToast();
  const navigate = useNavigate();

  const [tab, setTab] = useState<Tab>('pending');
  const [scope, setScope] = useState<'today' | 'all'>('today');
  const [routeDriver, setRouteDriver] = useState<string>('all');
  const [routeOpen, setRouteOpen] = useState(false);
  const [settleRow, setSettleRow] = useState<DriverCash | null>(null);
  const [settleCounted, setSettleCounted] = useState('');
  const [settleNote, setSettleNote] = useState('');
  const [settling, setSettling] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);

  const isDriver = user?.role === 'driver';
  const today = dayKey(new Date());
  const productNames = useMemo(
    () => new Map(products.map((product) => [product.id!, product.name])),
    [products],
  );
  const driverOptions = useMemo(() => users.filter((item) => item.active), [users]);

  const scoped = useMemo(() => {
    let rows = deliveries;
    if (isDriver && user?.id) rows = rows.filter((delivery) => delivery.driverId === user.id);
    if (scope === 'today') rows = rows.filter((delivery) => dayKey(delivery.date) === today);
    return rows;
  }, [deliveries, isDriver, scope, today, user?.id]);

  const pending = useMemo(
    () =>
      scoped
        .filter((delivery) => delivery.status === 'pending')
        .sort((a, b) => {
          const slot = SLOT_ORDER[a.slot ?? 'any'] - SLOT_ORDER[b.slot ?? 'any'];
          if (slot !== 0) return slot;
          return new Date(a.date).getTime() - new Date(b.date).getTime();
        }),
    [scoped],
  );
  const delivered = useMemo(
    () => scoped.filter((delivery) => delivery.status === 'delivered'),
    [scoped],
  );
  const cancelled = useMemo(
    () => scoped.filter((delivery) => delivery.status === 'failed' || delivery.status === 'cancelled'),
    [scoped],
  );
  const visible = tab === 'pending' ? pending : tab === 'delivered' ? delivered : scoped;

  const groups = useMemo(() => {
    const map = new Map<string, Delivery[]>();
    for (const delivery of pending) {
      const area = areaOf(delivery);
      map.set(area, [...(map.get(area) ?? []), delivery]);
    }
    return [...map.entries()].sort(([a], [b]) => {
      if (a === 'Sans quartier') return 1;
      if (b === 'Sans quartier') return -1;
      return a.localeCompare(b);
    });
  }, [pending]);

  const pendingToCollect = pending.reduce(
    (sum, delivery) =>
      sum +
      (delivery.paymentMode === 'cash' && delivery.paymentTiming === 'delivery'
        ? delivery.total
        : 0),
    0,
  );
  const deliveredToday = deliveries.filter(
    (delivery) => delivery.status === 'delivered' && dayKey(delivery.deliveredAt ?? delivery.date) === today,
  ).length;
  const cashHeld = isDriver
    ? deliveries
        .filter(
          (delivery) =>
            delivery.driverId === user?.id &&
            delivery.status === 'delivered' &&
            delivery.paymentMode === 'cash' &&
            delivery.paymentTiming === 'delivery' &&
            !delivery.settledAt,
        )
        .reduce((sum, delivery) => sum + (delivery.collectedCash ?? 0), 0)
    : driverCash.reduce((sum, row) => sum + row.amount, 0);

  const routeDeliveries = useMemo(() => {
    if (routeDriver === 'all') return pending;
    const id = Number(routeDriver);
    return pending.filter((delivery) => delivery.driverId === id);
  }, [pending, routeDriver]);
  const routeDriverName =
    routeDriver === 'all'
      ? undefined
      : users.find((item) => item.id === Number(routeDriver))?.name;

  async function assign(delivery: Delivery, value: string) {
    try {
      await updateDelivery(delivery.id!, { driverId: value ? Number(value) : null });
      show(value ? 'Livreur affecté.' : 'Livraison remise dans la file non affectée.');
    } catch (error) {
      show(error instanceof Error ? error.message : 'Affectation impossible.', 'error');
    }
  }

  async function markDelivered(delivery: Delivery) {
    const cash =
      delivery.paymentMode === 'cash' && delivery.paymentTiming === 'delivery'
        ? ` Le livreur encaisse ${formatMoney(delivery.total)}.`
        : '';
    const ok = await confirmDialog({
      title: `Marquer comme livrée ?`,
      message: `${settings.labels.delivery} ${delivery.number ?? ''} de ${delivery.customerName}.${cash}`,
      confirmLabel: 'Marquer livrée',
    });
    if (!ok) return;
    setBusyId(delivery.id!);
    try {
      const saleId = await validateDelivery(delivery.id!, {
        createdBy: user?.name,
        labels: settings.labels,
        actorRole: user?.role,
      });
      const sale = await db.sales.get(saleId);
      show(
        sale?.number
          ? `Livraison validée — ${settings.labels.sale.toLowerCase()} ${sale.number} créée.`
          : 'Livraison validée.',
      );
    } catch (error) {
      show(error instanceof Error ? error.message : 'Validation impossible.', 'error');
    } finally {
      setBusyId(null);
    }
  }

  async function markFailed(delivery: Delivery) {
    const reason = await askDialog({
      title: 'Livraison non effectuée',
      label: 'Motif',
      hint: 'Client absent, adresse introuvable, refus…',
      initialValue: 'Client absent',
      confirmLabel: 'Enregistrer',
    });
    if (reason === null) return;
    setBusyId(delivery.id!);
    try {
      await cancelDelivery(delivery.id!, {
        status: 'failed',
        reason,
        createdBy: user?.name,
      });
      show('Livraison marquée non livrée. Le stock réservé est libéré.');
    } catch (error) {
      show(error instanceof Error ? error.message : 'Opération impossible.', 'error');
    } finally {
      setBusyId(null);
    }
  }

  async function cancel(delivery: Delivery) {
    const ok = await confirmDialog({
      title: `Annuler la ${settings.labels.delivery.toLowerCase()} ?`,
      message: `${delivery.number ?? ''} sera annulée définitivement.`,
      confirmLabel: 'Annuler la livraison',
      cancelLabel: 'Retour',
      danger: true,
    });
    if (!ok) return;
    setBusyId(delivery.id!);
    try {
      await cancelDelivery(delivery.id!, { createdBy: user?.name });
      show('Livraison annulée.');
    } catch (error) {
      show(error instanceof Error ? error.message : 'Annulation impossible.', 'error');
    } finally {
      setBusyId(null);
    }
  }

  function openSettlement(row: DriverCash) {
    setSettleRow(row);
    setSettleCounted(String(row.amount));
    setSettleNote('');
  }

  async function submitSettlement() {
    if (!settleRow) return;
    const counted = Math.max(0, Number.parseInt(settleCounted, 10) || 0);
    setSettling(true);
    try {
      await settleDriverCash({
        driverId: settleRow.driverId,
        counted,
        note: settleNote,
        createdBy: user?.name,
        labels: settings.labels,
        actorRole: user?.role,
      });
      show(
        counted === settleRow.amount
          ? 'Remise de caisse enregistrée, aucun écart.'
          : `Remise enregistrée avec un écart de ${formatMoney(counted - settleRow.amount)}.`,
      );
      setSettleRow(null);
    } catch (error) {
      show(error instanceof Error ? error.message : 'Remise impossible.', 'error');
    } finally {
      setSettling(false);
    }
  }

  function renderCard(delivery: Delivery) {
    const overdue =
      delivery.status === 'pending' && dayKey(delivery.date) < today;
    const payment = paymentLabel(delivery, settings.labels);
    const canDeliver =
      can('delivery.deliver') &&
      (!isDriver || delivery.driverId === user?.id);
    return (
      <div
        key={delivery.id}
        className={cx(
          'rounded-md border bg-surface p-3.5',
          overdue ? 'border-red-200' : 'border-slate-200',
        )}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-[10.5px] font-semibold text-slate-400">
                {delivery.number}
              </span>
              <Badge
                tone={
                  delivery.status === 'delivered'
                    ? 'brand'
                    : delivery.status === 'pending'
                      ? overdue
                        ? 'rose'
                        : 'blue'
                      : 'slate'
                }
              >
                {STATUS_LABELS[delivery.status]}
              </Badge>
              {overdue ? <Badge tone="rose">En retard</Badge> : null}
              {delivery.slot && delivery.slot !== 'any' ? (
                <Badge tone="slate">
                  <Clock className="size-2.5" /> {SLOT_LABELS[delivery.slot]}
                </Badge>
              ) : null}
            </div>
            <p className="mt-1.5 text-[14px] font-semibold leading-tight text-slate-900">
              {delivery.customerName}
            </p>
            <p className="mt-0.5 flex items-start gap-1 text-[11.5px] leading-snug text-slate-500">
              <MapPin className="mt-0.5 size-3.5 shrink-0 text-slate-400" />
              <span>
                {[delivery.area, delivery.address, delivery.landmark]
                  .filter(Boolean)
                  .join(' · ') || 'Adresse à confirmer'}
              </span>
            </p>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-[16px] font-semibold tabular-nums text-slate-900">
              {formatMoney(delivery.total)}
            </p>
            <Badge tone={payment.tone} className="mt-1">
              {payment.text}
            </Badge>
          </div>
        </div>

        <p className="mt-2 text-[11.5px] text-slate-600">
          {itemsLabel(delivery, productNames, settings.labels)}
          {delivery.mode === 'exchange' ? ` · reprise des ${settings.labels.emptyBottles.toLowerCase()}` : ''}
        </p>
        {delivery.note ? (
          <p className="mt-1 rounded bg-slate-50 px-2 py-1 text-[10.5px] italic text-slate-500">
            {delivery.note}
          </p>
        ) : null}

        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5">
          {delivery.phone ? (
            <>
              <a
                href={`tel:${delivery.phone.replace(/\s/g, '')}`}
                className="inline-flex h-7 items-center gap-1 rounded border border-slate-300 px-2 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
              >
                <Phone className="size-3" /> Appeler
              </a>
              <a
                href={`https://wa.me/${toWhatsAppNumber(delivery.phone, settings.phonePrefix)}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-7 items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
              >
                <MessageCircle className="size-3" /> WhatsApp
              </a>
            </>
          ) : null}
          {delivery.status === 'pending' && can('delivery.manage') ? (
            <select
              className="h-7 max-w-[150px] rounded-[3px] border border-slate-300 bg-surface px-1.5 text-[11px] text-slate-600"
              value={delivery.driverId ?? ''}
              onChange={(event) => void assign(delivery, event.target.value)}
              title="Affecter à un livreur"
            >
              <option value="">{settings.labels.unassigned}</option>
              {driverOptions.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          ) : delivery.driverName ? (
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
              <UserRound className="size-3" /> {delivery.driverName}
            </span>
          ) : null}

          <span className="flex-1" />

          {delivery.status === 'pending' ? (
            <>
              {can('delivery.manage') ? (
                <>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void markFailed(delivery)}
                    disabled={busyId === delivery.id}
                    title={`${settings.labels.customer} absent ou adresse introuvable`}
                  >
                    <XCircle className="size-3.5" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void cancel(delivery)}
                    disabled={busyId === delivery.id}
                    title={`Annuler la ${settings.labels.delivery.toLowerCase()}`}
                  >
                    Annuler
                  </Button>
                </>
              ) : null}
              {canDeliver ? (
                <Button
                  size="sm"
                  onClick={() => void markDelivered(delivery)}
                  disabled={busyId === delivery.id}
                >
                  <CheckCircle2 className="size-3.5" />
                  {busyId === delivery.id
                    ? 'Validation…'
                    : delivery.paymentMode === 'cash' && delivery.paymentTiming === 'delivery'
                      ? 'Livrée + encaissée'
                      : 'Livrée'}
                </Button>
              ) : null}
            </>
          ) : delivery.status === 'delivered' ? (
            <span className="text-[10.5px] text-slate-400">
              {delivery.deliveredAt
                ? `Livrée le ${formatDate(delivery.deliveredAt)} à ${formatTime(delivery.deliveredAt)}`
                : 'Livrée'}
              {delivery.deliveredBy ? ` · ${delivery.deliveredBy}` : ''}
            </span>
          ) : (
            <span className="max-w-[190px] text-right text-[10.5px] text-slate-400">
              {delivery.failedReason || STATUS_LABELS[delivery.status]}
            </span>
          )}
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title={isDriver ? 'Mes livraisons' : `Tournées de ${settings.labels.deliveries.toLowerCase()}`}
        subtitle={
          isDriver
            ? `Vos remises du jour : itinéraire, appels, encaissement et reprise des ${settings.labels.emptyBottles.toLowerCase()}.`
            : 'Regroupez les commandes par quartier, affectez un livreur et suivez l’encaissement.'
        }
        actions={
          <>
            {can('delivery.view') ? (
              <Button
                variant="outline"
                onClick={() => setRouteOpen(true)}
                disabled={pending.length === 0}
              >
                <Printer className="size-4" /> Feuille de route
              </Button>
            ) : null}
            {can('delivery.manage') ? (
              <Button onClick={() => navigate('/vente', { state: { channel: 'delivery' } })}>
                <Plus className="size-4" /> Nouvelle {settings.labels.delivery.toLowerCase()}
              </Button>
            ) : null}
          </>
        }
      />

      <div className={`${statBandCls} grid-cols-2 lg:grid-cols-4`}>
        <Stat
          label="À livrer"
          value={pending.length}
          hint={`${pending.reduce(
            (sum, delivery) => sum + delivery.items.reduce((qty, item) => qty + item.qty, 0),
            0,
          )} ${settings.labels.bottles.toLowerCase()}`}
          icon={<Truck className="size-4" />}
          tone="brand"
        />
        <Stat
          label="À encaisser en tournée"
          value={formatMoney(pendingToCollect)}
          hint="Espèces à la remise"
          icon={<Banknote className="size-4" />}
          tone="amber"
        />
        <Stat
          label="Livrées aujourd’hui"
          value={deliveredToday}
          hint="Toutes tournées confondues"
          icon={<CheckCircle2 className="size-4" />}
          tone="emerald"
        />
        <Stat
          label={isDriver ? 'Espèces en poche' : 'Caisse livreurs'}
          value={formatMoney(cashHeld)}
          hint={
            isDriver
              ? `À remettre au ${settings.labels.warehouse.toLowerCase()}`
              : `Non encore remis au ${settings.labels.warehouse.toLowerCase()}`
          }
          icon={<Banknote className="size-4" />}
          tone="amber"
        />
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <Segmented
          value={tab}
          onChange={(value) => setTab(value as Tab)}
          options={[
            { value: 'pending', label: `À livrer (${pending.length})` },
            { value: 'delivered', label: `Livrées (${delivered.length})` },
            { value: 'all', label: `Toutes (${scoped.length})` },
          ]}
        />
        <div className="flex items-center gap-2">
          <Segmented
            value={scope}
            onChange={(value) => setScope(value as 'today' | 'all')}
            options={[
              { value: 'today', label: "Aujourd'hui" },
              { value: 'all', label: 'Toutes dates' },
            ]}
          />
          {!isDriver && pending.length > 0 ? (
            <select
              className={cx(selectCls, 'h-8 w-[170px] py-1 text-[12px]')}
              value={routeDriver}
              onChange={(event) => setRouteDriver(event.target.value)}
              title="Livreur pour la feuille de route"
            >
              <option value="all">Tous les livreurs</option>
              {driverOptions.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          ) : null}
        </div>
      </div>

      {tab === 'pending' ? (
        groups.length === 0 ? (
          <Card className="mt-3">
            <EmptyState
              icon={<Truck className="size-5" />}
              title={`Aucune ${settings.labels.delivery.toLowerCase()} en attente`}
              description={
                scope === 'today'
                  ? 'Les commandes du jour sont toutes traitées. Consultez « Toutes dates » pour anticiper.'
                  : 'Créez une commande depuis la vente en choisissant le canal Livraison.'
              }
              action={
                can('delivery.manage') ? (
                  <Button
                    size="sm"
                    onClick={() => navigate('/vente', { state: { channel: 'delivery' } })}
                  >
                    <Plus className="size-3.5" /> Nouvelle {settings.labels.delivery.toLowerCase()}
                  </Button>
                ) : undefined
              }
            />
          </Card>
        ) : (
          <div className="mt-3 space-y-4">
            {groups.map(([area, rows]) => (
              <Card key={area}>
                <CardHeader
                  title={
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="size-4 text-brand-600" /> {area}
                    </span>
                  }
                  subtitle={`${rows.length} arrêt(s) · ${rows.reduce(
                    (sum, delivery) => sum + delivery.items.reduce((qty, item) => qty + item.qty, 0),
                    0,
                  )} ${settings.labels.bottles.toLowerCase()} · ${formatMoney(
                    rows.reduce(
                      (sum, delivery) =>
                        sum +
                        (delivery.paymentMode === 'cash' && delivery.paymentTiming === 'delivery'
                          ? delivery.total
                          : 0),
                      0,
                    ),
                  )} à encaisser`}
                  action={
                    <Badge tone="slate">
                      {SLOT_LABELS[rows[0].slot ?? 'any']}
                    </Badge>
                  }
                />
                <div className="grid gap-2.5 p-3 md:grid-cols-2 xl:grid-cols-3">
                  {rows.map((delivery) => renderCard(delivery))}
                </div>
              </Card>
            ))}
          </div>
        )
      ) : (
        <Card className="mt-3">
          {visible.length === 0 ? (
            <EmptyState
              icon={<ClipboardList className="size-5" />}
              title={`Aucune ${settings.labels.delivery.toLowerCase()} dans cette vue`}
              description={
                tab === 'delivered'
                  ? `Les ${settings.labels.deliveries.toLowerCase()} validées apparaîtront ici avec leur heure et leur auteur.`
                  : 'Changez de période ou de statut pour retrouver une commande.'
              }
            />
          ) : (
            <div className="grid gap-2.5 p-3 md:grid-cols-2 xl:grid-cols-3">
              {visible
                .slice()
                .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
                .map((delivery) => renderCard(delivery))}
            </div>
          )}
        </Card>
      )}

      {cancelled.length > 0 && tab === 'pending' ? (
        <p className="mt-3 text-center text-[11px] text-slate-400">
          {cancelled.length} {settings.labels.deliveries.toLowerCase()} annulée(s) ou non aboutie(s) sur cette période.
        </p>
      ) : null}

      {can('delivery.settle') && (driverCash.length > 0 || settlements.length > 0) ? (
        <Card className="mt-4">
          <CardHeader
            title={`Remise de ${settings.labels.cash.toLowerCase()} des livreurs`}
            subtitle={`Espèces encaissées à la livraison et pas encore reversées au ${settings.labels.warehouse.toLowerCase()}.`}
            action={<Banknote className="size-4 text-clay-500" />}
          />
          <div className="divide-y divide-slate-100">
            {driverCash.map((row) => (
              <div
                key={row.driverId ?? 'none'}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5"
              >
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-slate-800">{row.driverName}</p>
                  <p className="text-[11px] text-slate-500">
                    {row.count} livraison(s) encaissée(s)
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <p className="text-[15px] font-semibold tabular-nums text-slate-900">
                    {formatMoney(row.amount)}
                  </p>
                  <Button size="sm" variant="outline" onClick={() => openSettlement(row)}>
                    Remettre
                  </Button>
                </div>
              </div>
            ))}
          </div>
          {settlements.length > 0 ? (
            <div className="border-t border-slate-100 px-4 py-2.5">
              <p className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-slate-400">
                Dernières remises
              </p>
              <ul className="space-y-1">
                {settlements.slice(0, 4).map((row) => (
                  <li
                    key={row.id}
                    className="flex items-center justify-between gap-2 text-[11.5px] text-slate-500"
                  >
                    <span className="truncate">
                      {formatDate(row.date)} · {row.driverName}
                    </span>
                    <span className="shrink-0 tabular-nums">
                      {formatMoney(row.counted)}
                      {row.difference !== 0 ? (
                        <span
                          className={cx(
                            'ml-1 font-semibold',
                            row.difference > 0 ? 'text-brand-700' : 'text-red-600',
                          )}
                        >
                          ({row.difference > 0 ? '+' : ''}
                          {formatMoney(row.difference)})
                        </span>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </Card>
      ) : null}

      {isDriver && cashHeld > 0 ? (
        <p className="mt-3 rounded-md border-l-2 border-clay-500 bg-clay-50 px-3 py-2 text-[11.5px] leading-snug text-clay-800">
          Vous détenez {formatMoney(cashHeld)} d’espèces. Remettez-les au {settings.labels.warehouse.toLowerCase()} en fin de tournée :
          le gérant enregistrera la remise de caisse.
        </p>
      ) : null}

      {routeOpen ? (
        <RouteSheetModal
          deliveries={routeDeliveries}
          dateLabel={scope === 'today' ? "Aujourd’hui" : 'Toutes dates'}
          driverName={isDriver ? user?.name : routeDriverName}
          products={products}
          store={settings}
          onClose={() => setRouteOpen(false)}
        />
      ) : null}

      <Modal
        open={Boolean(settleRow)}
        onClose={() => setSettleRow(null)}
        title={`Remise de ${settings.labels.cash.toLowerCase()}`}
        subtitle={
          settleRow
            ? `${settleRow.driverName} · ${settleRow.count} ${settings.labels.deliveries.toLowerCase()}`
            : undefined
        }
        footer={
          <div className="flex gap-2">
            <Button variant="outline" className="flex-1" onClick={() => setSettleRow(null)}>
              Annuler
            </Button>
            <Button className="flex-1" onClick={() => void submitSettlement()} disabled={settling}>
              {settling ? 'Enregistrement…' : 'Enregistrer la remise'}
            </Button>
          </div>
        }
      >
        {settleRow ? (
          <div className="space-y-3">
            <div className="rounded-md border border-slate-200 bg-slate-50 px-3.5 py-3">
              <p className="text-[11px] font-medium text-slate-500">Attendu d’après les {settings.labels.deliveries.toLowerCase()}</p>
              <p className="mt-0.5 text-[22px] font-semibold tabular-nums text-slate-900">
                {formatMoney(settleRow.amount)}
              </p>
            </div>
            <Field label="Montant réellement compté (FCFA)">
              <input
                type="number"
                min={0}
                inputMode="numeric"
                className={inputCls}
                value={settleCounted}
                onChange={(event) => setSettleCounted(event.target.value)}
                autoFocus
              />
            </Field>
            <div
              className={cx(
                'rounded-md border-l-2 px-3 py-2 text-[11.5px] leading-snug',
                (Number.parseInt(settleCounted, 10) || 0) - settleRow.amount === 0
                  ? 'border-brand-600 bg-brand-50 text-brand-800'
                  : 'border-clay-500 bg-clay-50 text-clay-800',
              )}
            >
              Écart :{' '}
              <span className="font-semibold">
                {formatMoney((Number.parseInt(settleCounted, 10) || 0) - settleRow.amount)}
              </span>
              {(Number.parseInt(settleCounted, 10) || 0) - settleRow.amount === 0
                ? ' — caisse juste.'
                : ' — à justifier dans la note.'}
            </div>
            <Field label="Note (facultatif)">
              <input
                className={inputCls}
                placeholder={`Ex. manque 500 FCFA, rendu ${settings.labels.customer.toLowerCase()}…`}
                value={settleNote}
                onChange={(event) => setSettleNote(event.target.value)}
                maxLength={160}
              />
            </Field>
            <p className="text-[11px] leading-snug text-slate-500">
              La remise solde les {settings.labels.deliveries.toLowerCase()} encaissées de ce livreur. Les espèces sont considérées
              comme reversées au {settings.labels.warehouse.toLowerCase()}.
            </p>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
