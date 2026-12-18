import { describe, expect, it } from 'vitest';
import { describeDbError, hasRecentBackup } from '../src/lib/dbstatus';

describe('M6 : erreurs d’ouverture de la base', () => {
  it('reconnaît une base plus récente que le code (VersionError)', () => {
    const info = describeDbError(Object.assign(new Error('x'), { name: 'VersionError' }));
    expect(info.title).toMatch(/trop ancienne/);
    expect(info.hint).toMatch(/intactes/);
  });

  it('suit la cause interne enveloppée par Dexie', () => {
    const inner = Object.assign(new Error('quota'), { name: 'QuotaExceededError' });
    const outer = Object.assign(new Error('open failed'), { name: 'OpenFailedError', inner });
    expect(describeDbError(outer).title).toMatch(/plein/);
  });

  it('distingue navigation privée, API absente, échec de migration et cas inconnu', () => {
    expect(describeDbError(Object.assign(new Error('a'), { name: 'SecurityError' })).title).toMatch(/bloque/);
    expect(describeDbError(Object.assign(new Error('a'), { name: 'MissingAPIError' })).title).toMatch(/ne permet pas/);
    const upgrade = describeDbError(Object.assign(new Error('a'), { name: 'UpgradeError' }));
    expect(upgrade.title).toMatch(/mise à jour de la base/);
    expect(upgrade.hint).toMatch(/pas été modifiées/);
    expect(describeDbError('bizarre').title).toMatch(/ne s’ouvre pas/);
  });

  it('conserve toujours le détail technique', () => {
    expect(describeDbError(new Error('boom')).detail).toContain('boom');
  });
});

describe('H4 : copie de sécurité avant mise à jour', () => {
  const now = new Date('2026-12-18T12:00:00Z').getTime();

  it('exige une copie sans sauvegarde connue ou trop ancienne', () => {
    expect(hasRecentBackup(undefined, now)).toBe(false);
    expect(hasRecentBackup('', now)).toBe(false);
    expect(hasRecentBackup('2026-12-18T09:00:00Z', now)).toBe(false);
    expect(hasRecentBackup('pas une date', now)).toBe(false);
  });

  it('se contente d’une sauvegarde de moins de deux heures', () => {
    expect(hasRecentBackup('2026-12-18T11:00:00Z', now)).toBe(true);
    expect(hasRecentBackup('2026-12-18T10:00:01Z', now)).toBe(true);
  });

  it('ignore une date dans le futur (horloge déréglée)', () => {
    expect(hasRecentBackup('2026-12-19T12:00:00Z', now)).toBe(false);
  });
});
