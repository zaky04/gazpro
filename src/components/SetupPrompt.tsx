import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { Wand2 } from 'lucide-react';
import { db } from '../db/db';
import { useAuth } from '../lib/auth-context';

/** Sur un magasin sans produit : une grosse porte d'entrée vers la mise en service guidée. */
export function SetupPrompt() {
  const { can } = useAuth();
  const products = useLiveQuery(() => db.products.count(), []);
  if (products !== 0 || !can('catalog.manage')) return null;
  return (
    <Link
      to="/demarrage"
      className="mb-4 flex min-h-20 items-center gap-4 rounded-lg tone-solid bg-clay-700 p-4 text-white active:opacity-80"
    >
      <Wand2 className="size-10 shrink-0" />
      <span className="text-[19px] font-bold leading-tight">Préparer mon magasin</span>
    </Link>
  );
}
