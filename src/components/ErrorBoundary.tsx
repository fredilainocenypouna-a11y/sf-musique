import React, { Component, ReactNode } from 'react';
import { t as tr } from '../i18n';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
  onReset?: () => void;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

/**
 * Barrière d'erreur : empêche un écran blanc si un composant plante.
 * Affiche un message clair et un bouton pour recharger la vue.
 */
export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    // eslint-disable-next-line no-console
    console.error('[SF Musique] Erreur d\u2019affichage captur\u00e9e :', error, info?.componentStack);
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null });
    this.props.onReset?.();
  };

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) return this.props.fallback;
      return (
        <div className="flex flex-col items-center justify-center min-h-[40vh] gap-4 px-6 text-center">
          <div className="w-14 h-14 rounded-2xl bg-rose-100 dark:bg-rose-950/40 flex items-center justify-center">
            <span className="text-2xl" aria-hidden="true">⚠️</span>
          </div>
          <h2 className="text-base font-bold text-slate-900 dark:text-sf-text">
            {tr('Un élément ne s’est pas affiché correctement.')}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md">
            {tr('Tu peux réessayer ; si le problème persiste, recharge l’application.')}
          </p>
          {this.state.error && (
            <pre className="text-[10px] text-slate-400 dark:text-slate-500 max-w-md overflow-auto whitespace-pre-wrap break-words">
              {this.state.error.message}
            </pre>
          )}
          <div className="flex gap-2">
            <button
              onClick={this.handleReset}
              className="px-4 py-2 bg-gradient-to-r from-sf-accent-deep to-sf-accent text-white text-xs font-semibold rounded-xl cursor-pointer"
            >
              {tr('Réessayer')}
            </button>
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-2 bg-slate-100 dark:bg-sf-sunken border border-slate-200 dark:border-sf-border text-slate-700 dark:text-sf-text text-xs font-semibold rounded-xl cursor-pointer"
            >
              {tr('Recharger')}
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}