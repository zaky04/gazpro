import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface Props {
  children: ReactNode;
  /** `page` : erreur dans une page, le menu reste utilisable ; `app` : plein écran. */
  scope?: 'app' | 'page';
  /** Change de valeur (ex. navigation) pour réarmer la frontière. */
  resetKey?: string;
}

interface State {
  error: Error | null;
}

/**
 * S10 : une erreur de rendu (ou un chunk introuvable après une mise à jour)
 * n'affiche plus un écran blanc. Les données IndexedDB ne sont jamais touchées.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Erreur d’affichage :', error, info.componentStack);
  }

  componentDidUpdate(previous: Props) {
    if (this.state.error && previous.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  render() {
    if (!this.state.error) return this.props.children;
    const fullScreen = this.props.scope !== 'page';
    return (
      <div
        role="alert"
        className={
          fullScreen
            ? 'grid min-h-dvh place-items-center bg-paper px-5'
            : 'grid min-h-[55vh] place-items-center px-2'
        }
      >
        <div className="w-full max-w-md rounded-[6px] border border-slate-200 border-t-2 border-t-clay-500 bg-surface p-6">
          <span className="grid size-9 place-items-center rounded-[4px] border border-clay-200 bg-clay-50 text-clay-700">
            <AlertTriangle className="size-4.5" />
          </span>
          <h1 className="mt-3 font-serif text-[21px] font-medium leading-tight text-slate-900">
            Un problème d’affichage est survenu
          </h1>
          <p className="mt-2 text-[13px] leading-relaxed text-slate-600">
            Vos données sont intactes : rien n’a été modifié. Rechargez la page pour continuer. Si
            le problème revient, exportez une sauvegarde depuis Paramètres puis contactez le support.
          </p>
          <p className="mt-3 break-words rounded-[4px] bg-slate-100 px-3 py-2 font-mono text-[12px] text-slate-500">
            {this.state.error.message || 'Erreur inconnue'}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-[4px] tone-solid bg-brand-800 px-4 py-2.5 text-[13px] font-semibold text-white hover:bg-brand-900"
          >
            <RefreshCw className="size-4" /> Recharger
          </button>
        </div>
      </div>
    );
  }
}
