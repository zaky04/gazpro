/**
 * Le bouton « retour » du téléphone ferme la fenêtre ouverte au lieu de quitter la page.
 *
 * Tant qu'au moins une fenêtre est ouverte, une entrée « garde » (même adresse) est ajoutée à
 * l'historique. Un retour la consomme : la fenêtre du dessus reçoit une demande de fermeture (avec
 * sa confirmation si une saisie est en cours), puis la garde est reposée s'il reste une fenêtre.
 */

const FLAG = 'gazproGuard';

type HistoryLike = Pick<History, 'state' | 'pushState' | 'back'>;

export interface BackCloseEnv {
  history: HistoryLike;
  onPopState: (listener: (state: unknown) => void) => void;
  /** Différé : laisse finir une navigation ou le remplacement d'une fenêtre par une autre. */
  later: (task: () => void, delay: number) => void;
  /** Fait enregistrer le champ en cours avant la fermeture. */
  blur: () => void;
}

const isGuard = (state: unknown) => Boolean((state as Record<string, unknown> | null)?.[FLAG]);

export function createBackClose(env: BackCloseEnv) {
  const stack: (() => void)[] = [];
  /** La page courante de l'historique est la garde. */
  let onGuard = false;
  /** Un retour déclenché par nous-mêmes est en cours : son évènement est à ignorer. */
  let leaving = false;

  function sync() {
    if (leaving) return;
    const guarded = isGuard(env.history.state);
    if (stack.length > 0 && !guarded) {
      env.history.pushState({ ...(env.history.state as object | null), [FLAG]: true }, '');
      onGuard = true;
    } else if (stack.length === 0 && guarded) {
      onGuard = false;
      leaving = true;
      env.history.back();
    } else {
      onGuard = guarded;
    }
  }

  env.onPopState((state) => {
    if (leaving) {
      leaving = false;
      onGuard = isGuard(state);
      env.later(sync, 0);
      return;
    }
    const left = onGuard && !isGuard(state);
    onGuard = isGuard(state);
    if (left && stack.length > 0) {
      env.blur();
      stack[stack.length - 1]();
      env.later(sync, 120);
    } else if (onGuard && stack.length === 0) {
      // Garde restée derrière une navigation faite depuis une fenêtre : on ne s'y arrête pas.
      env.history.back();
    }
  });

  // Page rechargée avec une fenêtre ouverte : la garde restée dans l'historique est retirée.
  if (isGuard(env.history.state)) {
    leaving = true;
    env.history.back();
  }

  return {
    /** Inscrit une fenêtre ; renvoie la fonction à appeler quand elle disparaît. */
    register(requestClose: () => void): () => void {
      stack.push(requestClose);
      env.later(sync, 0);
      return () => {
        const index = stack.lastIndexOf(requestClose);
        if (index >= 0) stack.splice(index, 1);
        env.later(sync, 0);
      };
    },
    onGuard: () => isGuard(env.history.state),
  };
}

let shared: ReturnType<typeof createBackClose> | undefined;

export function backClose() {
  shared ??= createBackClose({
    history: window.history,
    // Capture : avant que le routeur ne change l'écran.
    onPopState: (listener) => window.addEventListener('popstate', (event) => listener(event.state), true),
    later: (task, delay) => void window.setTimeout(task, delay),
    blur: () => (document.activeElement as HTMLElement | null)?.blur(),
  });
  return shared;
}
