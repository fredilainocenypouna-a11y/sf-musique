import React from 'react';
import { useLang, t } from '../i18n';
import { X, Sparkles, ExternalLink, Image } from 'lucide-react';

interface StoreAssetsModalProps {
  onClose: () => void;
}

export const StoreAssetsModal: React.FC<StoreAssetsModalProps> = ({ onClose }) => {
  const lang = useLang();

  const assets = [
    { title: t("Affiche principale (1440x2160)"), path: '/assets/store/affiche_1440x2160.png', dim: '1440 × 2160' },
    { title: t("Affiche standard (720x1080)"), path: '/assets/store/affiche_720x1080.png', dim: '720 × 1080' },
    { title: t("Zone 1x1 Haute Définition"), path: '/assets/store/zone_1x1_2160x2160.png', dim: '2160 × 2160' },
    { title: t("Zone 1x1 Carrée (1080x1080)"), path: '/assets/store/zone_1x1_1080x1080.png', dim: '1080 × 1080' },
    { title: t("Icône d'application (300x300)"), path: '/assets/store/icone_300x300.png', dim: '300 × 300' },
    { title: t("Icône Store moyenne (150x150)"), path: '/assets/store/icone_150x150.png', dim: '150 × 150' },
    { title: t("Petite icône (71x71)"), path: '/assets/store/icone_71x71.png', dim: '71 × 71' },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-sf-sunken border border-slate-200 dark:border-sf-border rounded-3xl p-6 max-w-4xl w-full max-h-[85vh] flex flex-col shadow-2xl text-slate-900 dark:text-sf-text animate-in fade-in">
        <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-sf-border shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-sf-accent/15 text-sf-accent-2">
              <Image className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {t("Visuels officiels du Store (3.0.0)")}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t("Logos, affiches et icônes officielles SF Musique intégrées")}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-white rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto py-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {assets.map((item, idx) => (
            <div
              key={idx}
              className="bg-slate-50 dark:bg-sf-bg border border-slate-200 dark:border-slate-800 rounded-2xl p-3 flex flex-col justify-between"
            >
              <div className="aspect-video w-full rounded-xl bg-slate-800 overflow-hidden mb-2 relative flex items-center justify-center">
                <img
                  src={item.path}
                  alt={item.title}
                  className="w-full h-full object-contain"
                  onError={(e) => {
                    (e.currentTarget as HTMLElement).style.display = 'none';
                  }}
                />
              </div>
              <div>
                <h4 className="text-xs font-bold text-slate-900 dark:text-white truncate">{item.title}</h4>
                <p className="text-[10px] text-slate-500 font-mono mt-0.5">{item.dim}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="pt-3 border-t border-slate-200 dark:border-sf-border flex justify-end shrink-0">
          <button
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl bg-sf-accent hover:bg-sf-accent-deep text-white font-semibold text-sm transition-colors"
          >
            {t("Fermer")}
          </button>
        </div>
      </div>
    </div>
  );
};
