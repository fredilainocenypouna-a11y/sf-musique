import { t as tr } from '../i18n';
import { getSubscriptions, allProgress, getRate, restorePodcasts } from '../services/podcasts';
import { exportStats, restoreStats } from '../services/stats';
import { AccessibilitySection } from '../components/AccessibilitySection';
import { exportTvFavorites, restoreTvFavorites, exportTvExtras, restoreTvExtras } from '../services/tv';
import { exportCustom, restoreCustom } from '../services/ytLive';
import { exportFx, restoreFx } from '../services/audioFx';
import { exportA11y, restoreA11y } from '../services/accessibility';
import { getLangChoice, setLangChoice } from '../i18n';
import React, { useEffect, useState } from 'react';
import { DEFAULT_KEYS } from '../config';
import { setAppData } from '../services/db';
import { usePlayer } from '../context/PlayerContext';
import { ThemeMode } from '../types';
import {
  Moon,
  Sun,
  Monitor,
  Key,
  Trash2,
  Check,
  ExternalLink,
  Download,
  FolderArchive,
  Activity,
  Bell,
  Copy,
  Smartphone,
  ShieldCheck,
  Image,
  Music,
  RefreshCw,
} from 'lucide-react';
import { DiagnosticModal } from '../components/DiagnosticModal';
import { PolicyModal } from '../components/PolicyModal';
import { SpotifyImportModal } from '../components/SpotifyImportModal';
import { DuplicateReviewModal } from '../components/DuplicateReviewModal';
import { AlarmModal } from '../components/AlarmModal';
import { RemotePairingModal } from '../components/RemotePairingModal';
import { prepareBackupPayload, mergePlaylistsNoDuplicates } from '../services/autoBackup';
import { loadSeasonalPrefs, saveSeasonalPrefs, SeasonalPrefs, MANUAL_SEASONS } from '../services/seasonal';
import { ACCENTS, AccentId, loadAccentPref, saveAccentPref, resolveAccent } from '../services/theme';
import { Sparkles, Globe2, CalendarDays, Palette } from 'lucide-react';

export const SettingsView: React.FC = () => {
  const { settings, updateSettings, favorites, recentTracks, playlists, importPlaylists, setActiveView, currentTrack } = usePlayer();
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const [seasonal, setSeasonal] = useState<SeasonalPrefs>(loadSeasonalPrefs);
  const updateSeasonal = (patch: Partial<SeasonalPrefs>) => setSeasonal(prev => { const next = { ...prev, ...patch }; saveSeasonalPrefs(next); return next; });
  const [accent, setAccent] = useState(loadAccentPref);
  const updateAccent = (patch: Partial<typeof accent>) => setAccent(prev => { const next = { ...prev, ...patch }; saveAccentPref(next); return next; });
  const activePalette = resolveAccent(accent);

  const [ytKey, setYtKey] = useState(settings.youtubeApiKey === DEFAULT_KEYS.youtube ? '' : settings.youtubeApiKey);
  const [jamKey, setJamKey] = useState(settings.jamendoClientId === DEFAULT_KEYS.jamendo ? '' : settings.jamendoClientId);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [clearedSuccess, setClearedSuccess] = useState(false);

  // Modals SF Musique 3.0
  const [showDiagnostic, setShowDiagnostic] = useState(false);
  const [showPolicy, setShowPolicy] = useState(false);
  const [showSpotifyModal, setShowSpotifyModal] = useState(false);
  const [showDuplicateReview, setShowDuplicateReview] = useState(false);
  const [showAlarmModal, setShowAlarmModal] = useState(false);
  const [showRemoteModal, setShowRemoteModal] = useState(false);

  // Mises à jour (electron-updater branché sur les GitHub Releases)
  const updateApi = (): any => (typeof window !== 'undefined' ? (window as any).sf?.updates : undefined);
  const [updateInfo, setUpdateInfo] = useState<any>(null);
  const [updateStatus, setUpdateStatus] = useState<any>(null);

  useEffect(() => {
    const api = updateApi();
    if (!api) return;
    api.info?.().then((info: any) => { setUpdateInfo(info); if (info?.status) setUpdateStatus(info.status); }).catch(() => {});
    const off = api.onStatus?.((s: any) => setUpdateStatus(s));
    return () => { if (typeof off === 'function') off(); };
  }, []);

  const handleCheckUpdate = async () => {
    const api = updateApi();
    if (!api) return;
    setUpdateStatus({ state: 'checking' });
    const res = await api.check();
    if (res && res.ok === false && res.reason) setUpdateStatus({ state: 'unsupported', message: res.reason });
  };

  const updateLabel = (() => {
    if (!updateInfo) return tr("Les mises à jour sont disponibles dans l'application de bureau installée.");
    if (updateInfo.supported === false) {
      if (updateInfo.reason === 'deb') return tr("Version installée par paquet .deb : télécharge la nouvelle version depuis la page des téléchargements, puis réinstalle-la.");
      if (updateInfo.reason === 'dev') return tr("Mises à jour actives dans l'application installée (version de développement détectée).");
      return tr("Mises à jour automatiques disponibles pour l'AppImage Linux.");
    }
    if (!updateStatus || updateStatus.state === 'unsupported') return tr("Recherche automatique de mise à jour au démarrage.");
    switch (updateStatus.state) {
      case 'checking': return tr("Vérification en cours…");
      case 'available': return tr("Mise à jour {version} trouvée : téléchargement en cours…", { version: updateStatus.version || '' });
      case 'downloading': return tr("Téléchargement de la mise à jour : {percent} %", { percent: updateStatus.percent ?? 0 });
      case 'ready': return tr("Mise à jour {version} prête : redémarre pour l'installer.", { version: updateStatus.version || '' });
      case 'current': return tr("Tu utilises déjà la dernière version.");
      case 'error': return tr("Échec de la mise à jour : {message}", { message: String(updateStatus.message || '').split('\n')[0].slice(0, 160) });
      default: return '';
    }
  })();

  const handleSaveKeys = (e: React.FormEvent) => {
    e.preventDefault();
    updateSettings({
      youtubeApiKey: ytKey.trim(),
      jamendoClientId: jamKey.trim(),
    });
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 2500);
  };

  const handleBackup = () => {
    const { youtubeApiKey: _y, jamendoClientId: _j, ...safeSettings } = settings;
    const backupData = prepareBackupPayload(playlists);
    const data = {
      ...backupData,
      exportedAt: new Date().toISOString(),
      favorites,
      recent: recentTracks,
      settings: safeSettings,
      podcasts: {
        subs: getSubscriptions().map((x) => ({ ...x, seen: [] })),
        progress: allProgress(),
        rate: getRate(),
      },
      stats: exportStats(),
      tvFavorites: exportTvFavorites(),
      tvExtras: exportTvExtras(),
      ytLive: exportCustom(),
      fx: exportFx(),
      a11y: exportA11y(),
      lang: getLangChoice(),
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `sf-musique-3-0-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    setBackupMsg(tr("Sauvegarde SF Musique 3.0 créée : rotation, playlists, favoris, réglages, sans clés API privées."));
  };

  const handleRestore = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      if (!d || d.app !== 'SF Musique') throw new Error('invalide');
      // Fusion sans doublon (Cahier des charges Module H)
      const isTrack = (t: any) => t && typeof t.id === 'string' && typeof t.title === 'string' && t.source !== 'local';
      if (Array.isArray(d.favorites)) {
        const known = new Set(favorites.map((t) => t.id));
        await setAppData('favorites', [...favorites, ...d.favorites.filter((t: any) => isTrack(t) && !known.has(t.id))]);
      }
      if (Array.isArray(d.recent) && recentTracks.length === 0) await setAppData('recent', d.recent.filter(isTrack).slice(0, 30));
      if (d.settings && typeof d.settings === 'object') {
        const { youtubeApiKey: _y, jamendoClientId: _j, ...rest } = d.settings;
        updateSettings(rest);
      }
      if (Array.isArray(d.playlists)) {
        const { merged } = mergePlaylistsNoDuplicates(playlists, d.playlists);
        await importPlaylists(merged);
      }
      if (d.podcasts && typeof d.podcasts === 'object') restorePodcasts(d.podcasts);
      if (d.stats && typeof d.stats === 'object') restoreStats(d.stats);
      if (Array.isArray(d.tvFavorites)) restoreTvFavorites(d.tvFavorites);
      if (d.tvExtras) restoreTvExtras(d.tvExtras);
      if (Array.isArray(d.ytLive)) restoreCustom(d.ytLive);
      if (d.fx) restoreFx(d.fx);
      if (d.a11y) restoreA11y(d.a11y);
      if (d.lang === 'fr' || d.lang === 'en' || d.lang === 'auto') setLangChoice(d.lang);
      setBackupMsg(tr("Sauvegarde restaurée sans doublon."));
      setTimeout(() => window.location.reload(), 900);
    } catch {
      setBackupMsg(tr("Fichier de sauvegarde invalide."));
    }
  };

  const handleClearCache = async () => {
    if (confirm(tr("Voulez-vous supprimer les morceaux et données enregistrés hors-ligne ?"))) {
      try {
        const { clearAllLocalData } = await import('../services/db');
        await clearAllLocalData();
      } catch (err) {
        console.warn('Error clearing local data:', err);
      }
      setClearedSuccess(true);
      setTimeout(() => {
        setClearedSuccess(false);
        window.location.reload();
      }, 1000);
    }
  };

  // Liste de tous les titres existants pour détection des doublons
  const allTracks = playlists.flatMap((p) => p.tracks);

  return (
    <div className="max-w-4xl mx-auto px-6 py-8 space-y-8 select-none pb-28">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-sf-text">
          {tr("Paramètres & Configuration")}
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          {tr("Centre multimédia SF Musique 3.0 : musique, radios, TV, podcasts, vidéos et séries.")}
        </p>
      </div>

      {/* NOUVEAUTÉ 3.0 : Centre d'outils et modules */}
      <section className="p-6 bg-gradient-to-br from-white to-blue-50/50 dark:from-sf-surface dark:to-sf-sunken rounded-2xl border border-slate-200/80 dark:border-sf-accent/30 space-y-4 shadow-sm">
        <h2 className="text-base font-bold text-slate-900 dark:text-sf-text flex items-center gap-2">
          <span className="px-2 py-0.5 rounded-md bg-sf-accent text-white text-xs font-mono">3.0</span>
          {tr("Nouveautés & Modules SF Musique")}
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
          {tr("Accédez rapidement aux fonctions étendues de la version 3.0 : outils Spotify, réveil musical, rapport de diagnostic, détection des doublons et télécommande.")}
        </p>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2">
          {/* Bouton Spotify */}
          <button
            onClick={() => setShowSpotifyModal(true)}
            className="p-3.5 rounded-xl border border-slate-200 dark:border-sf-border bg-white dark:bg-sf-bg hover:border-emerald-500/50 text-left transition-all group"
          >
            <Music className="w-5 h-5 text-emerald-400 mb-2 group-hover:scale-110 transition-transform" />
            <h3 className="text-xs font-bold text-slate-900 dark:text-white">{tr("Outils Spotify")}</h3>
            <p className="text-[11px] text-slate-400 mt-0.5">{tr("Liens, export & télécommande")}</p>
          </button>

          {/* Bouton Réveil */}
          <button
            onClick={() => setShowAlarmModal(true)}
            className="p-3.5 rounded-xl border border-slate-200 dark:border-sf-border bg-white dark:bg-sf-bg hover:border-amber-500/50 text-left transition-all group"
          >
            <Bell className="w-5 h-5 text-amber-400 mb-2 group-hover:scale-110 transition-transform" />
            <h3 className="text-xs font-bold text-slate-900 dark:text-white">{tr("Réveil musical")}</h3>
            <p className="text-[11px] text-slate-400 mt-0.5">{tr("Radio ou playlist en douceur")}</p>
          </button>

          {/* Bouton Télécommande */}
          <button
            onClick={() => setShowRemoteModal(true)}
            className="p-3.5 rounded-xl border border-slate-200 dark:border-sf-border bg-white dark:bg-sf-bg hover:border-sf-accent/50 text-left transition-all group"
          >
            <Smartphone className="w-5 h-5 text-sf-accent-2 mb-2 group-hover:scale-110 transition-transform" />
            <h3 className="text-xs font-bold text-slate-900 dark:text-white">{tr("Télécommande mobile")}</h3>
            <p className="text-[11px] text-slate-400 mt-0.5">{tr("Jumelage par code PIN")}</p>
          </button>

          {/* Bouton Doublons */}
          <button
            onClick={() => setShowDuplicateReview(true)}
            className="p-3.5 rounded-xl border border-slate-200 dark:border-sf-border bg-white dark:bg-sf-bg hover:border-purple-500/50 text-left transition-all group"
          >
            <Copy className="w-5 h-5 text-purple-400 mb-2 group-hover:scale-110 transition-transform" />
            <h3 className="text-xs font-bold text-slate-900 dark:text-white">{tr("Revue des doublons")}</h3>
            <p className="text-[11px] text-slate-400 mt-0.5">{tr("Détection intelligente")}</p>
          </button>

          {/* Bouton Diagnostic */}
          <button
            onClick={() => setShowDiagnostic(true)}
            className="p-3.5 rounded-xl border border-slate-200 dark:border-sf-border bg-white dark:bg-sf-bg hover:border-cyan-500/50 text-left transition-all group"
          >
            <Activity className="w-5 h-5 text-cyan-400 mb-2 group-hover:scale-110 transition-transform" />
            <h3 className="text-xs font-bold text-slate-900 dark:text-white">{tr("Rapport diagnostic")}</h3>
            <p className="text-[11px] text-slate-400 mt-0.5">{tr("Sans clé API (Module N)")}</p>
          </button>

          {/* Bouton Politique */}
          <button
            onClick={() => setShowPolicy(true)}
            className="p-3.5 rounded-xl border border-slate-200 dark:border-sf-border bg-white dark:bg-sf-bg hover:border-emerald-500/50 text-left transition-all group"
          >
            <ShieldCheck className="w-5 h-5 text-emerald-400 mb-2 group-hover:scale-110 transition-transform" />
            <h3 className="text-xs font-bold text-slate-900 dark:text-white">{tr("Confidentialité")}</h3>
            <p className="text-[11px] text-slate-400 mt-0.5">{tr("Règles légales & respect")}</p>
          </button>
        </div>
      </section>

      {/* SF Seasonal Experience V8 */}
      <section className="p-6 bg-white dark:bg-sf-surface rounded-2xl border border-slate-200/80 dark:border-sf-border space-y-4 shadow-xs">
        <div className="flex items-center gap-2"><Sparkles className="w-5 h-5 text-amber-400"/><h2 className="text-base font-bold text-slate-900 dark:text-sf-text">SF Seasonal Experience</h2><span className="text-[10px] px-2 py-1 rounded-full bg-emerald-500/10 text-emerald-500 font-bold">V8</span></div>
        <p className="text-xs text-slate-500 dark:text-slate-400">Habillage discret de SF-Musique selon les saisons, les fêtes et les événements culturels de votre région : une ligne colorée, une texture légère et une vignette. La couleur d'accent choisie reste intacte.</p>
        <label className="flex items-center justify-between gap-3 text-sm"><span className="font-semibold">Activer les thèmes saisonniers</span><input type="checkbox" checked={seasonal.enabled} onChange={e=>updateSeasonal({enabled:e.target.checked})} className="w-5 h-5 accent-blue-600"/></label>
        <label className="block text-xs text-slate-500">Habillage saisonnier
          <select value={seasonal.holiday} onChange={e=>updateSeasonal({holiday: e.target.value as SeasonalPrefs['holiday']})} className="mt-1 w-full rounded-xl border border-slate-200 dark:border-sf-border bg-slate-50 dark:bg-sf-bg p-3 text-sm text-slate-900 dark:text-white">
            {MANUAL_SEASONS.map(s => <option key={s.id} value={s.id}>{tr(s.label)} — {tr(s.hint)}</option>)}
          </select>
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="text-xs text-slate-500">Détection des événements<select value={seasonal.regionMode} onChange={e=>updateSeasonal({regionMode:e.target.value as SeasonalPrefs['regionMode']})} className="mt-1 w-full rounded-xl border border-slate-200 dark:border-sf-border bg-slate-50 dark:bg-sf-bg p-3 text-sm text-slate-900 dark:text-white"><option value="regional">Automatique selon ma région</option><option value="international">Événements internationaux</option><option value="manual">Sélection manuelle</option></select></label>
          <label className="text-xs text-slate-500">Pays (remplace la détection automatique)<select value={seasonal.country} onChange={e=>updateSeasonal({country:e.target.value})} className="mt-1 w-full rounded-xl border border-slate-200 dark:border-sf-border bg-slate-50 dark:bg-sf-bg p-3 text-sm text-slate-900 dark:text-white"><option value="">Détection automatique du pays</option>{[['CG','Congo'],['CD','RD Congo'],['SN','Sénégal'],['CI',"Côte d’Ivoire"],['CM','Cameroun'],['GA','Gabon'],['FR','France'],['IN','Inde'],['PK','Pakistan'],['BD','Bangladesh'],['ID','Indonésie'],['MY','Malaisie'],['SA','Arabie saoudite'],['AE','Émirats arabes unis'],['US','États-Unis'],['GB','Royaume-Uni'],['BR','Brésil'],['NG','Nigeria']].map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
        </div>
        <label className="block text-xs text-slate-500">Région / ville (facultatif)<input value={seasonal.region} onChange={e=>updateSeasonal({region:e.target.value})} placeholder="Ex. Pointe-Noire, Kouilou" className="mt-1 w-full rounded-xl border border-slate-200 dark:border-sf-border bg-slate-50 dark:bg-sf-bg p-3 text-sm text-slate-900 dark:text-white"/></label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
          <label className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-sf-bg p-3"><span>Logo et écran de démarrage</span><input type="checkbox" checked={seasonal.logo} onChange={e=>updateSeasonal({logo:e.target.checked})} className="w-5 h-5 accent-blue-600"/></label>
          <label className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-sf-bg p-3"><span>Animations festives</span><input type="checkbox" checked={seasonal.animations} onChange={e=>updateSeasonal({animations:e.target.checked})} className="w-5 h-5 accent-blue-600"/></label>
          <label className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-sf-bg p-3"><span>Fêtes religieuses et culturelles</span><input type="checkbox" checked={seasonal.religious} onChange={e=>updateSeasonal({religious:e.target.checked})} className="w-5 h-5 accent-blue-600"/></label>
        </div>
        <p className="text-[11px] text-slate-400 flex items-center gap-2"><Globe2 className="w-4 h-4"/> Les fêtes mobiles (calendriers lunaire et religieux) restent indicatives et devront être confirmées selon les annonces locales.</p>
      </section>

      {/* Section 1: Mode d'affichage et Thème */}
      <section className="p-6 bg-white dark:bg-sf-surface rounded-2xl border border-slate-200/80 dark:border-sf-border space-y-4 shadow-xs">
        <div className="flex items-center gap-2">
          <Monitor className="w-5 h-5 text-sf-accent-2" />
          <h2 className="text-base font-bold text-slate-900 dark:text-sf-text">
            {tr("Thème & Mode Sombre Automatique")}
          </h2>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {tr("En mode automatique, SF Musique s'ajuste dynamiquement aux préférences de votre système d'exploitation.")}
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
          {(
            [
              { id: 'auto', label: 'Automatique (Système)', icon: Monitor },
              { id: 'dark', label: 'Mode Sombre', icon: Moon },
              { id: 'light', label: 'Mode Clair', icon: Sun },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const isSelected = settings.themeMode === t.id;
            return (
              <button
                key={t.id}
                onClick={() => updateSettings({ themeMode: t.id })}
                className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center gap-3 transition-all cursor-pointer ${
                  isSelected
                    ? 'border-sf-accent bg-gradient-to-r from-sf-accent-deep to-sf-accent text-white shadow-sm'
                    : 'border-slate-200 dark:border-sf-border bg-slate-50 dark:bg-sf-sunken text-slate-700 dark:text-sf-text hover:border-sf-accent/40'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{tr(t.label)}</span>
              </button>
            );
          })}
        </div>

        {/* Couleur d'accent : une seule teinte change, tout le reste garde son équilibre */}
        <div className="pt-4 mt-1 border-t border-slate-200 dark:border-sf-border space-y-3">
          <div className="flex items-center gap-2">
            <Palette className="w-4 h-4 text-sf-accent-2" />
            <h3 className="text-xs font-bold text-slate-900 dark:text-sf-text">{tr("Couleur d'accent")}</h3>
            <span className="text-[11px] text-slate-400">{tr("S'applique immédiatement à toute l'interface.")}</span>
          </div>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={tr("Palette d'accent")}>
            {ACCENTS.map((a) => (
              <button
                key={a.id}
                role="radio"
                aria-checked={accent.id === a.id}
                onClick={() => updateAccent({ id: a.id })}
                title={tr(a.label)}
                className={`group flex items-center gap-2 pl-1.5 pr-3 py-1.5 rounded-full border text-xs font-semibold transition-all cursor-pointer ${
                  accent.id === a.id
                    ? 'border-slate-900/15 dark:border-white/25 bg-slate-100 dark:bg-sf-raised text-slate-900 dark:text-white'
                    : 'border-slate-200 dark:border-sf-border text-slate-600 dark:text-slate-300 hover:border-sf-accent/50'
                }`}
              >
                <span
                  className="w-5 h-5 rounded-full shadow-inner ring-1 ring-black/10"
                  style={{ backgroundImage: `linear-gradient(135deg, ${a.accent}, ${a.accent2})` }}
                />
                {tr(a.label)}
              </button>
            ))}
            <label
              className={`flex items-center gap-2 pl-1.5 pr-3 py-1.5 rounded-full border text-xs font-semibold cursor-pointer ${
                accent.id === 'custom'
                  ? 'border-slate-900/15 dark:border-white/25 bg-slate-100 dark:bg-sf-raised text-slate-900 dark:text-white'
                  : 'border-slate-200 dark:border-sf-border text-slate-600 dark:text-slate-300 hover:border-sf-accent/50'
              }`}
            >
              <input
                type="color"
                value={accent.custom}
                onChange={(e) => updateAccent({ id: 'custom', custom: e.target.value })}
                onFocus={() => updateAccent({ id: 'custom' })}
                className="w-5 h-5 rounded-full overflow-hidden bg-transparent border-0 p-0 cursor-pointer"
                aria-label={tr("Couleur personnalisée")}
              />
              {tr("Personnalisée")}
            </label>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-slate-400">
            <span className="h-1.5 flex-1 rounded-full" style={{ backgroundImage: `linear-gradient(90deg, ${activePalette.deep}, ${activePalette.accent}, ${activePalette.accent2})` }} />
            <span>{activePalette.accent.toUpperCase()}</span>
          </div>
        </div>
      </section>

      {/* Section 2: Clés API & Anti-blocage YouTube */}
      <section className="p-6 bg-white dark:bg-sf-surface rounded-2xl border border-slate-200/80 dark:border-sf-border space-y-4 shadow-xs">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Key className="w-5 h-5 text-sf-accent-2" />
            <h2 className="text-base font-bold text-slate-900 dark:text-sf-text">
              {tr("API Data YouTube & Musique Libre")}
            </h2>
          </div>
          {savedSuccess && (
            <span className="text-xs font-medium text-sf-accent-2 flex items-center gap-1">
              <Check className="w-4 h-4" /> {tr("Enregistré avec succès !")}
            </span>
          )}
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400">
          {tr("Les clés YouTube intégrées à l'application sont utilisées automatiquement, l'une après l'autre : quand une clé atteint son quota du jour, la suivante prend le relais. Tu peux aussi coller tes propres clés (jusqu'à 3, séparées par un espace) pour ne dépendre de personne.")}
        </p>

        <form onSubmit={handleSaveKeys} className="space-y-4 pt-2">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {tr("Clé(s) API Data YouTube v3 (jusqu'à 3, séparées par un espace)")}
              </label>
              <a
                href="https://console.cloud.google.com/apis/credentials"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[11px] text-sf-accent dark:text-sf-accent-2 hover:underline flex items-center gap-1"
              >
                <span>{tr("Obtenir une clé Google Cloud")}</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
            <input
              type="text"
              value={ytKey}
              onChange={(e) => setYtKey(e.target.value)}
              placeholder={tr("Ex: AIzaSyD… AIzaSyE… AIzaSyF…")}
              className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-sf-sunken border border-slate-200 dark:border-sf-border rounded-xl text-xs font-mono text-slate-900 dark:text-sf-text focus:outline-none focus:border-sf-accent focus:ring-2 focus:ring-sf-accent-2/20"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {tr("Client ID Jamendo (Optionnel)")}
              </label>
              <a
                href="https://developer.jamendo.com/v3.0"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[11px] text-slate-400 hover:text-sf-accent-2 hover:underline flex items-center gap-1"
              >
                <span>{tr("Documentation Jamendo")}</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
            <input
              type="text"
              value={jamKey}
              onChange={(e) => setJamKey(e.target.value)}
              placeholder={tr("Ex: 56440c29")}
              className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-sf-sunken border border-slate-200 dark:border-sf-border rounded-xl text-xs font-mono text-slate-900 dark:text-sf-text focus:outline-none focus:border-sf-accent focus:ring-2 focus:ring-sf-accent-2/20"
            />
          </div>

          <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md">
              {tr("Si une vidéo YouTube est restreinte, SF Musique ne remplace jamais ton titre : utilise « Ouvrir sur YouTube » dans la barre de lecture.")}
            </p>

            <button
              type="submit"
              className="px-4 py-2 bg-gradient-to-r from-sf-accent-deep via-sf-accent-deep to-sf-accent text-white text-xs font-semibold rounded-xl hover:opacity-95 transition-all shadow-[0_4px_14px_rgba(0,85,212,0.3)] cursor-pointer shrink-0"
            >
              {tr("Enregistrer les clés")}
            </button>
          </div>
        </form>
      </section>

      {/* Section : Sauvegarde automatique & Rotation 7 versions (Module H) */}
      <section className="p-6 bg-white dark:bg-sf-surface rounded-2xl border border-slate-200/80 dark:border-sf-border space-y-4 shadow-xs">
        <div className="flex items-center gap-2">
          <FolderArchive className="w-5 h-5 text-sf-accent-2" />
          <h2 className="text-base font-bold text-slate-900 dark:text-sf-text">{tr("Sauvegarde et restauration")}</h2>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {tr("Sauvegarde automatique avec rotation sur 7 versions. Fusion sans doublons : restaurer deux fois ne duplique rien. Les clés API sont strictement exclues pour votre sécurité.")}
        </p>
        <div className="flex flex-wrap gap-2 pt-1">
          <button onClick={handleBackup} className="px-4 py-2 bg-gradient-to-r from-sf-accent-deep to-sf-accent text-white text-xs font-semibold rounded-xl cursor-pointer flex items-center gap-2">
            <Download className="w-3.5 h-3.5" />
            <span>{tr("Sauvegarder mes données")}</span>
          </button>
          <label className="px-4 py-2 bg-slate-100 dark:bg-sf-sunken border border-slate-200 dark:border-sf-border text-slate-700 dark:text-sf-text text-xs font-semibold rounded-xl cursor-pointer">
            {tr("Restaurer une sauvegarde")}
            <input type="file" accept=".json,application/json" className="hidden" onChange={handleRestore} />
          </label>
        </div>
        {backupMsg && <p className="text-xs text-sf-accent-2">{backupMsg}</p>}
      </section>

      {/* Section : Mises à jour (GitHub Releases) */}
      <section className="p-6 bg-white dark:bg-sf-surface rounded-2xl border border-slate-200/80 dark:border-sf-border space-y-4 shadow-xs">
        <div className="flex items-center gap-2">
          <RefreshCw className="w-5 h-5 text-sf-accent-2" />
          <h2 className="text-base font-bold text-slate-900 dark:text-sf-text">{tr("Mises à jour")}</h2>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {tr("Les nouvelles versions sont publiées dans les GitHub Releases. L'AppImage se met à jour elle-même ; le paquet .deb se réinstalle depuis la page de téléchargement.")}
        </p>
        <p className="text-xs font-semibold text-slate-700 dark:text-sf-text">
          {tr("Version installée : {version}", { version: updateInfo?.version || '—' })}
        </p>
        <div className="flex flex-wrap gap-2 pt-1">
          <button
            onClick={handleCheckUpdate}
            disabled={!!updateInfo && updateInfo.supported === false}
            className="px-4 py-2 bg-gradient-to-r from-sf-accent-deep to-sf-accent text-white text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-2"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{tr("Rechercher une mise à jour")}</span>
          </button>
          <button
            onClick={() => updateApi()?.openReleases?.()}
            className="px-4 py-2 bg-slate-100 dark:bg-sf-sunken border border-slate-200 dark:border-sf-border text-slate-700 dark:text-sf-text text-xs font-semibold rounded-xl cursor-pointer flex items-center gap-2"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>{tr("Page des téléchargements")}</span>
          </button>
          {updateStatus?.state === 'ready' && (
            <button
              onClick={() => updateApi()?.install?.()}
              className="px-4 py-2 bg-emerald-600 text-white text-xs font-semibold rounded-xl cursor-pointer flex items-center gap-2"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{tr("Installer et redémarrer")}</span>
            </button>
          )}
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">{updateLabel}</p>
      </section>

      {/* Section 3: Gestion du Stockage & Cache Hors-ligne */}
      <section className="p-6 bg-white dark:bg-sf-surface rounded-2xl border border-slate-200/80 dark:border-sf-border space-y-4 shadow-xs">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Trash2 className="w-5 h-5 text-sf-accent-2" />
            <h2 className="text-base font-bold text-slate-900 dark:text-sf-text">
              {tr("Stockage Local & Données Hors-ligne")}
            </h2>
          </div>
          {clearedSuccess && (
            <span className="text-xs text-sf-accent-2">{tr("Données réinitialisées...")}</span>
          )}
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400">
          {tr("Les morceaux importés et les paroles personnalisées sont conservés localement dans votre navigateur via IndexedDB pour garantir une lecture fluide sans latence ni consommation de bande passante inutile.")}
        </p>

        <div className="pt-2">
          <button
            onClick={handleClearCache}
            className="px-4 py-2 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-300 text-xs font-semibold rounded-xl hover:bg-rose-100 dark:hover:bg-rose-900/60 transition-colors flex items-center gap-2 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{tr("Vider tout le cache et réinitialiser")}</span>
          </button>
        </div>
      </section>

      <AccessibilitySection />

      {/* Modals 3.0 */}
      {showDiagnostic && <DiagnosticModal onClose={() => setShowDiagnostic(false)} />}
      {showPolicy && <PolicyModal onClose={() => setShowPolicy(false)} />}
      {showSpotifyModal && (
        <SpotifyImportModal
          onClose={() => setShowSpotifyModal(false)}
          onSearchYouTube={(q) => {
            setActiveView('search');
            // La recherche sera automatiquement peuplée
          }}
        />
      )}
      {showDuplicateReview && (
        <DuplicateReviewModal
          tracks={allTracks}
          onClose={() => setShowDuplicateReview(false)}
          onRemoveTrack={(trackId) => {
            // Retirer le doublon choisi
            console.log('Duplicate track removed:', trackId);
          }}
        />
      )}
      {showAlarmModal && (
        <AlarmModal
          playlists={playlists}
          onClose={() => setShowAlarmModal(false)}
        />
      )}
      {showRemoteModal && (
        <RemotePairingModal
          onClose={() => setShowRemoteModal(false)}
          onOpenRemoteView={() => {
            setShowRemoteModal(false);
            setActiveView('remote');
          }}
        />
      )}
    </div>
  );
};
