import { useSearchParams } from 'react-router-dom';
import { confirmDialog } from '../components/Dialog';
import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  BadgePercent,
  Banknote,
  CreditCard,
  FileText,
  History,
  Pencil,
  Phone,
  Plus,
  Search,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  deleteCustomer,
  getCustomerAging,
  loadCustomerCreditMovements,
  loadCustomerHoldings,
} from '../db/db';
import type { Customer, CustomerRow } from '../db/types';
import { useCustomers, useSettings } from '../lib/hooks';
import { useAuth } from '../lib/auth-context';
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
  Segmented,
  Stat,
  statBandCls,
} from '../components/ui';
import { CustomerModal } from '../components/CustomerModal';
import { CustomerPricesModal } from '../components/CustomerPricesModal';
import { CustomerStatementModal } from '../components/CustomerStatementModal';
import { CreditRecovery } from '../components/CreditRecovery';
import { BrandSwapsCard } from '../components/BrandSwapsCard';
import { PaymentModal } from '../components/PaymentModal';
import { useToast } from '../components/Toast';
import { useVoidDialog } from '../components/VoidModal';
import { HistoryButton } from '../components/HistoryButton';
import { voidCreditPayment } from '../db/voids';
import { matchesSearch } from '../lib/search';

/* -------------------------------------------------------------------------- */
/*                              Fiche client                                  */
/* -------------------------------------------------------------------------- */

function CustomerDetailModal({
  customer,
  onClose,
}: {
  customer: CustomerRow;
  onClose: () => void;
}) {
  const { show } = useToast();
  const { can } = useAuth();
  const { askVoid, canVoid, dialog } = useVoidDialog();
  const settings = useSettings();
  const [statementOpen, setStatementOpen] = useState(false);
  const data = useLiveQuery(
    async () => {
      const [movements, aging, holdings] = await Promise.all([
        loadCustomerCreditMovements(customer.id!),
        getCustomerAging(customer.id!),
        loadCustomerHoldings(customer.id!),
      ]);
      return { movements, aging, holdings };
    },
    [customer.id],
    {
      movements: [],
      aging: { current: 0, d31: 0, d61: 0, d90: 0, total: 0 },
      holdings: { rows: [], bottles: 0, depositValue: 0 },
    },
  );
  const movements = data.movements;
  const limit = customer.creditLimit ?? 0;
  const due = Math.max(0, customer.balance);
  const available = limit > 0 ? Math.max(0, limit - due) : null;
  const limitRatio = limit > 0 ? Math.min(100, (due / limit) * 100) : 0;

  return (
    <>
    {dialog}
    <Modal
      open
      title={customer.name}
      subtitle={customer.phone ? `Tél. ${customer.phone}` : 'Fiche client'}
      onClose={onClose}
      width="md"
    >
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-md border border-slate-200 bg-slate-50/60 px-3.5 py-3">
            <p className="text-[12px] font-medium text-slate-500">
              Dette
            </p>
            <p
              className={cx(
                'mt-1 text-[19px] font-semibold leading-none tabular-nums',
                customer.balance > 0 ? 'text-clay-700' : 'text-brand-700',
              )}
            >
              {formatMoney(due)}
            </p>
          </div>
          <div className="rounded-md border border-slate-200 bg-slate-50/60 px-3.5 py-3">
            <p className="text-[12px] font-medium text-slate-500">
              Dernier mouvement
            </p>
            <p className="mt-1 text-[12px] font-medium text-slate-700">
              {customer.lastActivity ? formatDate(customer.lastActivity) : '—'}
            </p>
          </div>
        </div>

        {limit > 0 ? (
          <div className="rounded-md border border-slate-200 px-3.5 py-2.5">
            <div className="flex items-center justify-between text-[12px]">
              <span className="font-medium text-slate-500">
                Plafond de {settings.labels.credit.toLowerCase()}
              </span>
              <span className="font-semibold tabular-nums text-slate-700">
                {formatMoney(due)} / {formatMoney(limit)}
              </span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
              <div
                className={cx(
                  'h-full rounded-full',
                  limitRatio >= 100 ? 'bg-red-500' : limitRatio >= 80 ? 'bg-clay-500' : 'bg-brand-600',
                )}
                style={{ width: `${limitRatio}%` }}
              />
            </div>
            <p className="mt-1 text-[12px] text-slate-400">
              {available !== null && available > 0
                ? `${formatMoney(available)} encore disponible`
                : 'Plafond atteint : les nouvelles ventes à crédit sont bloquées.'}
            </p>
          </div>
        ) : null}

        <div>
          <p className="mb-1.5 text-[12px] font-semibold text-slate-500">
            Balance âgée — {settings.labels.credit}
          </p>
          <div className="grid grid-cols-4 gap-1.5">
            {[
              { label: '0-30 j', value: data.aging.current },
              { label: '31-60 j', value: data.aging.d31 },
              { label: '61-90 j', value: data.aging.d61 },
              { label: '+90 j', value: data.aging.d90 },
            ].map((bucket) => (
              <div
                key={bucket.label}
                className={cx(
                  'rounded-md border px-2 py-2 text-center',
                  bucket.value > 0 ? 'border-clay-200 bg-clay-50/70' : 'border-slate-200 bg-slate-50/50',
                )}
              >
                <p className="text-[12px] font-medium text-slate-400">{bucket.label}</p>
                <p className="mt-0.5 text-[12px] font-semibold tabular-nums text-slate-700">
                  {formatMoney(bucket.value)}
                </p>
              </div>
            ))}
          </div>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <p className="text-[12px] font-semibold text-slate-500">
              Bouteilles & {settings.labels.deposit.toLowerCase()} détenues
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setStatementOpen(true)}
              className="h-7 px-2 text-[12px]"
            >
              <FileText className="size-3.5" /> Relevé
            </Button>
          </div>
          {data.holdings.rows.length === 0 ? (
            <p className="rounded-md border border-dashed border-slate-200 px-3 py-4 text-center text-[12px] text-slate-400">
              Aucune {settings.labels.bottle.toLowerCase()} détenue par ce client.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
              {data.holdings.rows.map((row) => (
                <li key={row.productId} className="flex items-center justify-between gap-2 px-3 py-2">
                  <span className="text-[12px] text-slate-700">{row.productName}</span>
                  <span className="flex items-center gap-3 text-[12px] tabular-nums">
                    <span className="font-semibold text-slate-800">{row.qty}</span>
                    <span className="text-slate-500">{formatMoney(row.depositValue)}</span>
                  </span>
                </li>
              ))}
              <li className="flex items-center justify-between gap-2 bg-slate-50 px-3 py-2 text-[12px] font-semibold text-slate-800">
                <span>Total</span>
                <span className="flex items-center gap-3 tabular-nums">
                  <span>{data.holdings.bottles}</span>
                  <span>{formatMoney(data.holdings.depositValue)}</span>
                </span>
              </li>
            </ul>
          )}
        </div>

        {customer.notes ? (
          <p className="rounded-md border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-[12px] leading-snug text-slate-600">
            {customer.notes}
          </p>
        ) : null}

        <div>
          <p className="mb-1.5 flex items-center gap-1.5 text-[12px] font-semibold text-slate-500">
            <History className="size-3.5" /> Historique — {settings.labels.credit.toLowerCase()}
          </p>
          {movements.length === 0 ? (
            <p className="rounded-md border border-dashed border-slate-200 px-3 py-6 text-center text-[12px] text-slate-400">
              Aucun mouvement enregistré pour ce client.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
              {movements.map((movement) => (
                <li key={movement.id} className="flex items-center gap-2.5 px-3 py-2.5">
                  <span
                    className={cx(
                      'shrink-0',
                      movement.type === 'credit_sale' ? 'text-clay-600' : 'text-brand-700',
                    )}
                  >
                    {movement.type === 'credit_sale' ? (
                      <CreditCard className="size-4" />
                    ) : (
                      <Banknote className="size-4" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12px] font-medium text-slate-800">
                      {movement.label}
                    </p>
                    <p className="text-[12px] text-slate-400">
                      {formatDateTime(movement.date)} · par{' '}
                      {movement.createdBy ?? 'non renseigné'}
                    </p>
                  </div>
                  <p
                    className={cx(
                      'shrink-0 text-[13px] font-medium tabular-nums',
                      movement.amount > 0 ? 'text-clay-700' : 'text-brand-700',
                    )}
                  >
                    {movement.amount > 0 ? '+' : ''}
                    {formatMoney(movement.amount)}
                  </p>
                  {movement.type === 'payment' && !movement.voidedAt ? (
                    <HistoryButton entity="creditPayment" id={movement.id!} title={movement.label} />
                  ) : null}
                  {movement.type === 'payment' && !movement.voidedAt && can('credit.delete') && canVoid(movement.date) ? (
                    <button
                      type="button"
                      onClick={() =>
                        askVoid({
                          title: `Annuler : ${settings.labels.creditPayment}`,
                          confirmLabel: 'Annuler l’opération',
                          successMessage: `${settings.labels.creditPayment} annulé.`,
                          run: (o) => voidCreditPayment(movement.id!, { ...o, labels: settings.labels }),
                        })
                      }
                      className="grid size-7 shrink-0 place-items-center rounded-md text-slate-300 transition hover:bg-red-50 hover:text-red-600"
                      aria-label={`Annuler : ${settings.labels.creditPayment}`}
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {statementOpen ? (
        <CustomerStatementModal
          customer={customer}
          aging={data.aging}
          holdings={data.holdings}
          movements={movements}
          store={settings}
          onClose={() => setStatementOpen(false)}
        />
      ) : null}
    </Modal>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/*                                  Page                                      */
/* -------------------------------------------------------------------------- */

export function CustomersPage() {
  const customers = useCustomers();
  const { can } = useAuth();
  const settings = useSettings();
  const { show } = useToast();
  const [searchQuery] = useSearchParams();
  const [search, setSearch] = useState(() => searchQuery.get('q') ?? '');
  const [filter, setFilter] = useState<'all' | 'debtors'>('all');
  const [editing, setEditing] = useState<Customer | null | undefined>(undefined);
  const [pricesFor, setPricesFor] = useState<Customer | null>(null);
  const [paymentFor, setPaymentFor] = useState<CustomerRow | null>(null);
  const [detailFor, setDetailFor] = useState<CustomerRow | null>(null);
  const [tab, setTab] = useState<'files' | 'recovery'>('files');

  const totalDue = customers.reduce((sum, customer) => sum + Math.max(0, customer.balance), 0);
  const debtorCount = customers.filter((customer) => customer.balance > 0.5).length;
  const myRows = customers.filter((customer) => customer.balance > 0.5);

  const filtered = useMemo(() => {
    return customers.filter((customer) => {
      if (filter === 'debtors' && customer.balance <= 0.5) return false;
      return matchesSearch(search, customer.name, customer.phone);
    });
  }, [customers, filter, search]);

  async function remove(row: CustomerRow) {
    if (row.balance > 0.5) {
      show(`Ce ${settings.labels.customer.toLowerCase()} a encore une dette : encaissez-la ou annulez-la d’abord.`, 'error');
      return;
    }
    const ok = await confirmDialog({
      title: `Supprimer le ${settings.labels.customer.toLowerCase()} ?`,
      message: `« ${row.name} » sera supprimé.`,
      confirmLabel: 'Supprimer',
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteCustomer(row.id!, settings.labels);
      show(`${settings.labels.customer} supprimé.`);
    } catch (error) {
      show(error instanceof Error ? error.message : 'Suppression impossible.', 'error');
    }
  }

  return (
    <div>
      <PageHeader
        title={`${settings.labels.customers} & ${settings.labels.credit.toLowerCase()}`}
        subtitle={`Suivez les ${settings.labels.sales.toLowerCase()} en ${settings.labels.credit.toLowerCase()}, les dettes et les ${settings.labels.creditPayments.toLowerCase()}.`}
        actions={
          can('customer.create') ? (
            <Button size="sm" onClick={() => setEditing(null)}>
              <UserPlus className="size-4" /> Nouveau {settings.labels.customer.toLowerCase()}
            </Button>
          ) : undefined
        }
      />

      <div className="mb-4">
        <Segmented
          value={tab}
          onChange={(value) => setTab(value as 'files' | 'recovery')}
          options={[
            { value: 'files', label: `Fiches ${settings.labels.customers.toLowerCase()}` },
            {
              value: 'recovery',
              label: `Recouvrement & ${settings.labels.reminders.toLowerCase()}`,
            },
          ]}
        />
      </div>

      {tab === 'recovery' ? (
        <CreditRecovery />
      ) : (
        <>
      <div className={`${statBandCls} grid-cols-2`}>
        <Stat
          label="Créances clients"
          value={formatMoney(totalDue)}
          hint={`${debtorCount} client(s) avec une dette`}
          icon={<CreditCard className="size-4" />}
          tone="amber"
        />
        <Stat
          label="Clients enregistrés"
          value={customers.length}
          hint={
            <>
              {customers.filter((customer) => customer.active).length} actif(s)
              {can('credit.use')
                ? ` · ${settings.labels.credit.toLowerCase()} autorisé`
                : ' · consultation seule'}
            </>
          }
          icon={<Users className="size-4" />}
          tone="brand"
        />
      </div>

      <BrandSwapsCard />

      <Card className="mt-4">
        <CardHeader
          title={`Fiches ${settings.labels.customers.toLowerCase()}`}
          subtitle={`${filtered.length} fiche(s) affichée(s)`}
          action={
            <Segmented
              value={filter}
              onChange={(value) => setFilter(value as 'all' | 'debtors')}
              options={[
                { value: 'all', label: 'Tous' },
                { value: 'debtors', label: `Débiteurs (${myRows.length})` },
              ]}
            />
          }
        />
        <div className="p-4 pt-3 sm:p-5 sm:pt-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <input
              className={cx(inputCls, 'pl-10')}
              placeholder={`Rechercher un ${settings.labels.customer.toLowerCase()} (nom, téléphone)…`}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              icon={<Users className="size-5" />}
              title={customers.length === 0 ? 'Aucun client enregistré' : 'Aucun résultat'}
              description={
                customers.length === 0
                  ? `Créez une fiche client pour ${settings.labels.sales.toLowerCase()} en ${settings.labels.credit.toLowerCase()} et suivre les ${settings.labels.creditPayments.toLowerCase()}.`
                  : 'Essayez un autre nom ou affichez tous les clients.'
              }
              action={
                customers.length === 0 && can('customer.create') ? (
                  <Button size="sm" onClick={() => setEditing(null)}>
                    <Plus className="size-4" /> Créer un {settings.labels.customer.toLowerCase()}
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <ul className="mt-3 divide-y divide-slate-100">
              {filtered.map((row) => (
                <li key={row.id} className="py-3">
                  <div className="flex items-start gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-full tone-solid bg-brand-800 text-[12px] font-semibold text-white">
                      {row.name
                        .trim()
                        .split(/\s+/)
                        .map((part) => part[0])
                        .slice(0, 2)
                        .join('')
                        .toUpperCase()}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-[13px] font-semibold text-slate-800">{row.name}</p>
                        {row.priceLevel === 'wholesale' ? <Badge tone="amber">Tarif gros</Badge> : null}
                        {!row.active ? <Badge tone="slate">Inactif</Badge> : null}
                        {row.creditBlocked ? (
                          <Badge tone="rose">{settings.labels.credit} non autorisé</Badge>
                        ) : null}
                        {row.balance > 0.5 ? (
                          <Badge tone="amber">Doit {formatMoney(row.balance)}</Badge>
                        ) : row.balance < -0.5 ? (
                          <Badge tone="brand">Avance {formatMoney(-row.balance)}</Badge>
                        ) : (
                          <Badge tone="slate">À jour</Badge>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[12px] text-slate-400">
                        {row.phone ? (
                          <span className="inline-flex items-center gap-1">
                            <Phone className="size-3" /> {row.phone}
                          </span>
                        ) : (
                          <span>Sans téléphone</span>
                        )}
                        <span>
                          Dernier mouvement :{' '}
                          {row.lastActivity ? formatDate(row.lastActivity) : 'aucun'}
                        </span>
                        {row.creditLimit ? (
                          <span
                            className={
                              row.balance > row.creditLimit ? 'font-semibold text-red-600' : undefined
                            }
                          >
                            Plafond : {formatMoney(row.creditLimit)}
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {row.balance > 0.5 && can('credit.use') ? (
                        <Button size="sm" onClick={() => setPaymentFor(row)}>
                          <Banknote className="size-3.5" /> Encaisser
                        </Button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => setDetailFor(row)}
                        className="grid size-8 place-items-center rounded-md text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                        aria-label="Voir la fiche"
                        title="Voir la fiche"
                      >
                        <History className="size-4" />
                      </button>
                      {can('customer.manage') ? (
                        <>
                          <button
                            type="button"
                            onClick={() => setPricesFor(row)}
                            className="grid size-8 place-items-center rounded-md text-slate-400 transition hover:bg-brand-50 hover:text-brand-700"
                            aria-label="Prix négociés"
                            title="Prix négociés"
                          >
                            <BadgePercent className="size-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditing(row)}
                            className="grid size-8 place-items-center rounded-md text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                            aria-label="Modifier"
                            title="Modifier"
                          >
                            <Pencil className="size-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => remove(row)}
                            className="grid size-8 place-items-center rounded-md text-slate-300 transition hover:bg-red-50 hover:text-red-600"
                            aria-label="Supprimer"
                            title="Supprimer"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </>
                      ) : null}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>
        </>
      )}

      {editing !== undefined ? (
        <CustomerModal customer={editing} onClose={() => setEditing(undefined)} />
      ) : null}
      {pricesFor ? (
        <CustomerPricesModal customer={pricesFor} onClose={() => setPricesFor(null)} />
      ) : null}
      {paymentFor ? (
        <PaymentModal customer={paymentFor} onClose={() => setPaymentFor(null)} />
      ) : null}
      {detailFor ? (
        <CustomerDetailModal customer={detailFor} onClose={() => setDetailFor(null)} />
      ) : null}
    </div>
  );
}
