import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Search } from 'lucide-react';
import { loadSearchIndex, searchEntries, type SearchEntry, type SearchKind } from '../db/search';
import { useSettings } from '../lib/hooks';
import { useAuth } from '../lib/auth-context';
import { formatMoney } from '../lib/format';
import { cx } from '../lib/cx';
import { Badge, Button, Card, EmptyState, Modal, PageHeader, inputCls } from '../components/ui';

const PER_GROUP = 8;

export function SearchPage() {
  const settings = useSettings();
  const labels = settings.labels;
  const { user, can } = useAuth();
  const [term, setTerm] = useState('');
  const [expanded, setExpanded] = useState<SearchKind[]>([]);
  const [open, setOpen] = useState<SearchEntry | null>(null);

  const index = useLiveQuery(
    () =>
      loadSearchIndex(
        {
          can,
          driverOnly: user?.role === 'driver' && user.id !== undefined ? { userId: user.id } : undefined,
        },
        labels,
      ),
    [can, user?.id, user?.role, labels],
  );
  const results = useMemo(() => searchEntries(index ?? [], term), [index, term]);

  const groups: [SearchKind, string][] = [
    ['sale', labels.sales],
    ['customer', labels.customers],
    ['product', labels.products],
    ['delivery', labels.deliveries],
    ['payment', labels.creditPayments],
    ['purchase', labels.purchases],
    ['supplier', labels.suppliers],
    ['expense', labels.expense],
    ['cash', 'Mouvements de caisse'],
    ['obligation', 'Dettes et créances'],
    ['emptyReturn', labels.emptyReturns],
    ['transfer', labels.transfers],
    ['inventory', labels.inventory],
  ];
  const ready = term.trim().length >= 2;

  return (
    <div>
      <PageHeader title="Recherche" subtitle="Numéro, nom, téléphone, produit, montant ou date." />

      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
        <input
          type="search"
          autoFocus
          aria-label="Rechercher dans toute l’application"
          className={cx(inputCls, 'pl-10')}
          placeholder="Rechercher partout…"
          value={term}
          onChange={(event) => {
            setTerm(event.target.value);
            setExpanded([]);
          }}
        />
      </div>

      <p className="mt-2 text-[12px] text-slate-500" role="status">
        {!index
          ? 'Préparation de la recherche…'
          : ready
            ? `${results.length} résultat(s)`
            : 'Saisissez au moins deux caractères. Exemples : un nom, 0701, 22 000, 25/12/2026.'}
      </p>

      {index && ready && results.length === 0 ? (
        <Card className="mt-3">
          <EmptyState
            icon={<Search className="size-5" />}
            title="Rien ne correspond"
            description="Essayez un seul mot, ou une partie du nom ou du numéro."
          />
        </Card>
      ) : null}

      {groups.map(([kind, title]) => {
        const rows = results.filter((row) => row.kind === kind);
        if (rows.length === 0) return null;
        const all = expanded.includes(kind);
        return (
          <section key={kind} className="mt-5">
            <h2 className="text-[13px] font-semibold text-slate-600">
              {title} ({rows.length})
            </h2>
            <Card className="mt-2">
              <ul className="divide-y divide-slate-100">
                {(all ? rows : rows.slice(0, PER_GROUP)).map((row) => (
                  <li key={row.key}>
                    <button
                      type="button"
                      onClick={() => setOpen(row)}
                      className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left hover:bg-slate-50 pointer-coarse:min-h-11"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] font-semibold text-slate-800">
                          {row.title}
                        </span>
                        <span className="block truncate text-[12px] text-slate-500">
                          {row.subtitle}
                        </span>
                      </span>
                      {row.voided ? <Badge tone="slate">Annulé</Badge> : null}
                      {row.amount !== undefined ? (
                        <span
                          className={cx(
                            'shrink-0 text-[13px] font-medium tabular-nums text-slate-900',
                            row.voided && 'line-through',
                          )}
                        >
                          {formatMoney(row.amount)}
                        </span>
                      ) : null}
                    </button>
                  </li>
                ))}
              </ul>
              {!all && rows.length > PER_GROUP ? (
                <div className="border-t border-slate-100 p-2">
                  <Button
                    variant="outline"
                    className="w-full"
                    onClick={() => setExpanded((list) => [...list, kind])}
                  >
                    Tout afficher ({rows.length})
                  </Button>
                </div>
              ) : null}
            </Card>
          </section>
        );
      })}

      {open ? (
        <Modal open title={open.title} onClose={() => setOpen(null)} autoFocusField={false}>
          {open.voided ? <Badge tone="slate">Annulé</Badge> : null}
          <dl className="divide-y divide-slate-100 text-[13px]">
            {open.details.map(([label, value]) => (
              <div key={label} className="flex gap-3 py-2">
                <dt className="w-28 shrink-0 text-slate-500">{label}</dt>
                <dd className="min-w-0 flex-1 text-slate-800 [overflow-wrap:anywhere]">{value}</dd>
              </div>
            ))}
          </dl>
          {open.link ? (
            <Link to={open.link.to} className="mt-3 block">
              <Button className="w-full">{open.link.label}</Button>
            </Link>
          ) : null}
        </Modal>
      ) : null}
    </div>
  );
}
