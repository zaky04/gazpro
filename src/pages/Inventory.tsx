import { confirmDialog } from '../components/Dialog';
import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  FileText,
  Lock,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  closeInventory,
  createInventory,
  db,
  deleteInventory,
  inventoryLineValue,
  updateInventoryCounts,
} from '../db/db';
import type { Inventory } from '../db/types';
import { useAuth } from '../lib/auth-context';
import { useSettings } from '../lib/hooks';
import { formatDate, formatDateTime, formatMoney } from '../lib/format';
import { cx } from '../lib/cx';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  inputCls,
  Modal,
  PageHeader,
  Stat,
  statBandCls,
} from '../components/ui';
import { InventorySheetModal } from '../components/InventorySheetModal';
import { useToast } from '../components/Toast';

function signedMoney(value: number): string {
  return `${value > 0 ? '+' : ''}${formatMoney(value)}`;
}

function varianceOf(inventory: Inventory): number {
  return inventory.lines.reduce((sum, line) => sum + inventoryLineValue(line), 0);
}

function CountModal({
  inventory,
  onClose,
}: {
  inventory: Inventory;
  onClose: () => void;
}) {
  const { show } = useToast();
  const { user } = useAuth();
  const settings = useSettings();
  const [values, setValues] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const line of inventory.lines) {
      initial[`${line.productId}:full`] = line.countedFull === undefined ? '' : String(line.countedFull);
      initial[`${line.productId}:empty`] = line.countedEmpty === undefined ? '' : String(line.countedEmpty);
    }
    return initial;
  });
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const closed = inventory.status === 'closed';

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return inventory.lines;
    return inventory.lines.filter((line) =>
      `${line.brandName} ${line.productName}`.toLowerCase().includes(term),
    );
  }, [inventory.lines, search]);

  // Champ vide = non compté (B25) : jamais assimilé à 0 ni au théorique.
  const parseCount = (raw: string | undefined): number | undefined => {
    const n = Number.parseInt(raw ?? '', 10);
    return Number.isFinite(n) ? Math.max(0, n) : undefined;
  };
  const counts = inventory.lines.map((line) => ({
    productId: line.productId,
    countedFull: parseCount(values[`${line.productId}:full`]),
    countedEmpty: parseCount(values[`${line.productId}:empty`]),
  }));
  const uncountedCount = counts.filter(
    (count) => count.countedFull === undefined || count.countedEmpty === undefined,
  ).length;
  const countByProduct = new Map(counts.map((count) => [count.productId, count]));

  const deltaLines = inventory.lines.map((line) => {
    const count = countByProduct.get(line.productId)!;
    const fullDelta = (count.countedFull ?? line.expectedFull) - line.expectedFull;
    const emptyDelta = (count.countedEmpty ?? line.expectedEmpty) - line.expectedEmpty;
    return {
      fullDelta,
      emptyDelta,
      value: fullDelta * line.purchasePrice + emptyDelta * line.depositPrice,
    };
  });
  const changed = deltaLines.filter((line) => line.fullDelta !== 0 || line.emptyDelta !== 0);
  const totalValue = deltaLines.reduce((sum, line) => sum + line.value, 0);

  function setValue(productId: number, kind: 'full' | 'empty', value: string) {
    setValues((current) => ({ ...current, [`${productId}:${kind}`]: value }));
  }

  async function save(close: boolean) {
    if (close && uncountedCount > 0) {
      show(`Comptage incomplet : ${uncountedCount} ligne(s) à compter avant de clôturer.`, 'error');
      return;
    }
    if (
      close &&
      !(await confirmDialog({
        title: `Clôturer l’${settings.labels.inventory.toLowerCase()} ${inventory.number ?? ''} ?`,
        message:
          `${changed.length} produit(s) présentent un écart. ` +
          'Les ajustements seront enregistrés dans le stock et le journal, et la feuille deviendra non modifiable.',
        confirmLabel: 'Clôturer',
      }))
    ) {
      return;
    }
    setSaving(true);
    try {
      await updateInventoryCounts(inventory.id!, counts);
      if (close) {
        await closeInventory(inventory.id!, { createdBy: user?.name, actorRole: user?.role });
        show(
          changed.length > 0
            ? `${settings.labels.inventory} clôturé : ${changed.length} ajustement(s) enregistré(s).`
            : `${settings.labels.inventory} clôturé : aucun écart constaté.`,
        );
      } else {
        show('Comptage enregistré.');
      }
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
      title={`Comptage ${inventory.number ?? ''}`}
      subtitle={`${formatDate(inventory.date)} · ${
        closed ? 'clôturé' : 'brouillon'
      } · théorique recalculé à la clôture.`}
      width="xl"
      footer={
        closed ? (
          <Button className="w-full" onClick={onClose}>
            Fermer
          </Button>
        ) : (
          <div className="flex gap-2">
            <Button variant="outline" className="flex-1" onClick={() => save(false)} disabled={saving}>
              Enregistrer
            </Button>
            <Button className="flex-1" onClick={() => save(true)} disabled={saving}>
              <Lock className="size-4" /> {saving ? 'Clôture…' : 'Clôturer'}
            </Button>
          </div>
        )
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
          {!closed && uncountedCount > 0 ? (
            <Badge tone="rose">{uncountedCount} à compter</Badge>
          ) : null}
          <Badge tone={changed.length > 0 ? 'amber' : 'slate'}>
            {changed.length} écart(s)
          </Badge>
          <Badge tone={totalValue < 0 ? 'rose' : totalValue > 0 ? 'brand' : 'slate'}>
            {totalValue === 0 ? 'Valorisation nulle' : signedMoney(totalValue)}
          </Badge>
        </div>

        {closed ? (
          <p className="rounded-md border-l-2 border-brand-600 bg-brand-50/60 px-3 py-2 text-[12px] leading-snug text-brand-900">
            {settings.labels.inventory} clôturé par {inventory.closedBy ?? '—'} le{' '}
            {inventory.closedAt ? formatDateTime(inventory.closedAt) : '—'}. Les ajustements sont dans
            le stock et le journal.
          </p>
        ) : (
          <p className="rounded-md border-l-2 border-clay-400 bg-clay-50/60 px-3 py-2 text-[12px] leading-snug text-clay-800">
            Saisissez ce que vous avez réellement compté. Le théorique est recalculé au moment de la
            clôture pour tenir compte des ventes et livraisons de la journée.
          </p>
        )}

        <ul className="max-h-[48vh] divide-y divide-slate-100 overflow-y-auto pr-1">
          {filtered.map((line) => {
            const count = countByProduct.get(line.productId)!;
            const fullDelta = (count.countedFull ?? line.expectedFull) - line.expectedFull;
            const emptyDelta = (count.countedEmpty ?? line.expectedEmpty) - line.expectedEmpty;
            const rowValue = fullDelta * line.purchasePrice + emptyDelta * line.depositPrice;
            return (
              <li key={line.productId} className="py-2.5">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12.5px] font-semibold text-slate-800">
                      {line.productName}
                      <span className="ml-1.5 font-normal text-slate-400">· {line.brandName}</span>
                    </p>
                    <p className="text-[12px] text-slate-400">
                      Théorique : {line.expectedFull} {settings.labels.fullBottles.toLowerCase()} · {line.expectedEmpty} {settings.labels.emptyBottles.toLowerCase()}
                    </p>
                    {fullDelta !== 0 || emptyDelta !== 0 ? (
                      <p
                        className={cx(
                          'mt-0.5 text-[12px] font-semibold tabular-nums',
                          rowValue < 0 ? 'text-rose-600' : rowValue > 0 ? 'text-emerald-600' : 'text-slate-500',
                        )}
                      >
                        Écart : {fullDelta > 0 ? '+' : ''}
                        {fullDelta} {settings.labels.fullBottles.toLowerCase()}, {emptyDelta > 0 ? '+' : ''}
                        {emptyDelta} {settings.labels.emptyBottles.toLowerCase()} · {signedMoney(rowValue)}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <label className="text-[12px] font-medium uppercase tracking-[0.04em] text-slate-400">
                      Pleines
                      <input
                        type="number"
                        min={0}
                        inputMode="numeric"
                        disabled={closed}
                        className={`${inputCls} mt-0.5 w-[62px] px-2 py-1 text-right tabular-nums`}
                        value={values[`${line.productId}:full`] ?? ''}
                        onChange={(event) => setValue(line.productId, 'full', event.target.value)}
                      />
                    </label>
                    <label className="text-[12px] font-medium uppercase tracking-[0.04em] text-slate-400">
                      Vides
                      <input
                        type="number"
                        min={0}
                        inputMode="numeric"
                        disabled={closed}
                        className={`${inputCls} mt-0.5 w-[62px] px-2 py-1 text-right tabular-nums`}
                        value={values[`${line.productId}:empty`] ?? ''}
                        onChange={(event) => setValue(line.productId, 'empty', event.target.value)}
                      />
                    </label>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>

        {filtered.length === 0 ? (
          <p className="py-4 text-center text-[12px] text-slate-400">Aucun {settings.labels.product.toLowerCase()} ne correspond.</p>
        ) : null}
      </div>
    </Modal>
  );
}

export function InventoryPage() {
  const settings = useSettings();
  const { user } = useAuth();
  const { show } = useToast();
  const [countId, setCountId] = useState<number | null>(null);
  const [sheetId, setSheetId] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);

  const inventories = useLiveQuery(
    () => db.inventories.orderBy('date').reverse().toArray(),
    [],
    [],
  );

  const drafts = inventories.filter((inventory) => inventory.status === 'draft');
  const closed = inventories.filter((inventory) => inventory.status === 'closed');
  const latest = inventories[0];
  const active = inventories.find((inventory) => inventory.id === countId);
  const sheet = inventories.find((inventory) => inventory.id === sheetId);
  const lastVariance = latest && latest.status === 'closed' ? varianceOf(latest) : 0;

  async function openNew() {
    setCreating(true);
    try {
      const id = await createInventory({ createdBy: user?.name });
      setCountId(id);
      show('Feuille de comptage ouverte.');
    } catch (error) {
      show(error instanceof Error ? error.message : 'Création impossible.', 'error');
    } finally {
      setCreating(false);
    }
  }

  async function remove(inventory: Inventory) {
    const ok = await confirmDialog({
      title: `Supprimer le brouillon ${inventory.number ?? ''} ?`,
      message: 'Aucun ajustement n’a encore été appliqué.',
      confirmLabel: 'Supprimer',
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteInventory(inventory.id!);
      show('Brouillon supprimé.');
    } catch (error) {
      show(error instanceof Error ? error.message : 'Suppression impossible.', 'error');
    }
  }

  return (
    <div>
      <PageHeader
        title={settings.labels.inventory}
        subtitle={`Comptage physique, écarts et ajustements motivés du stock.`}
        actions={
          <Button size="sm" onClick={openNew} disabled={creating}>
            <Plus className="size-4" /> {creating ? 'Ouverture…' : `Nouvel ${settings.labels.inventory.toLowerCase()}`}
          </Button>
        }
      />

      <div className={`${statBandCls} grid-cols-2 lg:grid-cols-4`}>
        <Stat
          label="Brouillons"
          value={drafts.length}
          hint="En cours de comptage"
          icon={<ClipboardList className="size-4" />}
          tone="brand"
        />
        <Stat
          label="Clôturés"
          value={closed.length}
          hint="Historique conservé"
          icon={<CheckCircle2 className="size-4" />}
          tone="emerald"
        />
        <Stat
          label="Écart du dernier"
          value={
            <span
              className={cx(
                lastVariance < 0
                  ? 'text-rose-600'
                  : lastVariance > 0
                    ? 'text-emerald-700'
                    : 'text-slate-900',
              )}
            >
              {lastVariance === 0 ? '—' : signedMoney(lastVariance)}
            </span>
          }
          hint={
            latest?.number
              ? `${settings.labels.inventory} ${latest.number}`
              : `Aucun ${settings.labels.inventory.toLowerCase()} clôturé`
          }
          icon={<AlertTriangle className="size-4" />}
          tone={lastVariance < 0 ? 'rose' : lastVariance > 0 ? 'emerald' : 'slate'}
        />
        <Stat
          label={`${settings.labels.products} suivis`}
          value={latest?.lines.length ?? 0}
          hint="Sur la dernière feuille"
          icon={<FileText className="size-4" />}
          tone="slate"
        />
      </div>

      <Card className="mt-4">
        <CardHeader
          title={`Feuilles d’${settings.labels.inventory.toLowerCase()}`}
          subtitle="Une feuille par comptage. Clôturez-la pour appliquer les écarts au stock."
          action={<Badge tone="slate">{inventories.length} feuille(s)</Badge>}
        />
        <div className="px-4 pb-2 pt-1">
        {inventories.length === 0 ? (
          <EmptyState
            icon={<ClipboardList className="size-5" />}
            title={`Aucun ${settings.labels.inventory.toLowerCase()}`}
            description={`Ouvrez une feuille, comptez les ${settings.labels.fullBottles.toLowerCase()} et ${settings.labels.emptyBottles.toLowerCase()}, puis clôturez pour ajuster le stock.`}
            action={
              <Button size="sm" onClick={openNew} disabled={creating}>
                <Plus className="size-4" /> Nouvel {settings.labels.inventory.toLowerCase()}
              </Button>
            }
          />
        ) : (
          <ul className="divide-y divide-slate-100">
            {inventories.map((inventory) => {
              const isDraft = inventory.status === 'draft';
              const variance = isDraft ? 0 : varianceOf(inventory);
              return (
                <li key={inventory.id} className="py-3">
                  <div className="flex items-start gap-3">
                    <span
                      className={cx(
                        'mt-0.5 grid size-9 shrink-0 place-items-center rounded-md',
                        isDraft ? 'bg-clay-50 text-clay-700' : 'bg-brand-50 text-brand-700',
                      )}
                    >
                      {isDraft ? (
                        <ClipboardList className="size-4" />
                      ) : (
                        <CheckCircle2 className="size-4" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="text-[13px] font-semibold text-slate-800">
                          {inventory.number ?? settings.labels.inventory}
                        </p>
                        <Badge tone={isDraft ? 'amber' : 'brand'}>
                          {isDraft ? 'Brouillon' : 'Clôturé'}
                        </Badge>
                      </div>
                      <p className="text-[12px] text-slate-500">
                        {formatDate(inventory.date)} · {inventory.lines.length} produit(s)
                        {!isDraft && inventory.closedAt
                          ? ` · clôturé le ${formatDateTime(inventory.closedAt)}`
                          : ''}
                      </p>
                      <p className="mt-0.5 text-[12px] text-slate-500">
                        {isDraft
                          ? 'Comptage en cours — les écarts ne sont pas encore appliqués.'
                          : variance === 0
                            ? 'Aucun écart constaté.'
                            : `Écart valorisé : ${signedMoney(variance)}`}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setSheetId(inventory.id!)}
                        className="grid size-8 place-items-center rounded-md text-slate-400 transition hover:bg-brand-50 hover:text-brand-700"
                        aria-label="Feuille de comptage"
                        title="Feuille de comptage"
                      >
                        <FileText className="size-3.5" />
                      </button>
                      <Button
                        size="sm"
                        variant={isDraft ? 'primary' : 'outline'}
                        onClick={() => setCountId(inventory.id!)}
                      >
                        {isDraft ? 'Compter' : 'Consulter'}
                      </Button>
                      {isDraft ? (
                        <button
                          type="button"
                          onClick={() => remove(inventory)}
                          className="grid size-8 place-items-center rounded-md text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                          aria-label="Supprimer le brouillon"
                          title="Supprimer le brouillon"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      ) : null}
                    </div>
                  </div>
                  {!isDraft && variance !== 0 ? (
                    <p className="mt-1.5 flex items-center gap-1.5 pl-12 text-[12px] text-slate-400">
                      <AlertTriangle className="size-3" /> Vérifiez les ajustements dans le stock et le
                      journal.
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
        </div>
      </Card>

      {active ? <CountModal inventory={active} onClose={() => setCountId(null)} /> : null}
      {sheet ? (
        <InventorySheetModal
          inventory={sheet}
          store={settings}
          onClose={() => setSheetId(null)}
        />
      ) : null}
    </div>
  );
}
