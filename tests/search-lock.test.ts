import { beforeEach, describe, expect, it, vi } from 'vitest';
import { matchesSearch } from '../src/lib/search';
import { idleExpired, recordActivity } from '../src/lib/idle-lock';

describe('recherche', () => {
  it('ignore les accents, la casse et l’ordre des mots', () => {
    expect(matchesSearch('beta 6 kg', 'Bêta', '6 kg')).toBe(true);
    expect(matchesSearch('6kg', 'Bêta', '6 kg')).toBe(false);
    expect(matchesSearch('KOUAME', 'Kouamé Aïcha')).toBe(true);
    expect(matchesSearch('aicha kouame', 'Kouamé Aïcha')).toBe(true);
    expect(matchesSearch('12 kg', 'Bêta', '6 kg')).toBe(false);
  });

  it('retrouve un téléphone avec ou sans espaces', () => {
    expect(matchesSearch('0701020304', 'Awa', '07 01 02 03 04')).toBe(true);
    expect(matchesSearch('07 01', 'Awa', '0701020304')).toBe(true);
    expect(matchesSearch('0999', 'Awa', '0701020304')).toBe(false);
  });
});

describe('délai de verrouillage', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    });
  });

  it('court même application fermée', () => {
    expect(idleExpired(5, 1_000_000)).toBe(false);
    recordActivity(1_000_000);
    expect(idleExpired(5, 1_000_000 + 4 * 60_000)).toBe(false);
    expect(idleExpired(5, 1_000_000 + 5 * 60_000)).toBe(true);
    expect(idleExpired(0, 1_000_000 + 60 * 60_000)).toBe(false);
  });
});
