import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('virtual:pwa-register', () => ({ registerSW: () => async () => undefined }));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('applyUpdate', () => {
  it('recharge quand même si la nouvelle version ne signale jamais qu’elle a pris la main', async () => {
    vi.useFakeTimers();
    const reload = vi.fn();
    vi.stubGlobal('window', { setTimeout, location: { reload } });
    vi.stubGlobal('navigator', { serviceWorker: {} });
    const { setupPwa, applyUpdate } = await import('../src/lib/pwa');
    setupPwa();

    await applyUpdate({ skipBackup: true });
    expect(reload).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(4000);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
