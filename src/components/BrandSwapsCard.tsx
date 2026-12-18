import { useLiveQuery } from 'dexie-react-hooks';
import { Repeat } from 'lucide-react';
import { closeBrandSwap, loadBrandSwaps } from '../db/db';
import { useAuth } from '../lib/auth-context';
import { useSettings } from '../lib/hooks';
import { formatDate } from '../lib/format';
import { Badge, Button, Card, CardHeader } from './ui';
import { askDialog } from './Dialog';
import { useToast } from './Toast';

/**
 * Clients ayant changé de marque lors d'un échange (aucune dette d'argent) : à rétablir
 * au prochain rechargement. Le rétablissement se fait tout seul à la vente suivante ;
 * « Clôturer » sert aux cas réglés autrement.
 */
export function BrandSwapsCard() {
  const settings = useSettings();
  const { user, can } = useAuth();
  const { show } = useToast();
  const rows = useLiveQuery(async () => loadBrandSwaps(), [], []);

  if (rows.length === 0) return null;
  const totalOpen = rows.reduce((sum, row) => sum + row.open, 0);

  async function close(id: number) {
    const reason = await askDialog({
      title: `Clôturer l’${settings.labels.exchange.toLowerCase()} de ${settings.labels.brand.toLowerCase()}`,
      message: 'À utiliser si le client a été rétabli sans passer par une vente, ou si l’écart est abandonné.',
      label: 'Motif',
      hint: 'Ex. rétabli en main propre',
      minLength: 3,
      confirmLabel: 'Clôturer',
    });
    if (reason === null) return;
    try {
      await closeBrandSwap(id, { reason, closedBy: user?.name, actorRole: user?.role });
      show('Écart clôturé.');
    } catch (error) {
      show(error instanceof Error ? error.message : 'Clôture impossible.', 'error');
    }
  }

  return (
    <Card className="mt-4">
      <CardHeader
        title={`${settings.labels.exchange}s de ${settings.labels.brand.toLowerCase()} à rétablir`}
        subtitle={`${totalOpen} ${settings.labels.bottle.toLowerCase()}(s) · aucune dette d’argent : redonnez au client sa ${settings.labels.brand.toLowerCase()} d’origine au prochain rechargement`}
        action={<Repeat className="size-4 text-slate-300" />}
      />
      <ul className="divide-y divide-slate-100 px-4 pb-2 sm:px-5">
        {rows.map((row) => (
          <li key={row.id} className="flex flex-wrap items-center gap-3 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-[12.5px] font-semibold text-slate-800">{row.customerLabel}</p>
              <p className="text-[10.5px] text-slate-500">
                A rapporté <strong>{row.receivedLabel}</strong>, a reçu <strong>{row.givenLabel}</strong> ·{' '}
                {formatDate(row.date)}
              </p>
            </div>
            <Badge tone="amber">
              {row.open} à rétablir{row.settledQty > 0 ? ` (${row.settledQty}/${row.qty} déjà)` : ''}
            </Badge>
            {can('customer.manage') ? (
              <Button variant="ghost" size="sm" onClick={() => close(row.id!)}>
                Clôturer
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </Card>
  );
}
