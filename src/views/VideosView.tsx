import React, { useState, useEffect } from 'react';
import { VideoItem, SeriesGroup } from '../types';
import {
  parseVideoFilename,
  groupVideos,
  getContinueWatchingList,
} from '../services/videos';
import { OnlineSeries } from '../components/OnlineSeries';
import { VideoLibState, folderName, hasNativeVideoLib, mergeNative, nativeBridge, restoreVideos, serializableVideos } from '../services/videoLibrary';
import {
  scanFolderWithDirectoryPicker,
  processScannedFiles,
  getWatchedFolderConfig,
  saveWatchedFolderConfig,
  WatchedFolderConfig,
  isVideoFile,
} from '../services/videoScanner';
import { VideoPlayerModal } from '../components/VideoPlayerModal';
import { VideoThumbnail } from '../components/VideoThumbnail';
import { useLang, t } from '../i18n';
import {
  Film,
  Tv,
  FolderOpen,
  Plus,
  Play,
  Clock,
  CheckCircle2,
  ShieldCheck,
  Search,
  Sparkles,
  Layers,
  ChevronRight,
  Info,
  RefreshCw,
  Download,
  FolderSync,
  Radio,
  Star,
  ExternalLink,
  Trash2,
} from 'lucide-react';

const STORAGE_LOCAL_VIDEOS = 'sf_local_videos_v3';

export const VideosView: React.FC = () => {
  const lang = useLang();
  const [activeTab, setActiveTab] = useState<'collection' | 'continue' | 'dramas'>('collection');
  const [localVideos, setLocalVideos] = useState<VideoItem[]>([]);
  const [seriesPool, setSeriesPool] = useState<VideoItem[]>([]); // épisodes de la série en cours de lecture
  const [selectedVideo, setSelectedVideo] = useState<VideoItem | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSeries, setSelectedSeries] = useState<SeriesGroup | null>(null);

  // Surveillance de dossier automatique
  const [watchedFolder, setWatchedFolder] = useState<WatchedFolderConfig | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const native = hasNativeVideoLib();
  const [nativeState, setNativeState] = useState<VideoLibState | null>(null);
  const videosRef = React.useRef<VideoItem[]>([]);
  const [scanNotification, setScanNotification] = useState<string | null>(null);


  // Initialisation : chargement des vidéos et du dossier surveillé
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_LOCAL_VIDEOS);
      const restored = raw ? restoreVideos(JSON.parse(raw)) : [];
      videosRef.current = restored;
      setLocalVideos(restored);
      const cfg = getWatchedFolderConfig();
      if (cfg) setWatchedFolder(cfg);
    } catch {
      // ignore
    }
    // Application Windows : à chaque ouverture, on revérifie les dossiers (nouveautés, fichiers déplacés)
    if (nativeBridge()) void refreshNative(true);


  }, []);

  const saveVideos = (items: VideoItem[]) => {
    videosRef.current = items;
    setLocalVideos(items);
    try {
      // jamais de fichier ni d'adresse temporaire : ils ne survivent pas à la fermeture de l'application
      localStorage.setItem(STORAGE_LOCAL_VIDEOS, JSON.stringify(serializableVideos(items)));
    } catch {
      // ignore
    }
  };

  /** Application Windows : analyse les dossiers choisis et met la vidéothèque à jour. */
  const refreshNative = async (silent = false) => {
    const b = nativeBridge();
    if (!b) return;
    setIsScanning(true);
    try {
      const [state, scan] = await Promise.all([b.state(), b.scan()]);
      setNativeState(state);
      const merged = mergeNative(videosRef.current, scan.entries, Date.now());
      saveVideos(merged.items);
      const parts: string[] = [];
      if (merged.added > 0) parts.push(t('{n} nouvelle(s) vidéo(s) trouvée(s).', { n: merged.added }));
      else if (!silent) parts.push(t('Vidéothèque à jour : {n} vidéo(s) trouvée(s).', { n: scan.entries.length }));
      if (merged.missing > 0) parts.push(t('{n} fichier(s) introuvable(s) (déplacés ou supprimés).', { n: merged.missing }));
      if (scan.missingFolders.length > 0) parts.push(t('Dossier introuvable : {name}.', { name: scan.missingFolders.map(folderName).join(', ') }));
      if (parts.length > 0) setScanNotification(parts.join(' '));
    } catch {
      setScanNotification(t("L'analyse des dossiers a échoué. Réessaie."));
    } finally {
      setIsScanning(false);
    }
  };

  const addNativeFolders = async () => {
    const b = nativeBridge();
    if (!b) return;
    const r = await b.addFolders();
    setNativeState(r.state);
    if (!r.canceled) await refreshNative(false);
  };
  const addNativeFiles = async () => {
    const b = nativeBridge();
    if (!b) return;
    const r = await b.addFiles();
    setNativeState(r.state);
    if (!r.canceled) await refreshNative(false);
  };
  const removeNativeSource = async (path: string) => {
    const b = nativeBridge();
    if (!b) return;
    setNativeState(await b.remove(path));
    await refreshNative(true);
  };
  const dropMissing = () => saveVideos(videosRef.current.filter((v) => !v.missing));

  // Retire uniquement l'entrée de la vidéothèque ; le fichier vidéo reste sur le disque.
  const removeVideoFromLibrary = async (video: VideoItem) => {
    const label = video.filePath || video.title;
    if (!window.confirm(t('Retirer « {name} » de la vidéothèque ? Le fichier original ne sera pas supprimé.', { name: label }))) return;
    const b = nativeBridge();
    if (video.nativePath && b) {
      try { setNativeState(await b.excludeFile(video.nativePath)); }
      catch { setScanNotification(t('Impossible de retirer cette vidéo de la vidéothèque.')); return; }
    }
    saveVideos(videosRef.current.filter((item) => item.id !== video.id));
    if (selectedVideo?.id === video.id) setSelectedVideo(null);
  };

  // Déclencher le scan du dossier avec showDirectoryPicker
  const handleScanDirectory = async () => {
    if (nativeBridge()) return addNativeFolders();
    setIsScanning(true);
    setScanNotification(null);
    try {
      const result = await scanFolderWithDirectoryPicker(localVideos);
      if (result.newCount > 0) {
        const merged = [...localVideos, ...result.newVideos];
        saveVideos(merged);
        setScanNotification(
          t("Scan automatique terminé : {n} nouveau(x) fichier(s) détecté(s) et classé(s) !", {
            n: result.newCount,
          })
        );
      } else {
        setScanNotification(
          t("Scan terminé : Aucun nouveau fichier vidéo. Votre vidéothèque est à jour ({n} fichiers).", {
            n: result.totalScanned,
          })
        );
      }
      setWatchedFolder(getWatchedFolderConfig());
    } catch (err: any) {
      if (err.name !== 'AbortError') {
        console.warn('Directory scan aborted or fallback needed:', err);
        setScanNotification(t("Ce mode ne permet pas de choisir un dossier. Utilise l'application Windows, ou « Ajouter des fichiers »."));
      }
    } finally {
      setIsScanning(false);
    }
  };

  // Fallback universel : sélection de répertoire HTML5 (webkitdirectory)
  const handleDirectoryFallback = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setIsScanning(true);
    const fileListArray: Array<{ name: string; fileBlob: File; size: number }> = [];

    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      if (isVideoFile(f.name)) {
        fileListArray.push({
          name: f.name,
          fileBlob: f,
          size: f.size,
        });
      }
    }

    const result = processScannedFiles(fileListArray, localVideos, 'Dossier Vidéo');
    if (result.newCount > 0) {
      const merged = [...localVideos, ...result.newVideos];
      saveVideos(merged);
      setScanNotification(
        t("Scan automatique terminé : {n} nouveau(x) fichier(s) détecté(s) !", {
          n: result.newCount,
        })
      );
    } else {
      setScanNotification(t("Scan terminé : Aucun nouveau fichier détecté."));
    }

    const cfg: WatchedFolderConfig = {
      folderName: 'Dossier Vidéo de l’appareil',
      lastScannedAt: Date.now(),
      totalVideos: result.totalScanned,
      autoScanEnabled: true,
    };
    saveWatchedFolderConfig(cfg);
    setWatchedFolder(cfg);
    setIsScanning(false);
  };

  // Import manuel de fichiers vidéo
  const handleFilesAdded = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const fileListArray: Array<{ name: string; fileBlob: File; size: number }> = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (isVideoFile(file.name)) {
        fileListArray.push({
          name: file.name,
          fileBlob: file,
          size: file.size,
        });
      }
    }

    const result = processScannedFiles(fileListArray, localVideos, 'Import');
    if (result.newCount > 0) {
      saveVideos([...localVideos, ...result.newVideos]);
    }
  };


  // Groupement des vidéos locales
  const grouped = groupVideos(localVideos);
  const continueWatching = getContinueWatchingList(localVideos);

  // Filtrage recherche
  const filteredSeries = grouped.series.filter((s) =>
    s.seriesTitle.toLowerCase().includes(searchQuery.toLowerCase())
  );
  const filteredMovies = grouped.movies.filter((m) =>
    m.title.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6 animate-in fade-in">
      {/* En-tête Vidéos */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-sf-border">
        <div>
          <div className="flex items-center gap-3">
            <Film className="w-8 h-8 text-sf-accent-2" />
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-sf-text">
              {t("Vidéos & Séries")}
            </h1>
          </div>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {t("Tes vidéos et séries, et tes séries en ligne.")}
          </p>
        </div>

        {/* Boutons d'action : scan de dossier automatique & ajout de fichiers */}
        <div className="flex flex-wrap items-center gap-3">
          {/* Bouton de scan automatique avec File System Access ou Fallback HTML5 */}
          <button
            onClick={handleScanDirectory}
            disabled={isScanning}
            className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-sf-accent-deep to-sf-accent hover:from-sf-accent-deep hover:to-sf-accent-deep text-white text-sm font-semibold shadow-md flex items-center gap-2 cursor-pointer transition-transform hover:scale-102 disabled:opacity-50"
            title={t("Surveiller et scanner un dossier sur votre appareil pour détecter automatiquement les nouvelles vidéos")}
          >
            <FolderSync className={`w-4 h-4 ${isScanning ? 'animate-spin' : ''}`} />
            <span>{isScanning ? t("Analyse en cours…") : t("Surveiller & Scanner un dossier")}</span>
          </button>

          {/* Bouton d'ajout ponctuel de fichiers : sélecteur Windows (le chemin est retenu) ou, dans un navigateur, sélecteur du navigateur */}
          {native ? (
            <button
              onClick={addNativeFiles}
              disabled={isScanning}
              className="cursor-pointer px-4 py-2.5 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-white/10 dark:hover:bg-white/20 border border-transparent dark:border-white/10 text-slate-800 dark:text-white text-sm font-semibold flex items-center gap-2 transition-colors disabled:opacity-60"
            >
              <Plus className="w-4 h-4 text-sf-accent-2" />
              <span>{t("Ajouter des fichiers")}</span>
            </button>
          ) : (
          <label className="cursor-pointer px-4 py-2.5 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-white/10 dark:hover:bg-white/20 border border-transparent dark:border-white/10 text-slate-800 dark:text-sf-text text-sm font-medium flex items-center gap-2 transition-colors">
            <Plus className="w-4 h-4 text-sf-accent-2" />
            <span>{t("Ajouter des fichiers")}</span>
            <input
              type="file"
              multiple
              accept="video/*,.mkv,.mp4,.webm,.avi,.mov"
              onChange={(e) => handleFilesAdded(e.target.files)}
              className="hidden"
            />
          </label>
          )}
        </div>
      </div>

      {/* BANNIÈRE DE NOTIFICATION DU SCAN AUTOMATIQUE */}
      {scanNotification && (
        <div className="p-4 rounded-2xl bg-sf-accent/15 border border-sf-accent/40 text-sf-text text-sm flex items-center justify-between animate-in fade-in">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="w-5 h-5 text-sf-accent-2 shrink-0" />
            <span>{scanNotification}</span>
          </div>
          <button
            onClick={() => setScanNotification(null)}
            className="text-xs text-slate-400 hover:text-white px-2 py-1"
          >
            ✕
          </button>
        </div>
      )}

      {/* SOURCES DE LA VIDÉOTHÈQUE (application Windows) */}
      {native && nativeState && (nativeState.folders.length > 0 || nativeState.files.length > 0 || localVideos.some((v) => v.missing)) && (
        <div className="px-4 py-3 rounded-2xl bg-white/5 border border-slate-200/40 dark:border-sf-border text-xs text-slate-500 dark:text-slate-400 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>
              {t('{a} dossier(s) surveillé(s), {b} fichier(s) ajouté(s) un par un. La vidéothèque est revérifiée à chaque ouverture.', { a: nativeState.folders.length, b: nativeState.files.length })}
            </span>
            <span className="flex items-center gap-3">
              {localVideos.some((v) => v.missing) && (
                <button onClick={dropMissing} className="font-semibold text-amber-500 hover:underline cursor-pointer">{t('Retirer les fichiers introuvables')}</button>
              )}
              <button onClick={() => refreshNative(false)} disabled={isScanning} className="font-semibold text-sf-accent-2 hover:underline cursor-pointer flex items-center gap-1 disabled:opacity-60">
                <FolderSync className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} /> {t('Réanalyser')}
              </button>
              <button onClick={addNativeFolders} className="font-semibold text-sf-accent-2 hover:underline cursor-pointer">{t('Ajouter un dossier')}</button>
            </span>
          </div>
          {nativeState.folders.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {nativeState.folders.map((f) => (
                <span key={f} title={f} className="inline-flex items-center gap-1.5 pl-2.5 pr-1 py-1 rounded-lg bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200">
                  <FolderOpen className="w-3.5 h-3.5 text-emerald-400" /> {folderName(f)}
                  <button onClick={() => removeNativeSource(f)} className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer" aria-label={t('Ne plus surveiller {name}', { name: folderName(f) })}>✕</button>
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* BANDEAU D'ÉTAT DU DOSSIER SURVEILLÉ (navigateur) */}
      {!native && watchedFolder && (
        <div className="px-4 py-3 rounded-2xl bg-white/5 border border-slate-200/40 dark:border-sf-border flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
          <div className="flex items-center gap-2.5">
            <FolderOpen className="w-4 h-4 text-emerald-400" />
            <span>
              {t("Dossier surveillé :")} <strong className="text-white">{watchedFolder.folderName}</strong> ({watchedFolder.totalVideos} {t("vidéos indexées")})
            </span>
            <span className="text-slate-500">·</span>
            <span>
              {t("Dernière vérification :")} {new Date(watchedFolder.lastScannedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleScanDirectory}
              className="text-xs font-semibold text-sf-accent-2 hover:underline flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{t("Vérifier les nouveaux fichiers maintenant")}</span>
            </button>
          </div>
        </div>
      )}

      {/* NAVIGATION DES SOUS-ONGLETS */}
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-sf-border pb-2 overflow-x-auto">
        <button
          onClick={() => { setActiveTab('collection'); setSelectedSeries(null); }}
          className={`px-4 py-2 rounded-xl text-sm font-semibold transition-colors flex items-center gap-2 ${
            activeTab === 'collection'
              ? 'bg-sf-accent text-white shadow-md'
              : 'text-slate-600 dark:text-slate-300 hover:bg-white/10'
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>{t("Ma Vidéothèque")} ({localVideos.length})</span>
        </button>

        <button
          onClick={() => { setActiveTab('continue'); }}
          className={`px-4 py-2 rounded-xl text-sm font-semibold transition-colors flex items-center gap-2 ${
            activeTab === 'continue'
              ? 'bg-sf-accent text-white shadow-md'
              : 'text-slate-600 dark:text-slate-300 hover:bg-white/10'
          }`}
        >
          <Clock className="w-4 h-4" />
          <span>{t("Continuer à regarder")} ({continueWatching.length})</span>
        </button>

        <button
          onClick={() => { setActiveTab('dramas'); }}
          className={`px-4 py-2 rounded-xl text-sm font-semibold transition-colors flex items-center gap-2 ${
            activeTab === 'dramas'
              ? 'bg-sf-accent text-white shadow-md'
              : 'text-slate-600 dark:text-slate-300 hover:bg-white/10'
          }`}
        >
          <Tv className="w-4 h-4 text-emerald-400" />
          <span>{t("Séries en ligne")}</span>
        </button>

      </div>

      {/* BARRE DE RECHERCHE LOCALE (masquée dans l'onglet Séries en ligne, qui a son propre écran) */}
      {activeTab !== 'dramas' && (
        <div className="relative max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t("Rechercher un film, une série ou un épisode…")}
            className="w-full pl-9 pr-4 py-2 rounded-xl bg-white dark:bg-sf-sunken border border-slate-200 dark:border-sf-border text-sm text-slate-900 dark:text-sf-text placeholder-slate-400 focus:outline-none focus:border-sf-accent"
          />
        </div>
      )}

      {/* VUE 1 : MA VIDÉOTHÈQUE */}
      {activeTab === 'collection' && !selectedSeries && (
        <div className="space-y-8">
          {/* Séries reconnues automatiquement avec Saisons et Épisodes */}
          {filteredSeries.length > 0 && (
            <div className="space-y-4">
              <h2 className="text-lg font-bold text-slate-900 dark:text-sf-text flex items-center gap-2">
                <Tv className="w-5 h-5 text-sf-accent-2" />
                <span>{t("Séries télévisées")}</span>
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                {filteredSeries.map((s) => (
                  <div
                    key={s.seriesTitle}
                    onClick={() => setSelectedSeries(s)}
                    className="group bg-white dark:bg-sf-sunken border border-slate-200 dark:border-sf-border rounded-2xl p-4 cursor-pointer hover:border-sf-accent/60 hover:shadow-lg transition-all"
                  >
                    <div className="aspect-video w-full rounded-xl bg-slate-800 flex items-center justify-center overflow-hidden mb-3 relative">
                      {s.thumbnail ? (
                        <img src={s.thumbnail} alt={s.seriesTitle} className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                      ) : s.seasons[0]?.episodes[0] ? (
                        <VideoThumbnail video={s.seasons[0].episodes[0]} className="group-hover:scale-105 transition-transform" />
                      ) : (
                        <Tv className="w-10 h-10 text-slate-500" />
                      )}
                      <div className="absolute inset-0 bg-black/30 group-hover:bg-black/10 transition-colors" />
                      <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded bg-black/70 text-xs font-semibold text-white">
                        {t("{n} épisodes", { n: s.totalEpisodes })}
                      </span>
                    </div>
                    <h3 className="font-bold text-slate-900 dark:text-white truncate">
                      {s.seriesTitle}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {t("{n} saison(s)", { n: s.seasons.length })}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Section Films */}
          {filteredMovies.length > 0 && (
            <div className="space-y-4">
              <h2 className="text-lg font-bold text-slate-900 dark:text-sf-text flex items-center gap-2">
                <Film className="w-5 h-5 text-sf-accent-2" />
                <span>{t("Films et vidéos")}</span>
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                {filteredMovies.map((m) => (
                  <div
                    key={m.id}
                    onClick={() => setSelectedVideo(m)}
                    className="group bg-white dark:bg-sf-sunken border border-slate-200 dark:border-sf-border rounded-2xl p-4 cursor-pointer hover:border-sf-accent/60 hover:shadow-lg transition-all"
                  >
                    <div className="aspect-video w-full rounded-xl bg-slate-800 flex items-center justify-center overflow-hidden mb-3 relative">
                      <VideoThumbnail video={m} className="group-hover:scale-105 transition-transform" />
                      <button
                        onClick={(e) => { e.stopPropagation(); void removeVideoFromLibrary(m); }}
                        className="absolute top-2 right-2 z-10 p-2 rounded-lg bg-black/70 text-white hover:bg-rose-600 transition-colors opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
                        title={t('Retirer de la vidéothèque')}
                        aria-label={t('Retirer {name} de la vidéothèque', { name: m.title })}
                      ><Trash2 className="w-4 h-4" /></button>
                      <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
                        <div className="p-3 rounded-full bg-sf-accent text-white shadow-xl scale-95 group-hover:scale-100 transition-transform">
                          <Play className="w-6 h-6 fill-current" />
                        </div>
                      </div>
                    </div>
                    <h3 className="font-bold text-slate-900 dark:text-white truncate">
                      {m.title}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate" title={m.filePath || m.title}>
                      {m.missing ? <span className="text-amber-500 font-semibold">{t("Fichier introuvable")}</span> : (m.filePath || m.year || t("Vidéo"))}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* État vide si aucune vidéo ajoutée */}
          {localVideos.length === 0 && (
            <div className="p-12 text-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-800 max-w-lg mx-auto">
              <FolderOpen className="w-12 h-12 text-slate-400 mx-auto mb-3" />
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {t("Votre vidéothèque est vide")}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 mb-5 leading-relaxed">
                {t("Surveillez un dossier sur votre appareil pour détecter automatiquement vos films et séries, ou ajoutez vos fichiers directement.")}
              </p>

              <div className="flex flex-col sm:flex-row gap-3 justify-center">
                <button
                  onClick={handleScanDirectory}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-sf-accent-deep to-sf-accent text-white font-semibold text-xs shadow-md flex items-center justify-center gap-2 cursor-pointer"
                >
                  <FolderSync className="w-4 h-4" />
                  <span>{t("Surveiller un dossier de vidéos")}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* VUE SÉRIE LOCALE SÉLECTIONNÉE */}
      {activeTab === 'collection' && selectedSeries && (
        <div className="space-y-6 animate-in fade-in">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSelectedSeries(null)}
              className="text-xs font-semibold text-sf-accent-2 hover:underline flex items-center gap-1 cursor-pointer"
            >
              ← {t("Retour aux séries")}
            </button>
            <span className="text-slate-500">/</span>
            <span className="text-xs text-slate-300 font-bold">{selectedSeries.seriesTitle}</span>
          </div>

          <div className="p-6 rounded-2xl bg-sf-sunken border border-sf-border flex flex-col md:flex-row gap-6 items-start">
            <div className="w-32 h-44 rounded-xl bg-slate-800 flex items-center justify-center shrink-0 overflow-hidden shadow-lg">
              {selectedSeries.thumbnail ? (
                <img src={selectedSeries.thumbnail} alt={selectedSeries.seriesTitle} className="w-full h-full object-cover" />
              ) : (
                <Tv className="w-12 h-12 text-slate-600" />
              )}
            </div>

            <div className="space-y-2 flex-1">
              <h2 className="text-2xl font-bold text-white">{selectedSeries.seriesTitle}</h2>
              <p className="text-xs text-slate-400">
                {selectedSeries.seasons.length} {t("saison(s)")} · {selectedSeries.totalEpisodes} {t("épisodes détectés")}
              </p>
            </div>
          </div>

          {/* Liste des saisons et épisodes */}
          <div className="space-y-6">
            {selectedSeries.seasons.map((s) => (
              <div key={s.seasonNumber} className="space-y-3">
                <h3 className="text-base font-bold text-white">
                  {t("Saison {n}", { n: s.seasonNumber })}
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  {s.episodes.map((ep) => (
                    <div
                      key={ep.id}
                      onClick={() => setSelectedVideo(ep)}
                      className="p-3 rounded-xl bg-white dark:bg-sf-sunken border border-slate-200 dark:border-sf-border hover:border-sf-accent transition-all cursor-pointer flex items-center gap-3 group"
                    >
                      <div className="w-16 h-12 rounded-lg bg-slate-900 flex items-center justify-center shrink-0 overflow-hidden">
                        <VideoThumbnail video={ep} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h4 className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {ep.episodeTitle || `${t("Épisode")} ${ep.episode || '?'}`}
                        </h4>
                        <p className="text-[11px] text-slate-500 truncate" title={ep.filePath}>
                          {ep.filePath || ep.title}
                        </p>
                      </div>
                      <button onClick={(e) => { e.stopPropagation(); void removeVideoFromLibrary(ep); }} className="p-2 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10" title={t('Retirer de la vidéothèque')} aria-label={t('Retirer de la vidéothèque')}>
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* VUE 2 : CONTINUER À REGARDER */}
      {activeTab === 'continue' && (
        <div className="space-y-4">
          <h2 className="text-lg font-bold text-slate-900 dark:text-sf-text flex items-center gap-2">
            <Clock className="w-5 h-5 text-sf-accent-2" />
            <span>{t("Reprendre la lecture")}</span>
          </h2>

          {continueWatching.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {continueWatching.map((item) => (
                <div
                  key={item.id}
                  onClick={() => setSelectedVideo(item)}
                  className="bg-white dark:bg-sf-sunken border border-slate-200 dark:border-sf-border rounded-2xl p-4 cursor-pointer hover:border-sf-accent transition-all group"
                >
                  <div className="aspect-video w-full rounded-xl bg-slate-800 flex items-center justify-center overflow-hidden mb-3 relative">
                    <VideoThumbnail video={item} />
                    <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                      <div className="p-3 rounded-full bg-sf-accent text-white">
                        <Play className="w-5 h-5 fill-current ml-0.5" />
                      </div>
                    </div>
                  </div>
                  <h3 className="font-bold text-sm text-slate-900 dark:text-white truncate">
                    {item.title}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {item.seriesTitle ? `${item.seriesTitle} · S${item.season}E${item.episode}` : t("Film")}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-12 text-center text-slate-400 text-xs">
              <Clock className="w-8 h-8 text-slate-600 mx-auto mb-2" />
              <p>{t("Aucune vidéo en cours de visionnage.")}</p>
            </div>
          )}
        </div>
      )}

      {/* VUE 3 : SÉRIES EN LIGNE (sources ajoutées par l'utilisateur) */}
      {activeTab === 'dramas' && (
        <OnlineSeries onPlay={(v, pool) => { setSeriesPool(pool); setSelectedVideo(v); }} />
      )}

      {/* VUE 4 : INTERNET ARCHIVE (EXPLORATION COMPLÈTE & TÉLÉCHARGEMENT LÉGAL) */}

      {/* MODAL DU LECTEUR VIDÉO IMMERSIF (LECTURE INTÉGRÉE DANS L'APP SANS REDIRECTION) */}
      {selectedVideo && (
        <VideoPlayerModal
          video={selectedVideo}
          allVideos={[...localVideos, ...seriesPool]}
          onClose={() => setSelectedVideo(null)}
          onSelectVideo={(v) => setSelectedVideo(v)}
        />
      )}

    </div>
  );
};
