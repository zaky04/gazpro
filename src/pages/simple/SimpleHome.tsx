import { Link } from 'react-router-dom';
import { HandCoins, LockKeyhole, ShoppingCart, Truck } from 'lucide-react';
import { useAuth } from '../../lib/auth-context';
import { useCashBalance, useSettings } from '../../lib/hooks';
import { formatMoney } from '../../lib/format';
import { cx } from '../../lib/cx';
import type { Permission } from '../../lib/permissions';
import { BackupReminder } from '../../components/DashboardNotices';
import { SpeakButton } from '../../components/simple';
import { SetupPrompt } from '../../components/SetupPrompt';
import { spokenAmount } from '../../lib/speech';

/** Accueil du mode simple : au plus quatre grandes tuiles, selon les droits du compte. */
export function SimpleHomePage() {
  const { labels } = useSettings();
  const { can } = useAuth();
  const cash = useCashBalance();

  const tiles: { to: string; label: string; icon: typeof Truck; color: string; permission: Permission }[] = [
    { to: '/vente', label: labels.simpleSell, icon: ShoppingCart, color: 'tone-solid bg-brand-800', permission: 'sale.create' },
    { to: '/recevoir', label: labels.simpleReceive, icon: Truck, color: 'tone-solid bg-clay-700', permission: 'purchase.manage' },
    { to: '/encaisser', label: labels.simpleCollect, icon: HandCoins, color: 'tone-solid bg-emerald-800', permission: 'credit.use' },
    { to: '/fermer', label: labels.simpleClose, icon: LockKeyhole, color: 'tone-solid bg-slate-800', permission: 'cash.manage' },
  ];

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <SetupPrompt />

      {can('finance.view') ? (
        <div className="flex items-center justify-between gap-3 rounded-md border-2 border-slate-200 bg-surface px-4 py-3">
          <div>
            <p className="text-[14px] font-semibold text-slate-600">{labels.moneyAvailable}</p>
            <p className="figure text-[32px] font-bold leading-tight text-slate-900">{formatMoney(cash)}</p>
          </div>
          <SpeakButton text={`${labels.moneyAvailable} : ${spokenAmount(cash)}`} />
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-3">
        {tiles
          .filter((tile) => can(tile.permission))
          .map((tile) => {
            const Icon = tile.icon;
            return (
              <Link
                key={tile.to}
                to={tile.to}
                className={cx(
                  'flex min-h-40 flex-col items-center justify-center gap-3 rounded-lg p-3 text-center text-white active:opacity-80',
                  tile.color,
                )}
              >
                <Icon className="size-14" strokeWidth={1.6} />
                <span className="text-[19px] font-bold leading-tight">{tile.label}</span>
              </Link>
            );
          })}
      </div>

      <BackupReminder onlyUrgent />

      {can('finance.view') ? (
        <Link to="/tableau" className="block text-center text-[14px] font-semibold text-brand-800 underline">
          Voir les chiffres détaillés
        </Link>
      ) : null}
    </div>
  );
}
