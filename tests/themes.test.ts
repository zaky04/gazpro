import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { normalizeTheme, THEMES } from '../src/lib/theme';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const index = read('../src/index.css');
const themes = read('../src/themes.css');

function colors(css: string): Record<string, string> {
  return Object.fromEntries([...css.matchAll(/--color-([\w-]+):\s*(#[0-9a-f]{6});/g)].map((m) => [m[1], m[2]]));
}

function block(selector: string): Record<string, string> {
  const start = themes.indexOf(`${selector} {`);
  if (start < 0) return {};
  return colors(themes.slice(start, themes.indexOf('}', start)));
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe('thèmes', () => {
  it('un thème inconnu retombe sur Carnet', () => {
    expect(normalizeTheme(undefined)).toBe('carnet');
    expect(normalizeTheme('fluo')).toBe('carnet');
    expect(normalizeTheme('nuit')).toBe('nuit');
  });

  it.each(THEMES.map((theme) => theme.id))('%s : textes lisibles', (id) => {
    const page = { ...colors(index), ...(id === 'carnet' ? {} : block(`:root[data-theme='${id}']`)) };
    const solid = { ...page, ...(id === 'nuit' ? block(`:root[data-theme='nuit'] .tone-solid`) : {}) };
    const pairs: [string, string, string][] = [
      ['texte courant', page['slate-900'], page.surface],
      ['texte secondaire', page['slate-500'], page.surface],
      ['texte secondaire sur le fond', page['slate-500'], page.paper],
      ['accent', page['clay-700'], page.surface],
      ['badge marque', page['brand-800'], page['brand-50']],
      ['badge accent', page['clay-800'], page['clay-50']],
      ['bouton principal', '#ffffff', solid['brand-800']],
      ['tuile ocre', '#ffffff', solid['clay-700']],
      ['bouton ocre', '#ffffff', solid['clay-600']],
      ['rouge', page['red-600'], page.surface],
      ['rouge sur le fond', page['red-600'], page.paper],
      ['rouge sur teinte', page['red-600'], page['red-50']],
      ['rose sur teinte', page['rose-600'], page['rose-50']],
    ];
    for (const [name, text, background] of pairs) {
      expect(contrast(text, background), `${id} : ${name}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});
