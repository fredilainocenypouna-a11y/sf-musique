import React from 'react';
import { useLang, t } from '../i18n';
import { X, ShieldCheck, Lock, Globe, Mic, ServerOff, Database } from 'lucide-react';

interface PolicyModalProps {
  onClose: () => void;
}

export const PolicyModal: React.FC<PolicyModalProps> = ({ onClose }) => {
  const lang = useLang();

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-sf-sunken border border-slate-200 dark:border-sf-border rounded-3xl p-6 max-w-2xl w-full max-h-[85vh] flex flex-col shadow-2xl text-slate-900 dark:text-sf-text animate-in fade-in">
        {/* En-tête */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-sf-border shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-emerald-500/15 text-emerald-400">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {t("Politique de confidentialité & Cadre légal")}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t("SF Musique 3.0 — ce qui reste chez toi, et ce qui passe par Internet")}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-white rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Contenu */}
        <div className="flex-1 overflow-y-auto py-5 space-y-4 text-sm text-slate-600 dark:text-slate-300 leading-relaxed pr-2">
          <div className="flex items-start gap-3.5 p-4 rounded-2xl bg-slate-50 dark:bg-sf-bg border border-slate-200 dark:border-sf-border">
            <ServerOff className="w-6 h-6 text-sf-accent-2 shrink-0 mt-0.5" />
            <div>
              <h3 className="font-bold text-slate-900 dark:text-white text-base">{t("Pas de serveur à nous")}</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{t("SF Musique n'a ni serveur ni compte. Les éditeurs de l'application ne collectent, ne reçoivent et ne vendent aucune donnée sur toi. Tes playlists, favoris, statistiques d'écoute, réglages et clés API restent sur cet appareil.")}</p>
            </div>
          </div>
          <div className="flex items-start gap-3.5 p-4 rounded-2xl bg-slate-50 dark:bg-sf-bg border border-slate-200 dark:border-sf-border">
            <Globe className="w-6 h-6 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <h3 className="font-bold text-slate-900 dark:text-white text-base">{t("Services en ligne contactés directement")}</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{t("Quand tu utilises une fonction en ligne, ton appareil contacte directement le service concerné, qui voit ton adresse IP et ta demande, et applique sa propre politique de confidentialité. Selon les fonctions : YouTube (Google), Jamendo, Internet Archive, LRCLIB (paroles), Radio Browser (radios), l'annuaire de podcasts d'Apple et les serveurs des podcasts, iptv-org et les serveurs des chaînes que tu ouvres.")}</p>
            </div>
          </div>
          <div className="flex items-start gap-3.5 p-4 rounded-2xl bg-slate-50 dark:bg-sf-bg border border-slate-200 dark:border-sf-border">
            <Mic className="w-6 h-6 text-rose-400 shrink-0 mt-0.5" />
            <div>
              <h3 className="font-bold text-slate-900 dark:text-white text-base">{t("Micro")}</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{t("Le micro n'est utilisé qu'au karaoké, après ton autorisation. Le son est analysé en direct sur ton appareil pour calculer la note : il n'est ni enregistré ni envoyé.")}</p>
            </div>
          </div>
          <div className="flex items-start gap-3.5 p-4 rounded-2xl bg-slate-50 dark:bg-sf-bg border border-slate-200 dark:border-sf-border">
            <Database className="w-6 h-6 text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <h3 className="font-bold text-slate-900 dark:text-white text-base">{t("Tes données, ton contrôle")}</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{t("Tu peux sauvegarder, restaurer ou effacer tes données dans les Paramètres. Les clés API ne sont jamais incluses dans une sauvegarde ni dans un rapport de diagnostic.")}</p>
            </div>
          </div>
          <div className="flex items-start gap-3.5 p-4 rounded-2xl bg-slate-50 dark:bg-sf-bg border border-slate-200 dark:border-sf-border">
            <Lock className="w-6 h-6 text-purple-400 shrink-0 mt-0.5" />
            <div>
              <h3 className="font-bold text-slate-900 dark:text-white text-base">{t("Plateformes et créateurs")}</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{t("L'application ne télécharge ni n'extrait aucun flux de YouTube ou de Spotify et ne contourne aucun DRM. Les contenus libres d'Internet Archive et de Jamendo affichent leur licence et leur page d'origine. Les listes de chaînes et les séries que tu ajoutes toi-même sont sous ta responsabilité : n'ajoute que des sources que tu as le droit d'utiliser.")}</p>
            </div>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t("En utilisant les fonctions YouTube, tu acceptes aussi :")}{' '}
            <a href="https://www.youtube.com/t/terms" target="_blank" rel="noopener noreferrer" className="text-sf-accent hover:underline">{t("les Conditions d'utilisation de YouTube")}</a>{' · '}
            <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer" className="text-sf-accent hover:underline">{t("la Politique de confidentialité de Google")}</a>
          </p>
        </div>

        {/* Pied */}
        <div className="pt-3 border-t border-slate-200 dark:border-sf-border flex justify-end shrink-0">
          <button
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl bg-sf-accent hover:bg-sf-accent-deep text-white font-semibold text-sm transition-colors"
          >
            {t("J'ai compris")}
          </button>
        </div>
      </div>
    </div>
  );
};
