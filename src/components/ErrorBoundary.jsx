import React from 'react';
import { AlertTriangle, RefreshCw, Home, ChevronDown } from 'lucide-react';
import { registraErrore } from '../utils/registroErrori';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null, showDetails: false };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    registraErrore(error, { origine: 'schermata', dettagli: errorInfo?.componentStack || '' });
    console.error('ErrorBoundary caught error:', error, errorInfo);
    this.setState({ errorInfo });
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null, errorInfo: null, showDetails: false });
    if (this.props.onReset) this.props.onReset();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[50vh] flex items-center justify-center p-4">
          <div className="bg-zinc-900 border border-red-500/30 rounded-3xl p-6 w-full max-w-lg space-y-4 shadow-2xl text-center animate-in fade-in duration-200">
            <div className="w-14 h-14 rounded-2xl bg-red-500/10 border border-red-500/20 text-red-400 mx-auto flex items-center justify-center">
              <AlertTriangle className="w-7 h-7" />
            </div>

            <div className="space-y-1">
              <h3 className="text-xl font-bold text-white">Qualcosa è andato storto</h3>
              <p className="text-xs text-zinc-400">
                Si è verificato un problema imprevisto durante la visualizzazione di questa schermata. I tuoi dati su Supabase sono al sicuro.
              </p>
            </div>

            {this.state.error && (
              <div className="text-left bg-zinc-950 border border-zinc-800 rounded-xl p-3 text-xs">
                <p className="font-mono text-red-400 break-words font-semibold">
                  {this.state.error.toString()}
                </p>
                {this.state.errorInfo && (
                  <div className="mt-2 pt-2 border-t border-zinc-800/80">
                    <button
                      type="button"
                      onClick={() => this.setState({ showDetails: !this.state.showDetails })}
                      className="text-[11px] text-zinc-500 hover:text-zinc-300 flex items-center gap-1"
                    >
                      <ChevronDown className={`w-3.5 h-3.5 transition ${this.state.showDetails ? 'rotate-180' : ''}`} />
                      {this.state.showDetails ? 'Nascondi stack traccia' : 'Mostra dettagli tecnici'}
                    </button>
                    {this.state.showDetails && (
                      <pre className="mt-2 text-[10px] text-zinc-500 font-mono overflow-x-auto max-h-36 whitespace-pre-wrap">
                        {this.state.errorInfo.componentStack}
                      </pre>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2 pt-2">
              <button
                type="button"
                onClick={this.handleReset}
                className="flex-1 py-3 bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs rounded-xl flex items-center justify-center gap-1.5 shadow-lg shadow-blue-600/20 transition"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Riprova schermata
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="py-3 px-4 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-semibold text-xs rounded-xl transition"
              >
                Ricarica app
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
