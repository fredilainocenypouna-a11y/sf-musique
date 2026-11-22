import React, { useState } from 'react';
import { Loader2, ExternalLink, Check } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { Shell } from './ShareCodeModal';
import { getLangChoice, setLangChoice, useLang } from '../i18n';
import { t } from '../i18n';
import { builtinYoutubeKeyCount } from '../services/youtubeKeys';

const FLAG = 'sf_onboarding_v1';
export const onboardingDone = (): boolean => {
  try {
    return localStorage.getItem(FLAG) === '1';
  } catch {
    return true;
  }
};
export const markOnboardingDone = () => {
  try {
    localStorage.setItem(FLAG, '1');
  } catch {
    // ignore
  }
};

/** Vérifie une clé YouTube avec une requête minimale (1 unité de quota). */
export async function checkYoutubeKey(key: string): Promise<'ok' | 'invalid' | 'quota' | 'offline'> {
  try {
    const res = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=id&id=dQw4w9WgXcQ&key=${encodeURIComponent(key)}`);
    if (res.ok) return 'ok';
    if (res.status === 429) return 'quota';
    if (res.status === 403) {
      const j = await res.json().catch(() => null);
      return /quota/i.test(j?.error?.errors?.[0]?.reason || '') ? 'quota' : 'invalid';
    }
    return 'invalid';
  } catch {
    return 'offline';
  }
}

const field =
  'w-full px-3 py-2 bg-white dark:bg-sf-bg border border-slate-200 dark:border-sf-border rounded-xl text-sm text-slate-800 dark:text-sf-text focus:outline-none focus:border-sf-accent select-text';

/** Guide de première ouverture : présentation, clé YouTube, prêt. */
export const Onboarding: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  useLang();
  const { settings, updateSettings } = usePlayer();
  const [step, setStep] = useState(0);
  const [yt, setYt] = useState(settings.youtubeApiKey || '');
  const [jm, setJm] = useState(settings.jamendoClientId || '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const finish = () => {
    markOnboardingDone();
    onClose();
  };

  const saveKeys = async () => {
    const key = yt.trim();
    setMsg(null);
    if (!key && !jm.trim()) return setStep(2);
    setBusy(true);
    let verdict: Awaited<ReturnType<typeof checkYoutubeKey>> = 'ok';
    if (key) verdict = await checkYoutubeKey(key);
    setBusy(false);
    if (verdict === 'invalid') return setMsg({ ok: false, text: t("Cette clé est refusée par YouTube. Vérifie qu'elle est bien copiée en entier et que « YouTube Data API v3 » est activée.") });
    updateSettings({ youtubeApiKey: key, jamendoClientId: jm.trim() });
    if (verdict === 'quota') setMsg({ ok: true, text: t('Clé enregistrée. Le quota du jour est atteint, ça refonctionnera demain.') });
    else if (verdict === 'offline') setMsg({ ok: true, text: t("Clé enregistrée sans vérification (pas de connexion).") });
    setStep(2);
  };

  const tabs: [string, string][] = [
    ['Accueil', 'Ton mix du jour, tes titres récents, ta semaine d\'écoute.'],
    ['Recherche', 'Musique YouTube et musique libre, ou un lien collé.'],
    ['Playlists', 'Tes listes, partage par code, import de playlists YouTube.'],
    ['Radios et TV', 'Des radios du monde, des chaînes IP et des directs YouTube.'],
    ['Podcasts', 'Abonnements, téléchargements, reprise là où tu t\'es arrêté.'],
    ['Statistiques', 'Ton temps d\'écoute, tes artistes et ton année en musique.'],
  ];

  return (
    <Shell title={step === 0 ? t('Bienvenue dans SF Musique') : step === 1 ? t('Activer la recherche YouTube') : t("C'est prêt")} onClose={finish}>
      <div className="space-y-4">
        {step === 0 && (
          <>
            <div className="flex items-center gap-2" role="group" aria-label={t('Langue')}>
              <span className="text-xs text-slate-500 dark:text-slate-400">{t('Langue')} :</span>
              {([['fr', 'Français'], ['en', 'English']] as const).map(([id, label]) => (
                <button
                  key={id}
                  onClick={() => setLangChoice(id)}
                  aria-pressed={getLangChoice() === id}
                  className={`px-3 py-1 rounded-full text-xs font-semibold cursor-pointer ${getLangChoice() === id ? 'bg-sf-accent text-white' : 'bg-slate-100 dark:bg-sf-sunken text-slate-600 dark:text-slate-300'}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300">{t('Ta musique, tes radios, tes podcasts et la télé en direct, au même endroit. Voici ce que tu trouveras :')}</p>
            <ul className="space-y-2">
              {tabs.map(([name, desc]) => (
                <li key={name} className="text-sm">
                  <span className="font-semibold text-slate-900 dark:text-sf-text">{t(name)}</span>
                  <span className="text-slate-500 dark:text-slate-400"> — {t(desc)}</span>
                </li>
              ))}
            </ul>
          </>
        )}

        {step === 1 && (
          <>
            {builtinYoutubeKeyCount() > 0 && (
              <p className="text-sm text-emerald-700 dark:text-emerald-400">
                {t("L'application contient déjà des clés YouTube : tu peux passer cette étape. Ta propre clé reste utile si tu veux ton propre quota.")}
              </p>
            )}
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {t("Pour chercher de la musique sur YouTube, importer une playlist YouTube ou ouvrir les directs YouTube, l'application a besoin d'une clé YouTube gratuite. Les radios, les podcasts, la TV, tes fichiers et ta musique libre n'en ont pas besoin.")}
            </p>
            <ol className="list-decimal pl-5 space-y-1 text-xs text-slate-500 dark:text-slate-400">
              <li>{t('Ouvre la console Google Cloud et crée un projet (gratuit).')}</li>
              <li>{t('Active « YouTube Data API v3 ».')}</li>
              <li>{t('Crée une clé API : Identifiants, puis Créer des identifiants, puis Clé API.')}</li>
              <li>{t('Copie la clé et colle-la ci-dessous.')}</li>
            </ol>
            <a
              href="https://console.cloud.google.com/apis/library/youtube.googleapis.com"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-sf-accent hover:underline"
            >
              <ExternalLink className="w-3.5 h-3.5" /> {t('Ouvrir la console Google Cloud')}
            </a>
            <label className="block text-xs text-slate-500 dark:text-slate-400">
              {t('Clé YouTube')}
              <input value={yt} onChange={(e) => { setYt(e.target.value); setMsg(null); }} placeholder="AIza…" className={`${field} mt-1`} autoComplete="off" spellCheck={false} />
            </label>
            <label className="block text-xs text-slate-500 dark:text-slate-400">
              {t('Identifiant Jamendo (facultatif, pour la musique libre)')}
              <input value={jm} onChange={(e) => setJm(e.target.value)} className={`${field} mt-1`} autoComplete="off" spellCheck={false} />
            </label>
            {msg && <p className={`text-xs ${msg.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}`} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p>}
          </>
        )}

        {step === 2 && (
          <>
            <p className="flex items-center gap-2 text-sm text-slate-700 dark:text-sf-text"><Check className="w-4 h-4 text-emerald-500" /> {t('Tout est en place.')}</p>
            {msg && <p className="text-xs text-emerald-600 dark:text-emerald-400" role="status">{msg.text}</p>}
            <ul className="space-y-1.5 text-sm text-slate-600 dark:text-slate-300">
              <li>{t('Appuie sur la touche ? pour voir tous les raccourcis clavier.')}</li>
              <li>{t('Ctrl+K ouvre la recherche rapide : onglets, commandes et titres.')}</li>
              <li>{t('Tu peux rouvrir ce guide depuis les Paramètres.')}</li>
            </ul>
          </>
        )}

        <div className="flex items-center justify-between pt-1">
          <div className="flex gap-1.5" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <span key={i} className={`w-2 h-2 rounded-full ${i === step ? 'bg-sf-accent' : 'bg-slate-300 dark:bg-sf-border'}`} />
            ))}
          </div>
          <div className="flex items-center gap-2">
            {step < 2 && (
              <button onClick={finish} className="px-3 py-2 text-xs font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer">
                {t('Plus tard')}
              </button>
            )}
            {step === 0 && (
              <button onClick={() => setStep(1)} className="px-4 py-2 bg-sf-accent text-white text-xs font-semibold rounded-xl cursor-pointer">{t('Continuer')}</button>
            )}
            {step === 1 && (
              <button onClick={saveKeys} disabled={busy} className="px-4 py-2 bg-sf-accent text-white text-xs font-semibold rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-60">
                {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />} {yt.trim() || jm.trim() ? t('Enregistrer et continuer') : t('Passer cette étape')}
              </button>
            )}
            {step === 2 && (
              <button onClick={finish} className="px-4 py-2 bg-sf-accent text-white text-xs font-semibold rounded-xl cursor-pointer">{t('Commencer')}</button>
            )}
          </div>
        </div>
      </div>
    </Shell>
  );
};
