import { dayKey } from '../lib/dates';
import { confirmDialog } from '../components/Dialog';
import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowRight,
  ArrowRightLeft,
  CheckCircle2,
  MapPin,
  Pencil,
  Phone,
  Plus,
  Trash2,
  Warehouse as WarehouseIcon,
} from 'lucide-react';
import {
  deleteTransfer,
  deleteWarehouse,
  loadStock,
  loadTransfers,
  loadWarehouses,
  saveTransfer,
  saveWarehouse,
  setActiveWarehouse,
} from '../db/db';
import type { StockRow, Transfer, Warehouse } from '../db/types';
import { useActiveWarehouseId, useSettings } from '../lib/hooks';
import { useAuth } from '../lib/auth-context';
import { formatDate, formatDateTime, formatNumber } from '../lib/format';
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
  textareaCls,
} from '../components/ui';
import { useToast } from '../components/Toast';

interface WarehouseSummary {
  warehouse: Warehouse;
  rows: StockRow[];
  full: number;
  empty: number;
  alerts: number;
}

interface TransferDraftLine {
  productId: number;
  qty: string;
  emptyQty: string;
}

function WarehouseModal({
  warehouse,
  onClose,
}: {
  warehouse?: Warehouse;
  onClose: () => void;
}) {
  const { show } = useToast();
  const settings = useSettings();
  const [name, setName] = useState(warehouse?.name ?? '');
  const [address, setAddress] = useState(warehouse?.address ?? '');
  const [phone, setPhone] = useState(warehouse?.phone ?? '');
  const [note, setNote] = useState(warehouse?.note ?? '');
  const [active, setActive] = useState(warehouse?.active ?? true);
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    try {
      await saveWarehouse({
        id: warehouse?.id,
        name,
        address,
        phone,
        note,
        active,
      });
      show(warehouse ? `${settings.labels.warehouse} mis à jour.` : `${settings.labels.warehouse} créé.`);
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
      onClose={onClose}
      title={warehouse ? `Modifier le ${settings.labels.warehouse.toLowerCase()}` : `Nouveau ${settings.labels.warehouse.toLowerCase()}`}
      subtitle={`Chaque ${settings.labels.warehouse.toLowerCase()} possède son propre stock de ${settings.labels.fullBottles.toLowerCase()} et de ${settings.labels.emptyBottles.toLowerCase()}.`}
      footer={
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={onClose}>
            Annuler
          </Button>
          <Button className="flex-1" onClick={save} disabled={saving}>
            {saving ? 'Enregistrement…' : 'Enregistrer'}
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <Field label={`Nom du ${settings.labels.warehouse.toLowerCase()}`}>
          <input
            className={inputCls}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={`Ex. ${settings.labels.warehouse} Cocody`}
          />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Adresse">
            <input
              className={inputCls}
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              placeholder="Rue, quartier…"
            />
          </Field>
          <Field label="Téléphone">
            <input
              className={inputCls}
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="07 00 00 00 00"
              inputMode="tel"
            />
          </Field>
        </div>
        <Field label="Note interne" hint="Responsable, horaires, consignes de chargement…">
          <textarea
            className={textareaCls}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </Field>
        {warehouse?.isDefault ? (
          <p className="rounded-md border-l-2 border-brand-600 bg-brand-50/60 px-3 py-2 text-[12px] text-brand-900">
            {settings.labels.warehouseDefault} : il ne peut être ni désactivé ni supprimé.
          </p>
        ) : (
          <label className="flex items-center gap-2 text-[12.5px] text-slate-700">
            <input
              type="checkbox"
              checked={active}
              onChange={(event) => setActive(event.target.checked)}
              className="size-4 rounded border-slate-300"
            />
            {settings.labels.warehouse} actif (visible dans les {settings.labels.transfers.toLowerCase()})
          </label>
        )}
      </div>
    </Modal>
  );
}

function TransferModal({
  summaries,
  activeId,
  fromId,
  onClose,
}: {
  summaries: WarehouseSummary[];
  activeId?: number;
  fromId?: number;
  onClose: () => void;
}) {
  const { show } = useToast();
  const { user } = useAuth();
  const settings = useSettings();
  const activeWarehouses = summaries.filter((summary) => summary.warehouse.active);
  const initialFrom = fromId ?? activeId ?? activeWarehouses[0]?.warehouse.id ?? 0;
  const initialTo =
    activeWarehouses.find((summary) => summary.warehouse.id !== initialFrom)?.warehouse.id ?? 0;
  const [from, setFrom] = useState<number>(initialFrom);
  const [to, setTo] = useState<number>(initialTo);
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<TransferDraftLine[]>([]);
  const [saving, setSaving] = useState(false);

  const source = summaries.find((summary) => summary.warehouse.id === from);
  const products = useMemo(
    () => (source?.rows ?? []).filter((row) => row.active || row.full !== 0 || row.empty !== 0),
    [source],
  );

  const draft = new Map(lines.map((line) => [line.productId, line]));
  const filled = lines.filter(
    (line) => (Number.parseInt(line.qty, 10) || 0) > 0 || (Number.parseInt(line.emptyQty, 10) || 0) > 0,
  );
  const error = useMemo(() => {
    if (!from || !to)
      return `Choisissez un ${settings.labels.warehouse.toLowerCase()} de départ et un ${settings.labels.warehouse.toLowerCase()} d’arrivée.`;
    if (from === to) return `Les deux ${settings.labels.warehouses.toLowerCase()} doivent être différents.`;
    for (const line of filled) {
      const row = products.find((item) => item.id === line.productId);
      if (!row) continue;
      const qty = Number.parseInt(line.qty, 10) || 0;
      const emptyQty = Number.parseInt(line.emptyQty, 10) || 0;
      if (qty > row.full)
        return `Pas assez de ${settings.labels.fullBottles.toLowerCase()} de ${row.name} dans ce ${settings.labels.warehouse.toLowerCase()}.`;
      if (emptyQty > row.empty)
        return `Pas assez de ${settings.labels.emptyBottles.toLowerCase()} de ${row.name} dans ce ${settings.labels.warehouse.toLowerCase()}.`;
    }
    return null;
  }, [filled, from, products, to, settings.labels]);

  function setLine(productId: number, field: 'qty' | 'emptyQty', value: string) {
    setLines((current) => {
      const existing = current.find((line) => line.productId === productId);
      if (existing) {
        return current.map((line) =>
          line.productId === productId ? { ...line, [field]: value } : line,
        );
      }
      return [...current, { productId, qty: '', emptyQty: '', [field]: value }];
    });
  }

  async function submit() {
    if (error) {
      show(error, 'error');
      return;
    }
    if (filled.length === 0) {
      show('Indiquez au moins une quantité à transférer.', 'error');
      return;
    }
    setSaving(true);
    try {
      await saveTransfer({
        fromWarehouseId: from,
        toWarehouseId: to,
        lines: filled.map((line) => ({
          productId: line.productId,
          qty: Number.parseInt(line.qty, 10) || 0,
          emptyQty: Number.parseInt(line.emptyQty, 10) || 0,
        })),
        note,
        createdBy: user?.name,
        labels: settings.labels,
        actorRole: user?.role,
      });
      show(`${settings.labels.transfer} enregistré : les deux ${settings.labels.warehouses.toLowerCase()} sont à jour.`);
      onClose();
    } catch (caught) {
      show(caught instanceof Error ? caught.message : `${settings.labels.transfer} impossible.`, 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`${settings.labels.transfer} entre ${settings.labels.warehouses.toLowerCase()}`}
      subtitle={`Les ${settings.labels.fullBottles.toLowerCase()} et les ${settings.labels.emptyBottles.toLowerCase()} quittent un ${settings.labels.warehouse.toLowerCase()} et entrent dans l’autre.`}
      width="xl"
      footer={
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={onClose}>
            Annuler
          </Button>
          <Button className="flex-1" onClick={submit} disabled={saving}>
            <ArrowRightLeft className="size-4" />
            {saving ? `${settings.labels.transfer}…` : `Valider le ${settings.labels.transfer.toLowerCase()}`}
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-[1fr_auto_1fr] sm:items-end">
          <Field label="Depuis">
            <select
              className={selectCls}
              value={from}
              onChange={(event) => {
                const value = Number.parseInt(event.target.value, 10) || 0;
                setFrom(value);
                if (value === to) {
                  const next = activeWarehouses.find((summary) => summary.warehouse.id !== value);
                  setTo(next?.warehouse.id ?? 0);
                }
                setLines([]);
              }}
            >
              {activeWarehouses.map((summary) => (
                <option key={summary.warehouse.id} value={summary.warehouse.id}>
                  {summary.warehouse.name}
                </option>
              ))}
            </select>
          </Field>
          <span className="hidden pb-2 text-slate-400 sm:block">
            <ArrowRight className="size-4" />
          </span>
          <Field label="Vers">
            <select
              className={selectCls}
              value={to}
              onChange={(event) => setTo(Number.parseInt(event.target.value, 10) || 0)}
            >
              {activeWarehouses.map((summary) => (
                <option key={summary.warehouse.id} value={summary.warehouse.id}>
                  {summary.warehouse.name}
                </option>
              ))}
            </select>
          </Field>
        </div>

        {source ? (
          <div className="rounded-md border border-slate-200">
            <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2">
              <p className="text-[12px] font-semibold text-slate-700">
                Stock de « {source.warehouse.name} »
              </p>
              <Badge tone="slate">
                {formatNumber(source.full)} {settings.labels.fullBottles.toLowerCase()} · {formatNumber(source.empty)} {settings.labels.emptyBottles.toLowerCase()}
              </Badge>
            </div>
            <ul className="max-h-[38vh] divide-y divide-slate-100 overflow-y-auto">
              {products.map((row) => {
                const line = draft.get(row.id!);
                return (
                  <li key={row.id} className="flex items-center gap-3 px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12.5px] font-semibold text-slate-800">
                        {row.name}
                        <span className="ml-1.5 font-normal text-slate-400">· {row.brandName}</span>
                      </p>
                      <p className="text-[12px] text-slate-400">
                        Disponible : {row.full} {settings.labels.fullBottles.toLowerCase()} · {row.empty} {settings.labels.emptyBottles.toLowerCase()}
                      </p>
                    </div>
                    <label className="text-[12px] font-medium uppercase tracking-[0.04em] text-slate-400">
                      {settings.labels.fullBottles}
                      <input
                        type="number"
                        min={0}
                        max={row.full}
                        inputMode="numeric"
                        className={`${inputCls} mt-0.5 w-[64px] px-2 py-1 text-right tabular-nums`}
                        value={line?.qty ?? ''}
                        onChange={(event) => setLine(row.id!, 'qty', event.target.value)}
                      />
                    </label>
                    <label className="text-[12px] font-medium uppercase tracking-[0.04em] text-slate-400">
                      {settings.labels.emptyBottles}
                      <input
                        type="number"
                        min={0}
                        max={row.empty}
                        inputMode="numeric"
                        className={`${inputCls} mt-0.5 w-[64px] px-2 py-1 text-right tabular-nums`}
                        value={line?.emptyQty ?? ''}
                        onChange={(event) => setLine(row.id!, 'emptyQty', event.target.value)}
                      />
                    </label>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}

        <Field label="Motif / note" hint="Facultatif : chauffeur, véhicule, heure de départ…">
          <input className={inputCls} value={note} onChange={(event) => setNote(event.target.value)} />
        </Field>

        {error ? (
          <p className="rounded-md border-l-2 border-rose-500 bg-rose-50/60 px-3 py-2 text-[12px] text-rose-700">
            {error}
          </p>
        ) : (
          <p className="text-[12px] text-slate-500">
            {filled.length === 0
              ? 'Saisissez les quantités à déplacer. Le stock total du magasin reste identique.'
              : `${filled.length} produit(s) à transférer. Le stock total du magasin reste identique.`}
          </p>
        )}
      </div>
    </Modal>
  );
}

export function WarehousesPage() {
  const { show } = useToast();
  const { can, user } = useAuth();
  const settings = useSettings();
  const activeId = useActiveWarehouseId();
  const [editOpen, setEditOpen] = useState(false);
  const [editing, setEditing] = useState<Warehouse | undefined>(undefined);
  const [transferFrom, setTransferFrom] = useState<number | undefined>(undefined);
  const [transferOpen, setTransferOpen] = useState(false);

  const data = useLiveQuery(
    async () => {
      const warehouses = await loadWarehouses();
      const summaries: WarehouseSummary[] = [];
      for (const warehouse of warehouses) {
        const rows = await loadStock(warehouse.id!);
        summaries.push({
          warehouse,
          rows,
          full: rows.reduce((sum, row) => sum + row.full, 0),
          empty: rows.reduce((sum, row) => sum + row.empty, 0),
          alerts: rows.filter((row) => row.active && row.full <= row.lowStock).length,
        });
      }
      return { summaries, transfers: await loadTransfers() };
    },
    [],
    { summaries: [] as WarehouseSummary[], transfers: [] as Transfer[] },
  );

  const activeWarehouse = data.summaries.find((summary) => summary.warehouse.id === activeId);
  const totalFull = data.summaries.reduce((sum, summary) => sum + summary.full, 0);
  const totalEmpty = data.summaries.reduce((sum, summary) => sum + summary.empty, 0);
  const canManage = can('stock.adjust');
  const canTransfer = can('stock.transfer');

  async function activate(warehouse: Warehouse) {
    try {
      await setActiveWarehouse(warehouse.id!);
      show(`« ${warehouse.name} » est désormais le ${settings.labels.warehouse.toLowerCase()} actif.`);
    } catch (error) {
      show(error instanceof Error ? error.message : 'Changement impossible.', 'error');
    }
  }

  async function remove(warehouse: Warehouse) {
    const ok = await confirmDialog({
      title: `Supprimer le ${settings.labels.warehouse.toLowerCase()} ?`,
      message: `« ${warehouse.name} » sera supprimé.`,
      confirmLabel: 'Supprimer',
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteWarehouse(warehouse.id!);
      show(`${settings.labels.warehouse} supprimé.`);
    } catch (error) {
      show(error instanceof Error ? error.message : 'Suppression impossible.', 'error');
    }
  }

  async function toggle(warehouse: Warehouse) {
    try {
      await saveWarehouse({
        id: warehouse.id,
        name: warehouse.name,
        address: warehouse.address,
        phone: warehouse.phone,
        note: warehouse.note,
        active: !warehouse.active,
      });
      show(warehouse.active ? `${settings.labels.warehouse} désactivé.` : `${settings.labels.warehouse} réactivé.`);
    } catch (error) {
      show(error instanceof Error ? error.message : 'Modification impossible.', 'error');
    }
  }

  async function removeTransfer(transfer: Transfer) {
    const ok = await confirmDialog({
      title: `Annuler le ${settings.labels.transfer.toLowerCase()} ${transfer.number ?? ''} ?`,
      message: `Les quantités reviendront au ${settings.labels.warehouse.toLowerCase()} de départ.`,
      confirmLabel: 'Annuler le transfert',
      cancelLabel: 'Retour',
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteTransfer(transfer.id!, user?.role, user?.name);
      show(`${settings.labels.transfer} annulé, stock restauré.`);
    } catch (error) {
      show(error instanceof Error ? error.message : 'Annulation impossible.', 'error');
    }
  }

  function openTransfer(fromId?: number) {
    setTransferFrom(fromId);
    setTransferOpen(true);
  }

  const names = new Map(data.summaries.map((summary) => [summary.warehouse.id!, summary.warehouse.name]));

  return (
    <div>
      <PageHeader
        title={`${settings.labels.warehouses} & ${settings.labels.transfers.toLowerCase()}`}
        subtitle={`Plusieurs points de stock, un seul magasin : suivez chaque ${settings.labels.warehouse.toLowerCase()} et déplacez les ${settings.labels.bottles.toLowerCase()}.`}
        actions={
          <>
            {canTransfer ? (
              <Button variant="outline" size="sm" onClick={() => openTransfer(activeId)}>
                <ArrowRightLeft className="size-4" /> {settings.labels.transfer}
              </Button>
            ) : null}
            {canManage ? (
              <Button
                size="sm"
                onClick={() => {
                  setEditing(undefined);
                  setEditOpen(true);
                }}
              >
                <Plus className="size-4" /> Nouveau {settings.labels.warehouse.toLowerCase()}
              </Button>
            ) : null}
          </>
        }
      />

      <div className={`${statBandCls} grid-cols-2 lg:grid-cols-4`}>
        <Stat
          label={settings.labels.warehouses}
          value={data.summaries.length}
          hint={`${data.summaries.filter((summary) => summary.warehouse.active).length} actif(s)`}
          icon={<WarehouseIcon className="size-4" />}
          tone="brand"
        />
        <Stat
          label={`${settings.labels.fullBottles} en stock`}
          value={formatNumber(totalFull)}
          hint={`Tous ${settings.labels.warehouses.toLowerCase()} confondus`}
          tone="emerald"
        />
        <Stat
          label={`${settings.labels.emptyBottles} en stock`}
          value={formatNumber(totalEmpty)}
          hint={`À retourner au ${settings.labels.supplier.toLowerCase()}`}
          tone="slate"
        />
        <Stat
          label={`${settings.labels.warehouse} actif`}
          value={
            <span className="font-sans text-[17px] font-semibold leading-tight tracking-normal text-slate-900">
              {activeWarehouse?.warehouse.name ?? '—'}
            </span>
          }
          hint={`Utilisé par la ${settings.labels.sale.toLowerCase()} et le stock`}
          icon={<MapPin className="size-4" />}
          tone="amber"
        />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader
            title={`Points de stock`}
            subtitle={`Chaque ${settings.labels.warehouse.toLowerCase()} ajoute ses quantités au total du magasin.`}
            action={<Badge tone="slate">{data.summaries.length}</Badge>}
          />
          {data.summaries.length === 0 ? (
            <div className="p-4">
              <EmptyState
                icon={<WarehouseIcon className="size-5" />}
                title={`Aucun ${settings.labels.warehouse.toLowerCase()}`}
                description={`Créez un ${settings.labels.warehouse.toLowerCase()} pour suivre le stock à plusieurs endroits.`}
                action={
                  canManage ? (
                    <Button
                      size="sm"
                      onClick={() => {
                        setEditing(undefined);
                        setEditOpen(true);
                      }}
                    >
                      <Plus className="size-4" /> Nouveau {settings.labels.warehouse.toLowerCase()}
                    </Button>
                  ) : undefined
                }
              />
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.summaries.map((summary) => {
                const warehouse = summary.warehouse;
                const isActive = warehouse.id === activeId;
                return (
                  <li key={warehouse.id} className="px-4 py-3">
                    <div className="flex items-start gap-3">
                      <span
                        className={cx(
                          'mt-0.5 grid size-9 shrink-0 place-items-center rounded-md',
                          isActive ? 'bg-brand-50 text-brand-700' : 'bg-slate-100 text-slate-500',
                        )}
                      >
                        <WarehouseIcon className="size-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="text-[13px] font-semibold text-slate-800">{warehouse.name}</p>
                          {warehouse.isDefault ? <Badge tone="brand">Principal</Badge> : null}
                          {isActive ? <Badge tone="amber">{settings.labels.warehouse} actif</Badge> : null}
                          {!warehouse.active ? <Badge tone="slate">Désactivé</Badge> : null}
                          {summary.alerts > 0 ? (
                            <Badge tone="rose">{summary.alerts} alerte(s)</Badge>
                          ) : null}
                        </div>
                        <p className="flex flex-wrap items-center gap-x-3 text-[12px] text-slate-500">
                          <span className="tabular-nums">
                            {formatNumber(summary.full)} {settings.labels.fullBottles.toLowerCase()} · {formatNumber(summary.empty)} {settings.labels.emptyBottles.toLowerCase()}
                          </span>
                          {warehouse.address ? (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="size-3" /> {warehouse.address}
                            </span>
                          ) : null}
                          {warehouse.phone ? (
                            <span className="inline-flex items-center gap-1">
                              <Phone className="size-3" /> {warehouse.phone}
                            </span>
                          ) : null}
                        </p>
                        {warehouse.note ? (
                          <p className="mt-0.5 text-[12px] text-slate-400">{warehouse.note}</p>
                        ) : null}
                      </div>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5 pl-12">
                      {isActive ? (
                        <span className="inline-flex items-center gap-1 text-[12px] font-medium text-brand-700">
                          <CheckCircle2 className="size-3.5" /> {settings.labels.sales} et stock sur ce {settings.labels.warehouse.toLowerCase()}
                        </span>
                      ) : (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => activate(warehouse)}
                          disabled={!warehouse.active}
                        >
                          Rendre actif
                        </Button>
                      )}
                      {canTransfer ? (
                        <Button variant="ghost" size="sm" onClick={() => openTransfer(warehouse.id)}>
                          <ArrowRightLeft className="size-3.5" /> Transférer
                        </Button>
                      ) : null}
                      {canManage ? (
                        <>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setEditing(warehouse);
                              setEditOpen(true);
                            }}
                          >
                            <Pencil className="size-3.5" /> Modifier
                          </Button>
                          {warehouse.isDefault ? null : (
                            <>
                              <Button variant="ghost" size="sm" onClick={() => toggle(warehouse)}>
                                {warehouse.active ? 'Désactiver' : 'Réactiver'}
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => remove(warehouse)}
                                className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                              >
                                <Trash2 className="size-3.5" /> Supprimer
                              </Button>
                            </>
                          )}
                        </>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader
            title={settings.labels.transfers}
            subtitle={`Chaque ${settings.labels.transfer.toLowerCase()} crée deux mouvements : sortie et entrée.`}
            action={<Badge tone="slate">{data.transfers.length}</Badge>}
          />
          {data.transfers.length === 0 ? (
            <div className="p-4">
              <EmptyState
                icon={<ArrowRightLeft className="size-5" />}
                title={`Aucun ${settings.labels.transfer.toLowerCase()}`}
                description={`Déplacez des ${settings.labels.fullBottles.toLowerCase()} ou des ${settings.labels.emptyBottles.toLowerCase()} d’un ${settings.labels.warehouse.toLowerCase()} vers un autre.`}
                action={
                  <Button size="sm" onClick={() => openTransfer(activeId)}>
                    <ArrowRightLeft className="size-4" /> Nouveau {settings.labels.transfer.toLowerCase()}
                  </Button>
                }
              />
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.transfers.map((transfer) => {
                const items = transfer.lines.reduce(
                  (sum, line) => sum + line.qty + line.emptyQty,
                  0,
                );
                const open = !transfer.voidedAt && dayKey(transfer.date) === dayKey(new Date());
                return (
                  <li key={transfer.id} className="flex items-start gap-3 px-4 py-3">
                    <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-md bg-sky-50 text-sky-700">
                      <ArrowRightLeft className="size-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="text-[12.5px] font-semibold text-slate-800">
                          {transfer.number ?? settings.labels.transfer}
                        </p>
                        <Badge tone="blue">{formatNumber(items)} {settings.labels.bottles.toLowerCase()}</Badge>
                      </div>
                      <p className="text-[12px] text-slate-600">
                        {names.get(transfer.fromWarehouseId) ?? `${settings.labels.warehouse} supprimé`}
                        <ArrowRight className="mx-1 inline size-3 text-slate-400" />
                        {names.get(transfer.toWarehouseId) ?? `${settings.labels.warehouse} supprimé`}
                      </p>
                      <p className="text-[12px] text-slate-400">
                        {formatDate(transfer.date)} · {formatDateTime(transfer.createdAt)}
                        {transfer.createdBy ? ` · par ${transfer.createdBy}` : ''}
                        {transfer.note ? ` · ${transfer.note}` : ''}
                        {transfer.voidedAt ? ' · Annulé' : ''}
                      </p>
                      <p className="mt-0.5 text-[12px] text-slate-500">
                        {transfer.lines
                          .map(
                            (line) =>
                              `${line.productName} : ${line.qty} ${settings.labels.fullBottles.toLowerCase()}${
                                line.emptyQty > 0 ? `, ${line.emptyQty} ${settings.labels.emptyBottles.toLowerCase()}` : ''
                              }`,
                          )
                          .join(' · ')}
                      </p>
                    </div>
                    {canTransfer && open ? (
                      <button
                        type="button"
                        onClick={() => removeTransfer(transfer)}
                        className="grid size-8 shrink-0 place-items-center rounded-md text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                        aria-label={`Annuler le ${settings.labels.transfer.toLowerCase()}`}
                        title={`Annuler le ${settings.labels.transfer.toLowerCase()}`}
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      {editOpen ? (
        <WarehouseModal
          warehouse={editing}
          onClose={() => {
            setEditOpen(false);
            setEditing(undefined);
          }}
        />
      ) : null}
      {transferOpen ? (
        <TransferModal
          summaries={data.summaries}
          activeId={activeId}
          fromId={transferFrom}
          onClose={() => setTransferOpen(false)}
        />
      ) : null}
    </div>
  );
}
