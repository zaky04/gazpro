import { describe, expect, it, vi } from 'vitest';
import { createBackClose } from '../src/lib/back-close';

/** Historique factice : la traversée est asynchrone, comme dans un navigateur. */
function setup(entries: unknown[] = [null, null]) {
  let index = entries.length - 1;
  let listener: (state: unknown) => void = () => undefined;
  const tasks: (() => void)[] = [];
  const blur = vi.fn();
  const history = {
    get state() {
      return entries[index];
    },
    pushState(state: unknown) {
      entries.splice(index + 1, entries.length, state);
      index += 1;
    },
    back() {
      tasks.push(() => {
        index -= 1;
        listener(entries[index]);
      });
    },
  };
  const manager = createBackClose({
    history,
    onPopState: (l) => (listener = l),
    later: (task) => tasks.push(task),
    blur,
  });
  const run = () => {
    while (tasks.length) tasks.shift()!();
  };
  const userBack = () => {
    history.back();
    run();
  };
  const navigate = () => history.pushState(null);
  return { manager, run, userBack, navigate, blur, position: () => index };
}

describe('retour du téléphone', () => {
  it('ferme la fenêtre du dessus sans quitter la page', () => {
    const t = setup();
    const close = vi.fn(() => off());
    const off = t.manager.register(close);
    t.run();
    expect(t.position()).toBe(2);
    t.userBack();
    expect(close).toHaveBeenCalledTimes(1);
    expect(t.blur).toHaveBeenCalled();
    expect(t.position()).toBe(1);
  });

  it('repose la garde si la fermeture est refusée', () => {
    const t = setup();
    const close = vi.fn();
    t.manager.register(close);
    t.run();
    t.userBack();
    t.userBack();
    expect(close).toHaveBeenCalledTimes(2);
    expect(t.position()).toBe(2);
  });

  it('ne ferme qu’une fenêtre à la fois', () => {
    const t = setup();
    const first = vi.fn();
    const second = vi.fn(() => off());
    t.manager.register(first);
    const off = t.manager.register(second);
    t.run();
    t.userBack();
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
    expect(t.position()).toBe(2);
  });

  it('retire la garde quand la fenêtre est fermée par un bouton', () => {
    const t = setup();
    const off = t.manager.register(vi.fn());
    t.run();
    off();
    t.run();
    expect(t.position()).toBe(1);
  });

  it('saute la garde laissée derrière une navigation', () => {
    const t = setup();
    const off = t.manager.register(vi.fn());
    t.run();
    t.navigate();
    off();
    t.run();
    expect(t.position()).toBe(3);
    t.userBack();
    expect(t.position()).toBe(1);
  });

  it('retire au démarrage la garde restée après un rechargement', () => {
    const t = setup([null, null, { gazproGuard: true }]);
    t.run();
    expect(t.position()).toBe(1);
  });
});
