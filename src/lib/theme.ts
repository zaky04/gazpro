import { db } from '../db/db';

/**
 * Thèmes d'affichage. Chaque compte choisit le sien (`User.theme`) ; l'appareil garde le
 * dernier utilisé pour l'écran de connexion. Les couleurs sont dans `themes.css`.
 */
export const THEMES = [
  { id: 'carnet', name: 'Carnet', hint: 'Le registre de comptoir, par défaut', page: '#f1eee7', surface: '#fdfbf6', bar: '#16262a', accent: '#b9762e' },
  { id: 'nuit', name: 'Nuit', hint: 'Sombre, pour le soir', page: '#12171a', surface: '#1c2327', bar: '#0b1114', accent: '#d9a05b' },
  { id: 'soleil', name: 'Plein soleil', hint: 'Contraste maximal, dehors', page: '#ffffff', surface: '#ffffff', bar: '#000000', accent: '#b34700' },
  { id: 'lagune', name: 'Lagune', hint: 'Bleu et blanc, net', page: '#eef4f8', surface: '#ffffff', bar: '#08283f', accent: '#0f766e' },
  { id: 'palmeraie', name: 'Palmeraie', hint: 'Vert, calme', page: '#f0f3ea', surface: '#fcfdf8', bar: '#102015', accent: '#a86b12' },
  { id: 'laterite', name: 'Latérite', hint: 'Terre rouge et ocre', page: '#f6ede6', surface: '#fffaf6', bar: '#30130c', accent: '#b8552e' },
  { id: 'flamme', name: 'Flamme', hint: 'Bleu butane et orange, sombre', page: '#0a0f1f', surface: '#121a30', bar: '#070b18', accent: '#ff9d3c' },
  { id: 'neon', name: 'Néon', hint: 'Noir, cyan et rose', page: '#08080d', surface: '#12121b', bar: '#040406', accent: '#ff6bc9' },
  { id: 'aurore', name: 'Aurore', hint: 'Violet et menthe, sombre', page: '#0f0b1d', surface: '#191331', bar: '#0b0816', accent: '#45dcb9' },
  { id: 'beton', name: 'Béton', hint: 'Gris urbain et citron vert', page: '#e9e9e6', surface: '#fbfbf9', bar: '#0b0d0e', accent: '#a4c81c' },
  { id: 'pagne', name: 'Pagne', hint: 'Indigo et safran', page: '#f1effa', surface: '#fefdff', bar: '#17133d', accent: '#f5a00c' },
  { id: 'hibiscus', name: 'Hibiscus', hint: 'Prune vive et menthe', page: '#fbf0f6', surface: '#fffbfd', bar: '#33072a', accent: '#12a67e' },
] as const;

export type ThemeId = (typeof THEMES)[number]['id'];

const DEVICE_KEY = 'gazpro.theme';

export function normalizeTheme(value: unknown): ThemeId {
  return THEMES.find((theme) => theme.id === value)?.id ?? 'carnet';
}

export function readDeviceTheme(): ThemeId {
  try {
    return normalizeTheme(localStorage.getItem(DEVICE_KEY));
  } catch {
    return 'carnet';
  }
}

export function applyTheme(value: unknown): void {
  const theme = THEMES.find((row) => row.id === normalizeTheme(value))!;
  document.documentElement.dataset.theme = theme.id;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.bar);
  try {
    localStorage.setItem(DEVICE_KEY, theme.id);
  } catch {
    // Stockage indisponible : le thème vaut pour cette ouverture seulement.
  }
}

/** Préférence d'affichage personnelle : aucun droit n'est requis pour changer la sienne. */
export async function saveUserTheme(userId: number, theme: ThemeId): Promise<void> {
  await db.users.update(userId, { theme });
}
