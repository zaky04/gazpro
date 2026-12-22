import { useSettings } from '../lib/hooks';
import { useAuth } from '../lib/auth-context';
import { permissionGroups, REQUIRES, type Permission } from '../lib/permissions';
import { Badge } from './ui';

/** Coche/décoche un droit en tenant ses dépendances cohérentes. */
export function togglePermission(list: Permission[], key: Permission, checked: boolean): Permission[] {
  const next = new Set(list);
  if (checked) {
    let current: Permission | undefined = key;
    while (current) {
      next.add(current);
      current = REQUIRES[current];
    }
  } else {
    const remove = (permission: Permission) => {
      next.delete(permission);
      for (const [child, parent] of Object.entries(REQUIRES)) {
        if (parent === permission) remove(child as Permission);
      }
    };
    remove(key);
  }
  return [...next];
}

/** Liste des droits à cocher. Un droit que l'on n'a pas soi-même ne se donne ni ne se retire. */
export function PermissionChecklist({
  value,
  onChange,
  compareWith,
}: {
  value: Permission[];
  onChange: (next: Permission[]) => void;
  /** Droits du niveau ou du profil : les écarts sont signalés. */
  compareWith?: Permission[];
}) {
  const settings = useSettings();
  const { can, isRole } = useAuth();
  const allowed = (key: Permission) => isRole('admin') || can(key);
  return (
    <div className="space-y-3">
      {permissionGroups(settings.labels).map((group) => (
        <fieldset key={group.title} className="rounded-md border border-slate-200 px-3.5 py-2.5">
          <legend className="px-1 text-[12px] font-semibold uppercase tracking-[0.06em] text-slate-500">
            {group.title}
          </legend>
          {group.items.map((item) => {
            const checked = value.includes(item.key);
            const diff = compareWith ? checked !== compareWith.includes(item.key) : false;
            return (
              <label key={item.key} className="flex cursor-pointer items-center gap-2.5 py-1">
                <input
                  type="checkbox"
                  className="size-4 shrink-0 rounded border-slate-300 text-brand-700"
                  checked={checked}
                  disabled={!allowed(item.key)}
                  onChange={(event) =>
                    onChange(togglePermission(value, item.key, event.target.checked))
                  }
                />
                <span className="min-w-0 flex-1 text-[13px] text-slate-700">{item.label}</span>
                {diff ? (
                  <Badge tone={checked ? 'blue' : 'amber'}>{checked ? 'Ajouté' : 'Retiré'}</Badge>
                ) : item.sensitive ? (
                  <span className="text-[12px] text-slate-500">sensible</span>
                ) : null}
              </label>
            );
          })}
        </fieldset>
      ))}
    </div>
  );
}
