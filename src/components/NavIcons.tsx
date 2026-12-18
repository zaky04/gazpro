import type { ReactNode } from 'react';

/**
 * Icônes de navigation dessinées pour le dépôt : angles francs, trait de 1,5 px,
 * mêmes proportions que le logo. Grille 24 × 24, couleur héritée (`currentColor`).
 */
export type NavIconProps = { className?: string };

function base(children: ReactNode, className?: string, strokeWidth = 1.5) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="butt"
      strokeLinejoin="miter"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export const IconHome = ({ className }: NavIconProps) =>
  base(<path d="M4 4h7v9H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 15h7v5H4z" />, className);

export const IconSale = ({ className }: NavIconProps) =>
  base(<path d="M6 3h12v18l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5L6 21zM9 8h6M9 12h6" />, className);

export const IconRound = ({ className }: NavIconProps) =>
  base(
    <>
      <path d="M2.5 6.5H13v10H2.5zM13 10h4.2l3.3 3.3v3.2H13" />
      <circle cx="7" cy="17.5" r="1.8" />
      <circle cx="16.5" cy="17.5" r="1.8" />
    </>,
    className,
  );

export const IconCustomers = ({ className }: NavIconProps) =>
  base(
    <>
      <circle cx="12" cy="8" r="3.2" />
      <path d="M5 20v-2.5a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4V20z" />
    </>,
    className,
  );

export const IconStock = ({ className }: NavIconProps) =>
  base(
    <path d="M9.5 7V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v2M7.5 12c0-2.8 2-5 4.5-5s4.5 2.2 4.5 5v7.5h-9zM7.5 14h9" />,
    className,
  );

export const IconWarehouse = ({ className }: NavIconProps) =>
  base(<path d="M3 10l9-5 9 5v10H3zM8 20v-6h8v6" />, className);

export const IconCount = ({ className }: NavIconProps) =>
  base(<path d="M6 4h12v17H6zM9 3h6v3H9zM9 13l2 2 4-4" />, className);

export const IconPurchase = ({ className }: NavIconProps) =>
  base(<path d="M4 8l8-4 8 4v9l-8 4-8-4zM4 8l8 4 8-4M12 12v9" />, className);

export const IconAnalytics = ({ className }: NavIconProps) =>
  base(<path d="M3 20h18M6 20v-7M11 20V6M16 20v-9M21 20v-5" />, className, 2);

export const IconResults = ({ className }: NavIconProps) =>
  base(<path d="M12 3v18M4 7h16M4 7l-2 7h6zM20 7l-2 7h6zM8 21h8" />, className);

export const IconLedger = ({ className }: NavIconProps) =>
  base(<path d="M4 5h16v14H4zM4 9.5h16M9.5 9.5V19M4 14.2h16" />, className);

export const IconTeam = ({ className }: NavIconProps) =>
  base(
    <>
      <circle cx="7.5" cy="7.5" r="2.5" />
      <circle cx="16.5" cy="16.5" r="2.5" />
      <path d="M18 5.5L6 18.5" />
    </>,
    className,
  );

export const IconSettings = ({ className }: NavIconProps) =>
  base(
    <>
      <path d="M4 8h10M18 8h2M4 16h2M10 16h10" />
      <rect x="14" y="6" width="4" height="4" />
      <rect x="6" y="14" width="4" height="4" />
    </>,
    className,
  );

export const IconMore = ({ className }: NavIconProps) => (
  <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
    <rect x="4" y="10.5" width="3" height="3" />
    <rect x="10.5" y="10.5" width="3" height="3" />
    <rect x="17" y="10.5" width="3" height="3" />
  </svg>
);
