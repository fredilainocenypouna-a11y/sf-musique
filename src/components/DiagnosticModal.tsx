import React, { useState, useEffect } from 'react';
import { generateDiagnosticReport } from '../services/diagnostic';
import { usePlayer } from '../context/PlayerContext';
import { useLang, t } from '../i18n';
import { X, Activity, Copy, Download, Check, ShieldCheck } from 'lucide-react';

interface DiagnosticModalProps {
  onClose: () => void;
}

export const DiagnosticModal: React.FC<DiagnosticModalProps> = ({ onClose }) => {
  const lang = useLang();
  const { settings } = usePlayer();
  const [reportText, setReportText] = useState(t("Génération du rapport en cours…"));
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    generateDiagnosticReport(settings).then(setReportText);
  }, [settings]);

  const handleCopy = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(reportText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleDownload = () => {
    const blob = new Blob([reportText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sf-musique-diagnostic-${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-sf-sunken border border-slate-200 dark:border-sf-border rounded-3xl p-6 max-w-2xl w-full max-h-[85vh] flex flex-col shadow-2xl text-slate-900 dark:text-sf-text animate-in fade-in">
        {/* En-tête */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-sf-border shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-sf-accent/15 text-sf-accent-2">
              <Activity className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {t("Rapport de diagnostic (Module N)")}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t("État du système, stockage et réglages (sans clés API privées)")}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-white rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Note de confidentialité */}
        <div className="my-3 p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2 shrink-0">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{t("Aucun envoi automatique. Vous décidez si vous souhaitez copier ou partager ce rapport.")}</span>
        </div>

        {/* Zone de texte du rapport */}
        <div className="flex-1 overflow-y-auto my-2 p-4 rounded-2xl bg-slate-950 font-mono text-xs text-slate-300 leading-relaxed border border-slate-800 select-text whitespace-pre-wrap">
          {reportText}
        </div>

        {/* Actions */}
        <div className="pt-3 border-t border-slate-200 dark:border-sf-border flex items-center justify-between shrink-0">
          <button
            onClick={handleDownload}
            className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold flex items-center gap-1.5 transition-colors"
          >
            <Download className="w-4 h-4" />
            {t("Télécharger le fichier .txt")}
          </button>

          <div className="flex gap-2">
            <button
              onClick={handleCopy}
              className="px-4 py-2 rounded-xl bg-sf-accent hover:bg-sf-accent-deep text-white text-xs font-bold flex items-center gap-1.5 transition-colors shadow-md"
            >
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {copied ? t("Copié !") : t("Copier le rapport")}
            </button>
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-slate-300 text-xs font-medium transition-colors"
            >
              {t("Fermer")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
