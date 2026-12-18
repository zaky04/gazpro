import { describe, expect, it } from 'vitest';
import { backupStatus } from '../src/lib/backup-status';
import { adviseStorage, formatBytes } from '../src/lib/storage';

const now = Date.parse('2026-12-18T12:00:00Z');
const ago = (days: number) => new Date(now - days * 86_400_000).toISOString();

describe('H1 : niveau du rappel de sauvegarde', () => {
  it('reste silencieux avant le délai, ou si désactivé', () => {
    expect(backupStatus({ reminderDays: 7, lastBackupAt: ago(3), changesSince: 50, now }).level).toBe('ok');
    expect(backupStatus({ reminderDays: 0, lastBackupAt: '', changesSince: 50, now }).level).toBe('ok');
  });

  it('rappelle simplement après le délai', () => {
    expect(backupStatus({ reminderDays: 7, lastBackupAt: ago(8), changesSince: 10, now }).level).toBe('due');
  });

  it('devient urgent après le double du délai (14 jours au moins) avec du travail non couvert', () => {
    expect(backupStatus({ reminderDays: 7, lastBackupAt: ago(13), changesSince: 10, now }).level).toBe('due');
    expect(backupStatus({ reminderDays: 7, lastBackupAt: ago(14), changesSince: 10, now }).level).toBe('urgent');
    expect(backupStatus({ reminderDays: 30, lastBackupAt: ago(45), changesSince: 10, now }).level).toBe('due');
    expect(backupStatus({ reminderDays: 30, lastBackupAt: ago(60), changesSince: 10, now }).level).toBe('urgent');
  });

  it('jamais sauvegardé : urgent dès qu’il y a des opérations, simple rappel sinon', () => {
    expect(backupStatus({ reminderDays: 7, lastBackupAt: '', changesSince: 1, now }).level).toBe('urgent');
    expect(backupStatus({ reminderDays: 7, lastBackupAt: '', changesSince: 0, now }).level).toBe('due');
  });

  it('pas d’urgence si rien n’a changé depuis la dernière copie', () => {
    expect(backupStatus({ reminderDays: 7, lastBackupAt: ago(90), changesSince: 0, now }).level).toBe('due');
  });
});

describe('H1 : conseils sur le stockage', () => {
  it('signale un quota presque atteint avant toute autre info', () => {
    expect(adviseStorage({ persisted: false, usage: 96, quota: 100 }).level).toBe('critical');
    expect(adviseStorage({ persisted: true, usage: 85, quota: 100 }).level).toBe('warning');
  });

  it('informe quand le stockage n’est pas protégé, sans alarmer', () => {
    expect(adviseStorage({ persisted: false, usage: 1, quota: 100 }).level).toBe('info');
  });

  it('reste muet quand tout va bien ou quand le navigateur ne répond pas', () => {
    expect(adviseStorage({ persisted: true, usage: 10, quota: 100 }).level).toBe('ok');
    expect(adviseStorage({ persisted: null, usage: null, quota: null }).level).toBe('ok');
  });

  it('formate les tailles', () => {
    expect(formatBytes(2048)).toBe('2 Ko');
    expect(formatBytes(54 * 1024 ** 2)).toBe('54 Mo');
  });
});
