import { t as tr } from '../i18n';
import React, { useState, useEffect } from 'react';
import { usePlayer } from '../context/PlayerContext';
import { Track } from '../types';
import { searchYouTube, searchJamendo, getYouTubeVideoDetails, searchErrors } from '../services/api';
import { extractYouTubeId, formatTime } from '../utils/lyrics';
import { extractPlaylistId } from '../services/ytPlaylist';
import { getAllLocalAudioFiles } from '../services/db';
import { searchArchive, itemToPendingTrack, fetchArchiveDetails } from '../services/internetArchive';
import { ArchiveDetailModal } from '../components/ArchiveDetailModal';
import {
  Search,
  Play,
  Plus,
  Heart,
  DownloadCloud,
  CheckCircle2,
  Filter,
  Youtube,
  Music,
  HardDrive,
  Link2,
  Clock,
  Sparkles,
  ArrowRight,
} from 'lucide-react';
import { MediaImage } from '../components/MediaImage';
import { AddToPlaylistButton } from '../components/AddToPlaylistButton';
import { localFileToTrack } from '../services/localLibrary';

export const SearchView: React.FC = () => {
  const {
    playTrack,
    addToQueue,
    isFavorite,
    toggleFavorite,
    downloadTrackForOffline,
    offlineTrackIds,
    settings,
    setActiveView,
  } = usePlayer();

  const [searchQuery, setSearchQuery] = useState('');
  // La recherche ne part qu'à la validation (Entrée / bouton) : chaque recherche YouTube coûte du quota
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'youtube' | 'jamendo' | 'archive' | 'local'>('all');
  const [durationFilter, setDurationFilter] = useState<'all' | 'short' | 'medium' | 'long'>('all');
  const [directUrl, setDirectUrl] = useState('');
  const [urlMessage, setUrlMessage] = useState<string | null>(null);
  const [archiveOpen, setArchiveOpen] = useState<string | null>(null);
  const [archiveInfo, setArchiveInfo] = useState('');
  const [downloadingResultId, setDownloadingResultId] = useState<string | null>(null);

  const [isLoading, setIsLoading] = useState(false);
  const [results, setResults] = useState<Track[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [ytError, setYtError] = useState<string | null>(null);

  // Recherche demandée depuis la recherche rapide (Ctrl+K)
  useEffect(() => {
    const take = () => {
      try {
        const q = sessionStorage.getItem('sf_pending_search');
        if (q) {
          sessionStorage.removeItem('sf_pending_search');
          setSearchQuery(q);
          setSubmittedQuery(q);
        }
      } catch {
        // ignore
      }
    };
    take();
    window.addEventListener('sf_pending_search', take);
    return () => window.removeEventListener('sf_pending_search', take);
  }, []);

  // Lance la recherche pour la requête validée
  useEffect(() => {
    if (!submittedQuery.trim()) {
      setResults([]);
      setHasSearched(false);
      return;
    }

    let cancelled = false;
    (async () => {
      setIsLoading(true);
      setHasSearched(true);

      try {
        const promises: Promise<Track[]>[] = [];
        setArchiveInfo('');

        // YouTube search
        if (sourceFilter === 'all' || sourceFilter === 'youtube') {
          promises.push(searchYouTube(submittedQuery, settings.youtubeApiKey, durationFilter));
        }

        // Jamendo search
        if (sourceFilter === 'all' || sourceFilter === 'jamendo') {
          promises.push(searchJamendo(submittedQuery, settings.jamendoClientId));
        }

        // Internet Archive search (Musique & audio libres et du domaine public)
        if (sourceFilter === 'all' || sourceFilter === 'archive') {
          promises.push(
            searchArchive({ query: submittedQuery, media: 'audio', want: 12 })
              .then((res) => {
                setArchiveInfo(res.hidden > 0 && res.items.length === 0 ? tr("Internet Archive : aucun résultat libre pour cette recherche (les enregistrements protégés sont écartés).") : '');
                return res.items.map(itemToPendingTrack);
              })
              .catch((e) => {
                setArchiveInfo(e?.message ? tr(e.message) : '');
                return [] as Track[];
              })
          );
        }

        // Local search
        if (sourceFilter === 'all' || sourceFilter === 'local') {
          const localFiles = await getAllLocalAudioFiles();
          const q = submittedQuery.toLowerCase();
          const matchedLocal: Track[] = localFiles
            .filter(
              (f) =>
                f.title.toLowerCase().includes(q) ||
                f.artist.toLowerCase().includes(q) ||
                (f.album || '').toLowerCase().includes(q)
            )
            .map(localFileToTrack);
          promises.push(Promise.resolve(matchedLocal));
        }

        const rawResults = await Promise.all(promises);
        let combined = rawResults.flat();

        // Apply duration filter client-side if needed
        if (durationFilter === 'short') {
          combined = combined.filter((t) => t.source === 'youtube' || (t.duration > 0 && t.duration < 240));
        } else if (durationFilter === 'medium') {
          combined = combined.filter((t) => t.source === 'youtube' || (t.duration >= 240 && t.duration <= 600));
        } else if (durationFilter === 'long') {
          combined = combined.filter((t) => t.source === 'youtube' || t.duration > 600);
        }

        if (cancelled) return;
        setResults(combined);
        setYtError(sourceFilter === 'all' || sourceFilter === 'youtube' ? searchErrors.youtube ?? null : null);
      } catch (err) {
        console.error('Search error:', err);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [submittedQuery, sourceFilter, durationFilter, settings.youtubeApiKey, settings.jamendoClientId]);

  // Envoie les fichiers explicitement téléchargeables vers le gestionnaire Electron central.
  const addToDownloadCenter = async (track: Track) => {
    const url = track.downloadUrl;
    const downloads = (window as any).sf?.downloads;
    if (!url || !downloads?.add) {
      setUrlMessage(tr("Le téléchargement direct n'est pas proposé par cette source."));
      return;
    }
    try {
      await downloads.add(url, `${track.artist} - ${track.title}`);
      setUrlMessage(tr("Téléchargement ajouté au Centre de téléchargement."));
      setActiveView('downloads');
    } catch (err: any) {
      setUrlMessage(err?.message || tr("Impossible de démarrer le téléchargement."));
    }
  };

  // Télécharge directement le premier fichier audio compatible d'un résultat Internet Archive.
  // Les résultats de recherche sont des fiches : on résout d'abord la fiche pour obtenir l'URL réelle du fichier.
  const downloadArchiveResult = async (track: Track) => {
    if (!track.archiveId || downloadingResultId) return;
    const downloads = (window as any).sf?.downloads;
    if (!downloads?.add) {
      setUrlMessage(tr("Le Centre de téléchargement n'est pas disponible dans cette session."));
      return;
    }
    setDownloadingResultId(track.id);
    setUrlMessage(null);
    try {
      const details = await fetchArchiveDetails(track.archiveId);
      const file = details.audio?.[0];
      if (!file?.url) {
        setUrlMessage(tr("Aucun fichier audio téléchargeable n'est disponible pour cet élément."));
        return;
      }
      const extension = file.name.includes('.') ? file.name.slice(file.name.lastIndexOf('.')) : '';
      const label = `${track.artist} - ${file.title || track.title}${extension}`;
      await downloads.add(file.url, label);
      setUrlMessage(tr("Téléchargement ajouté au Centre de téléchargement."));
      setActiveView('downloads');
    } catch (err: any) {
      setUrlMessage(err?.message || tr("Impossible de récupérer le fichier depuis Internet Archive."));
    } finally {
      setDownloadingResultId(null);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittedQuery(searchQuery.trim());
  };

  // Handle direct YouTube URL paste
  const handleDirectUrlSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!directUrl.trim()) return;

    // Lien de playlist sans vidéo précise : on l'oriente vers l'import (onglet Playlists)
    try {
      if (/\/playlist\?/i.test(directUrl) && extractPlaylistId(directUrl)) {
        setUrlMessage(tr("C'est un lien de playlist : va dans l'onglet Playlists puis « Importer YouTube » pour la copier."));
        return;
      }
    } catch (err) {
      setUrlMessage(err instanceof Error ? err.message : tr("Lien non valide."));
      return;
    }

    const videoId = extractYouTubeId(directUrl);
    if (!videoId) {
      setUrlMessage('Lien YouTube ou ID non reconnu. Exemple : https://youtube.com/watch?v=...');
      return;
    }

    setUrlMessage(tr("Chargement du morceau..."));
    try {
      const details = await getYouTubeVideoDetails(videoId, settings.youtubeApiKey);
      if (details) {
        setUrlMessage(null);
        setDirectUrl('');
        playTrack(details, [details], 0);
      } else {
        setUrlMessage(tr("Impossible de charger les détails de cette vidéo."));
      }
    } catch {
      setUrlMessage(tr("Erreur lors du chargement de la vidéo."));
    }
  };

  const sampleTags = ['Lofi', 'Jazz', 'Pop', 'Acoustique', 'Classique', 'Rock', 'Électro', 'Hip-Hop'];

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 space-y-8 select-none">
      {/* Search Header */}
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-sf-text">
          {tr("Recherche Avancée")}
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          {tr("Explorez YouTube, la musique libre Creative Commons et vos morceaux locaux sans interruption.")}
        </p>
      </div>

      {/* Main Search Input & Direct Link Bar */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Keyword Search */}
        <form onSubmit={handleSearchSubmit} className="lg:col-span-2 relative">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 dark:text-slate-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              if (!e.target.value.trim()) setSubmittedQuery('');
            }}
            placeholder={tr("Rechercher par titre, artiste, genre… puis Entrée")}
            aria-label={tr("Rechercher")}
            className="w-full pl-12 pr-28 py-3 bg-white dark:bg-sf-sunken border border-slate-200 dark:border-sf-border rounded-xl text-slate-900 dark:text-sf-text placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-sf-accent focus:ring-2 focus:ring-sf-accent-2/20 transition-all text-sm shadow-xs"
          />
          <button
            type="submit"
            className="absolute right-1.5 top-1.5 bottom-1.5 px-4 bg-gradient-to-r from-sf-accent-deep via-sf-accent-deep to-sf-accent text-white rounded-lg text-xs font-semibold hover:opacity-95 transition-all shadow-sm cursor-pointer"
          >
            {tr("Rechercher")}
          </button>
        </form>

        {/* Direct YouTube URL Player */}
        <form onSubmit={handleDirectUrlSubmit} className="relative flex">
          <Link2 className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 dark:text-slate-500" />
          <input
            type="text"
            value={directUrl}
            onChange={(e) => {
              setDirectUrl(e.target.value);
              setUrlMessage(null);
            }}
            placeholder={tr("Coller un lien YouTube...")}
            className="w-full pl-10 pr-24 py-3 bg-white dark:bg-sf-sunken border border-slate-200 dark:border-sf-border rounded-xl text-slate-900 dark:text-sf-text placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-sf-accent focus:ring-2 focus:ring-sf-accent-2/20 transition-all text-sm shadow-xs"
          />
          <button
            type="submit"
            className="absolute right-1.5 top-1.5 bottom-1.5 px-3 bg-gradient-to-r from-sf-accent-deep via-sf-accent-deep to-sf-accent text-white rounded-lg text-xs font-semibold hover:opacity-95 transition-all flex items-center gap-1 shadow-sm cursor-pointer"
          >
            <span>{tr("Lire")}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </form>
      </div>

      {urlMessage && (
        <p className="text-xs text-sf-accent-2 dark:text-sf-accent-2 -mt-2">{urlMessage}</p>
      )}

      {/* Advanced Filters */}
      <div className="flex flex-wrap items-center justify-between gap-4 p-3 bg-slate-100/70 dark:bg-sf-sunken/80 rounded-xl border border-slate-200/60 dark:border-sf-border text-xs">
        {/* Source Segmented Control */}
        <div className="flex items-center gap-1">
          <span className="text-slate-500 dark:text-slate-400 font-medium mr-1 flex items-center gap-1">
            <Filter className="w-3.5 h-3.5" /> Source :
          </span>
          {(
            [
              { id: 'all', label: 'Toutes' },
              { id: 'youtube', label: 'YouTube' },
              { id: 'jamendo', label: 'Musique Libre' },
              { id: 'archive', label: 'Internet Archive' },
              { id: 'local', label: 'Local' },
            ] as const
          ).map((src) => (
            <button
              key={src.id}
              onClick={() => setSourceFilter(src.id)}
              className={`px-3 py-1.5 rounded-lg font-medium transition-colors cursor-pointer ${
                sourceFilter === src.id
                  ? 'bg-gradient-to-r from-sf-accent-deep to-sf-accent text-white shadow-xs font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-sf-accent dark:hover:text-sf-accent-2'
              }`}
            >
              {tr(src.label)}
            </button>
          ))}
        </div>

        {/* Duration Segmented Control */}
        <div className="flex items-center gap-1">
          <span className="text-slate-500 dark:text-slate-400 font-medium mr-1 flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" /> Durée :
          </span>
          {(
            [
              { id: 'all', label: 'Toutes' },
              { id: 'short', label: '< 4 min' },
              { id: 'medium', label: '4-10 min' },
              { id: 'long', label: '> 10 min' },
            ] as const
          ).map((dur) => (
            <button
              key={dur.id}
              onClick={() => setDurationFilter(dur.id)}
              className={`px-3 py-1.5 rounded-lg font-medium transition-colors cursor-pointer ${
                durationFilter === dur.id
                  ? 'bg-gradient-to-r from-sf-accent-deep to-sf-accent text-white shadow-xs font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-sf-accent dark:hover:text-sf-accent-2'
              }`}
            >
              {tr(dur.label)}
            </button>
          ))}
        </div>
      </div>

      {/* Quick Search Tag Suggestions (when no query) */}
      {!searchQuery && (
        <div className="space-y-3">
          <span className="text-xs font-semibold text-sf-accent dark:text-sf-accent-2 uppercase tracking-wider block">
            {tr("Suggestions d'ambiance")}
          </span>
          <div className="flex flex-wrap gap-2">
            {sampleTags.map((tag) => (
              <button
                key={tag}
                onClick={() => {
                  setSearchQuery(tag);
                  setSubmittedQuery(tag);
                }}
                className="px-3.5 py-1.5 bg-white dark:bg-sf-surface hover:bg-blue-50/50 dark:hover:bg-sf-raised border border-slate-200 dark:border-sf-border hover:border-sf-accent/40 rounded-lg text-xs font-medium text-slate-700 dark:text-sf-text transition-all cursor-pointer"
              >
                {tag}
              </button>
            ))}
          </div>
        </div>
      )}

      {ytError && hasSearched && !isLoading && (
        <div className="mb-4 px-4 py-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300">
          {ytError}
        </div>
      )}

      {/* Results List */}
      <div>
        {isLoading ? (
          <div className="py-16 flex flex-col items-center justify-center text-slate-400 gap-3">
            <div className="w-7 h-7 border-2 border-sf-accent-deep border-t-sf-accent-2 rounded-full animate-spin" />
            <p className="text-sm text-slate-400">{tr("Recherche en cours...")}</p>
          </div>
        ) : hasSearched && results.length === 0 ? (
          <div className="py-16 text-center text-slate-400 space-y-2">
            <p className="text-base font-semibold text-slate-700 dark:text-sf-text">
              Aucun résultat pour « {submittedQuery} »
            </p>
            <p className="text-xs max-w-sm mx-auto text-slate-500 dark:text-slate-400">
              {tr("Vérifiez votre clé YouTube Data API dans les paramètres ou tentez une autre requête.")}
            </p>
          </div>
        ) : results.length > 0 ? (
          <div className="space-y-2">
            {archiveInfo && <p className="text-xs text-amber-500 mb-2" role="status">{archiveInfo}</p>}
            <p className="text-xs font-medium text-slate-400 mb-3">
              {results.length} résultat{results.length > 1 ? 's' : ''} trouvé{results.length > 1 ? 's' : ''}
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {results.map((track, idx) => {
                const downloaded = offlineTrackIds.has(track.id);
                const favorited = isFavorite(track);

                return (
                  <div
                    key={track.id}
                    className="group flex items-center justify-between gap-3 p-3 bg-white dark:bg-sf-surface hover:bg-blue-50/30 dark:hover:bg-sf-raised rounded-xl border border-slate-200/80 dark:border-sf-border hover:border-sf-accent/40 transition-all shadow-xs"
                  >
                    {/* Thumbnail & Title */}
                    <div
                      onClick={() => (track.source === 'archive' && track.archiveId && !track.audioUrl ? setArchiveOpen(track.archiveId) : playTrack(track, results, idx))}
                      className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer"
                    >
                      <div className="relative w-12 h-12 rounded-lg overflow-hidden bg-slate-100 dark:bg-sf-sunken shrink-0 border border-transparent dark:border-sf-border">
                        <MediaImage
                          src={track.thumbnail}
                          alt={track.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                          iconSize="sm"
                        />
                        <div className="absolute inset-0 bg-sf-sunken/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                          <Play className="w-5 h-5 text-white fill-current" />
                        </div>
                      </div>

                      <div className="min-w-0 flex-1">
                        <h4 className="text-sm font-semibold truncate text-slate-900 dark:text-sf-text group-hover:text-sf-accent dark:group-hover:text-sf-accent-2 transition-colors">
                          {track.title}
                        </h4>
                        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          <span className="truncate">{track.artist}</span>
                          <span aria-hidden="true">·</span>
                          <span className="capitalize">{track.source}</span>
                          {track.duration > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono">{formatTime(track.duration)}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => toggleFavorite(track)}
                        className={`p-2 rounded-lg transition-colors cursor-pointer ${
                          favorited ? 'text-rose-500' : 'text-slate-400 hover:text-slate-700 dark:hover:text-sf-text'
                        }`}
                        title={favorited ? tr("Retirer des favoris") : tr("Favori")}
                        aria-label={tr("Ajouter aux favoris")}
                      >
                        <Heart className={`w-4 h-4 ${favorited ? 'fill-rose-500' : ''}`} />
                      </button>

                      <AddToPlaylistButton track={track} />
                      <button
                        onClick={() => addToQueue(track)}
                        className="p-2 text-slate-400 hover:text-sf-accent dark:hover:text-sf-accent-2 rounded-lg transition-colors cursor-pointer"
                        title={tr("Ajouter à la file d'attente")}
                        aria-label={tr("Ajouter à la file")}
                      >
                        <Plus className="w-4 h-4" />
                      </button>

                      {track.source === 'archive' && track.archiveId && (
                        <>
                          <button
                            onClick={() => void downloadArchiveResult(track)}
                            disabled={!!downloadingResultId}
                            className="p-2 rounded-lg transition-colors cursor-pointer text-amber-500 hover:text-amber-400 hover:bg-amber-500/10 disabled:opacity-40 disabled:cursor-wait"
                            title={tr("Télécharger directement le premier fichier audio compatible")}
                            aria-label={tr("Télécharger dans le Centre de téléchargement")}
                          >
                            {downloadingResultId === track.id ? <span className="block w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" /> : <DownloadCloud className="w-4 h-4" />}
                          </button>
                          <button
                            onClick={() => setArchiveOpen(track.archiveId!)}
                            className="px-2.5 py-1.5 text-xs font-semibold text-amber-500 hover:text-amber-400 hover:bg-amber-500/10 rounded-lg transition-colors cursor-pointer"
                            title={tr("Afficher les pistes, les licences et les autres fichiers")}
                            aria-label={tr("Ouvrir les détails de cet élément")}
                          >
                            {tr("Détails")}
                          </button>
                        </>
                      )}

                      {track.source === 'jamendo' && (
                        <button
                          onClick={() => track.downloadUrl ? void addToDownloadCenter(track) : setUrlMessage(tr("Cette piste Jamendo n'autorise pas le téléchargement direct."))}
                          disabled={!track.downloadUrl}
                          className="p-2 rounded-lg transition-colors text-slate-400 hover:text-sf-accent dark:hover:text-sf-accent-2 disabled:opacity-35 disabled:cursor-not-allowed"
                          title={track.downloadUrl ? tr("Télécharger le fichier sur l’ordinateur") : tr("Téléchargement non autorisé pour cette piste")}
                          aria-label={tr("Télécharger dans le Centre de téléchargement")}
                        >
                          <DownloadCloud className="w-4 h-4" />
                        </button>
                      )}

                      {track.source === 'youtube' && (
                        <button
                          type="button"
                          disabled
                          className="p-2 rounded-lg text-slate-500 opacity-40 cursor-not-allowed"
                          title={tr("Le téléchargement des flux YouTube n'est pas pris en charge. Utilise une source qui autorise le téléchargement.")}
                          aria-label={tr("Téléchargement non disponible pour YouTube")}
                        >
                          <DownloadCloud className="w-4 h-4" />
                        </button>
                      )}
                      {track.source !== 'youtube' && track.source !== 'archive' && track.source !== 'jamendo' && (
                        <button
                          onClick={() => downloadTrackForOffline(track)}
                          className={`p-2 rounded-lg transition-colors cursor-pointer ${downloaded ? 'text-sf-accent-2' : 'text-slate-400 hover:text-slate-700 dark:hover:text-sf-text'}`}
                          title={downloaded ? 'Disponible hors-ligne' : tr("Garder hors-ligne")}
                          aria-label={tr("Garder pour écoute hors-ligne")}
                        >
                          {downloaded ? <CheckCircle2 className="w-4 h-4" /> : <DownloadCloud className="w-4 h-4" />}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>
      {archiveOpen && <ArchiveDetailModal identifier={archiveOpen} onClose={() => setArchiveOpen(null)} />}
    </div>
  );
};
