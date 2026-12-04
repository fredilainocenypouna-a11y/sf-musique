import { t as tr } from '../i18n';
import React, { useState, useEffect } from 'react';
import { usePlayer } from '../context/PlayerContext';
import { hasDesktopBridge, toggleMiniPlayer } from '../utils/mini';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Shuffle,
  Repeat,
  Repeat1,
  Volume2,
  VolumeX,
  Volume1,
  Heart,
  ListMusic,
  Tv,
  PictureInPicture2,
  Subtitles,
  DownloadCloud,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Music2,
  X,
} from 'lucide-react';
import { MediaImage } from './MediaImage';
import { AddToPlaylistButton } from './AddToPlaylistButton';
import { SleepTimerButton } from './SleepTimerButton';
import { PlaybackRateButton } from './PlaybackRateButton';
import { EqualizerButton } from './EqualizerButton';
import { PlaybackProgress, PlaybackClock } from './PlaybackProgress';
import { LegalSourceModal } from './LegalSourceModal';
import { Visualizer } from './Visualizer';
import { isGraphAttached, fxSupported } from '../services/audioFx';

export const PlayerBar: React.FC = () => {
  const {
    currentTrack,
    isPlaying,
    volume,
    isMuted,
    isShuffle,
    repeatMode,
    isVideoMode,
    lastError,
    togglePlay,
    nextTrack,
    prevTrack,
    seek,
    setVolume,
    toggleMute,
    toggleShuffle,
    cycleRepeat,
    toggleVideoMode,
    isFavorite,
    toggleFavorite,
    isLyricsOpen,
    setIsLyricsOpen,
    isNowPlayingOpen,
    setIsNowPlayingOpen,
    isQueueOpen,
    setIsQueueOpen,
    downloadTrackForOffline,
    offlineTrackIds,
  } = usePlayer();

  const [isDownloading, setIsDownloading] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [showLegal, setShowLegal] = useState(false);

  // Auto-dismiss toast notice after 5 seconds
  useEffect(() => {
    if (lastError) {
      setToastMessage(lastError);
      const timer = setTimeout(() => setToastMessage(null), 5000);
      return () => clearTimeout(timer);
    }
  }, [lastError]);

  const handleDownload = async () => {
    if (!currentTrack || isDownloading) return;
    setIsDownloading(true);
    await downloadTrackForOffline(currentTrack);
    setIsDownloading(false);
  };

  const isDownloaded = currentTrack ? offlineTrackIds.has(currentTrack.id) : false;
  const favorited = currentTrack ? isFavorite(currentTrack) : false;

  return (
    <>
    <footer data-sf-playerbar="true" className="fixed bottom-2 md:bottom-3 left-2 right-2 md:left-[calc(var(--sf-sidebar-w)+0.75rem)] md:right-3 h-[84px] sf-glass rounded-2xl border border-slate-200/80 dark:border-sf-border shadow-[0_18px_50px_-18px_rgba(0,0,0,0.55)] z-40 px-4 md:px-6 flex flex-col justify-center select-none transition-[left,colors] duration-300">
      <div className="absolute inset-0 rounded-2xl overflow-hidden pointer-events-none" aria-hidden="true">
        <div className="sf-player-halo" />
      </div>
      {/* Auto Fallback & Error Toast Notice */}
      <div
        className={`absolute -top-10 left-4 right-4 md:left-1/2 md:-translate-x-1/2 md:w-auto max-w-xl bg-white/95 dark:bg-sf-sunken/95 text-slate-800 dark:text-sf-text border border-sf-accent/30 text-xs px-3 py-1.5 rounded-lg flex items-center justify-between gap-3 shadow-lg backdrop-blur-md transition-opacity duration-200 z-50 ${
          toastMessage ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div className="flex items-center gap-2 truncate">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 text-sf-accent-2" />
          <span className="truncate">{toastMessage || ''}</span>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {currentTrack?.youtubeId && (
            <a
              href={`https://www.youtube.com/watch?v=${currentTrack.youtubeId}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold hover:underline text-sf-accent dark:text-sf-accent-2 whitespace-nowrap"
            >
              <ExternalLink className="w-3 h-3" />
              <span>{tr("Ouvrir sur YouTube")}</span>
            </a>
          )}
          {currentTrack?.source === 'youtube' && (
            <button
              onClick={() => setShowLegal(true)}
              className="inline-flex items-center gap-1 font-semibold text-sf-accent-2 hover:underline whitespace-nowrap cursor-pointer"
            >
              <Music2 className="w-3 h-3" />
              <span>{tr("Source libre")}</span>
            </button>
          )}
          <button
            onClick={() => setToastMessage(null)}
            className="p-0.5 hover:text-slate-900 dark:hover:text-white rounded"
            aria-label={tr("Fermer l'alerte")}
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Barre de progression (composant isolé : ne re-rend pas tout le lecteur) */}
      <PlaybackProgress trackId={currentTrack?.id} trackDuration={currentTrack?.duration} onSeek={seek} />

      <div className="flex items-center justify-between gap-4 h-full">
        {/* Left zone: Current track info */}
        <div data-zone="left" className="flex items-center gap-3 w-1/4 min-w-[160px] max-w-[280px]">
          <button
            onClick={() => {
              if (!currentTrack) return;
              setIsLyricsOpen(false);
              setIsNowPlayingOpen(!isNowPlayingOpen);
            }}
            className="shrink-0 rounded-xl cursor-pointer hover:opacity-90 transition-opacity relative group/cover"
            title={tr("Ouvrir l'écran En lecture")}
            aria-label={tr("Ouvrir l'écran En lecture")}
          >
            <MediaImage
              src={currentTrack?.thumbnail}
              alt={currentTrack?.title || 'Miniature'}
              className="w-14 h-14 rounded-xl object-cover shadow-lg shrink-0 border border-transparent dark:border-white/10 transition-transform duration-300 group-hover/cover:scale-[1.03]"
              iconSize="sm"
            />
            {isPlaying && (
              <span className="absolute -bottom-1 -right-1 px-1 py-0.5 rounded-md bg-sf-bg/90 border border-sf-accent/50 text-sf-accent-2" aria-hidden="true">
                <span className="sf-eq inline-flex items-end gap-[2px] h-2.5"><span /><span /><span /></span>
              </span>
            )}
          </button>

          <div className="min-w-0 flex-1 cursor-pointer" onClick={() => {
            if (!currentTrack) return;
            setIsLyricsOpen(false);
            setIsNowPlayingOpen(!isNowPlayingOpen);
          }}>
            <h3 className="text-sm font-semibold truncate text-slate-900 dark:text-sf-text">
              {currentTrack?.title || tr("Aucun titre en cours")}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {currentTrack?.artist || tr("Sélectionnez un morceau")}
            </p>
          </div>

          {currentTrack && (
            <div className="hidden xl:block w-12 h-7 opacity-80 pointer-events-none shrink-0" aria-hidden="true">
              <Visualizer
                playing={isPlaying}
                style="bars"
                decorative={!fxSupported() || !isGraphAttached()}
                className="w-full h-full"
              />
            </div>
          )}

          {currentTrack && (
            <div className="flex items-center gap-1 shrink-0">
              <button
                onClick={() => toggleFavorite(currentTrack)}
                className={`p-1.5 rounded-full transition-colors ${
                  favorited
                    ? 'text-rose-500 hover:text-rose-600'
                    : 'text-slate-400 hover:text-slate-700 dark:hover:text-sf-text'
                }`}
                title={favorited ? tr("Retirer des favoris") : tr("Ajouter aux favoris")}
                aria-label={favorited ? tr("Retirer des favoris") : tr("Ajouter aux favoris")}
              >
                <Heart className={`w-4 h-4 ${favorited ? 'fill-rose-500' : ''}`} />
              </button>
              <AddToPlaylistButton track={currentTrack} className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-sf-text transition-colors cursor-pointer" />

              {currentTrack.source !== 'youtube' && currentTrack.source !== 'radio' && (
              <button
                onClick={handleDownload}
                disabled={isDownloading}
                className={`p-1.5 rounded-full transition-colors ${
                  isDownloaded
                    ? 'text-sf-accent-2'
                    : 'text-slate-400 hover:text-slate-700 dark:hover:text-sf-text'
                }`}
                title={isDownloaded ? 'Disponible hors-ligne' : tr("Télécharger hors-ligne")}
                aria-label={isDownloaded ? 'Disponible hors-ligne' : tr("Télécharger hors-ligne")}
              >
                {isDownloaded ? (
                  <CheckCircle2 className="w-4 h-4" />
                ) : (
                  <DownloadCloud className={`w-4 h-4 ${isDownloading ? 'animate-bounce text-sf-accent-2' : ''}`} />
                )}
              </button>
              )}
            </div>
          )}
        </div>

        {/* Center zone: Controls & Times */}
        <div data-zone="center" className="flex flex-col items-center gap-1 flex-1 max-w-lg">
          <div className="flex items-center gap-3">
            <button
              onClick={toggleShuffle}
              className={`p-2 rounded-lg transition-colors ${
                isShuffle
                  ? 'text-sf-accent-deep dark:text-sf-accent-2 bg-blue-50 dark:bg-sf-surface border border-sf-accent/30'
                  : 'text-slate-400 hover:text-slate-700 dark:hover:text-sf-text'
              }`}
              title={tr("Lecture aléatoire")}
              aria-label={tr("Lecture aléatoire")}
            >
              <Shuffle className="w-4 h-4" />
            </button>

            <button
              onClick={prevTrack}
              className="p-2 text-slate-600 dark:text-slate-300 hover:text-sf-accent dark:hover:text-sf-accent-2 transition-colors"
              title={tr("Morceau précédent")}
              aria-label={tr("Morceau précédent")}
            >
              <SkipBack className="w-5 h-5 fill-current" />
            </button>

            <button
              onClick={togglePlay}
              className="w-10 h-10 rounded-full bg-gradient-to-r from-sf-accent-deep to-sf-accent hover:from-sf-accent-deep hover:to-sf-accent-2 text-white flex items-center justify-center hover:scale-105 active:scale-95 transition-all shadow-[0_0_15px_rgba(0,128,255,0.4)]"
              title={isPlaying ? 'Pause' : 'Lecture'}
              aria-label={isPlaying ? 'Pause' : 'Lecture'}
            >
              {isPlaying ? (
                <Pause className="w-5 h-5 fill-current" />
              ) : (
                <Play className="w-5 h-5 fill-current translate-x-0.5" />
              )}
            </button>

            <button
              onClick={nextTrack}
              className="p-2 text-slate-600 dark:text-slate-300 hover:text-sf-accent dark:hover:text-sf-accent-2 transition-colors"
              title={tr("Morceau suivant")}
              aria-label={tr("Morceau suivant")}
            >
              <SkipForward className="w-5 h-5 fill-current" />
            </button>

            <button
              onClick={cycleRepeat}
              className={`p-2 rounded-lg transition-colors ${
                repeatMode !== 'off'
                  ? 'text-sf-accent-deep dark:text-sf-accent-2 bg-blue-50 dark:bg-sf-surface border border-sf-accent/30'
                  : 'text-slate-400 hover:text-slate-700 dark:hover:text-sf-text'
              }`}
              title={tr("Répétition : {mode}", { mode: tr(repeatMode === 'off' ? "désactivée" : repeatMode === 'all' ? "toute la file" : "ce titre") })}
              aria-label={tr("Répétition : {mode}", { mode: tr(repeatMode === 'off' ? "désactivée" : repeatMode === 'all' ? "toute la file" : "ce titre") })}
            >
              {repeatMode === 'one' ? <Repeat1 className="w-4 h-4" /> : <Repeat className="w-4 h-4" />}
            </button>
          </div>

          <PlaybackClock trackId={currentTrack?.id} trackDuration={currentTrack?.duration} />
        </div>

        {/* Right zone: Video PiP, Lyrics, Queue, Volume */}
        <div data-zone="right" className="flex items-center justify-end gap-2 w-1/4 min-w-[160px]">
          {hasDesktopBridge() && (
            <button
              onClick={toggleMiniPlayer}
              className="p-2 rounded-lg transition-colors text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-sf-text"
              title={tr("Mini-lecteur flottant (au premier plan)")}
              aria-label={tr("Mini-lecteur")}
            >
              <PictureInPicture2 className="w-4 h-4" />
            </button>
          )}

          {/* Titre YouTube restreint : toujours proposer d'ouvrir la source ou une alternative légale */}
          {currentTrack?.youtubeId && (
            <a
              href={`https://www.youtube.com/watch?v=${currentTrack.youtubeId}`}
              target="_blank"
              rel="noopener noreferrer"
              className="p-2 rounded-lg transition-colors text-slate-500 hover:text-rose-500 dark:text-slate-400 dark:hover:text-rose-400"
              title={tr("Ouvrir sur YouTube")}
              aria-label={tr("Ouvrir sur YouTube")}
            >
              <ExternalLink className="w-4 h-4" />
            </a>
          )}
          {currentTrack?.source === 'youtube' && (
            <button
              onClick={() => setShowLegal(true)}
              className="p-2 rounded-lg transition-colors text-slate-500 hover:text-sf-accent-2 dark:text-slate-400 dark:hover:text-sf-accent-2"
              title={tr("Écouter sur une source libre")}
              aria-label={tr("Écouter sur une source libre")}
            >
              <Music2 className="w-4 h-4" />
            </button>
          )}

          {/* Mode Video / Mode Audio background toggle */}
          {currentTrack?.source === 'youtube' && !currentTrack.localBlob && (
            <button
              onClick={toggleVideoMode}
              className={`p-2 rounded-lg transition-colors ${
                isVideoMode
                  ? 'bg-gradient-to-r from-sf-accent-deep to-sf-accent text-white shadow-sm'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-sf-text'
              }`}
              title={isVideoMode ? tr("Passer en mode audio (arrière-plan)") : tr("Afficher la vidéo (Picture-in-Picture)")}
              aria-label={tr("Basculer le mode vidéo")}
            >
              <Tv className="w-4 h-4" />
            </button>
          )}

          {/* Lyrics toggle */}
          <button
            onClick={() => {
              setIsNowPlayingOpen(false);
              setIsLyricsOpen(!isLyricsOpen);
            }}
            className={`p-2 rounded-lg transition-colors relative ${
              isLyricsOpen
                ? 'bg-gradient-to-r from-sf-accent-deep to-sf-accent text-white shadow-sm'
                : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-sf-text'
            }`}
            title={tr("Paroles synchronisées et sous-titres")}
            aria-label={tr("Afficher les paroles")}
          >
            <Subtitles className="w-4 h-4" />
            {currentTrack?.lyrics && currentTrack.lyrics.length > 0 && !isLyricsOpen && (
              <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 bg-sf-accent-2 rounded-full shadow-[0_0_6px_#00A3FF]" />
            )}
          </button>

          {/* Queue toggle */}
          <PlaybackRateButton />
          <EqualizerButton />
          <SleepTimerButton />
          <button
            onClick={() => setIsQueueOpen(!isQueueOpen)}
            className={`p-2 rounded-lg transition-colors ${
              isQueueOpen
                ? 'bg-gradient-to-r from-sf-accent-deep to-sf-accent text-white shadow-sm'
                : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-sf-text'
            }`}
            title={tr("File d'attente")}
            aria-label={tr("Afficher la file d'attente")}
          >
            <ListMusic className="w-4 h-4" />
          </button>

          {/* Volume control */}
          <div className="hidden sm:flex items-center gap-1.5 ml-2">
            <button
              onClick={toggleMute}
              className="p-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-sf-text transition-colors"
              title={isMuted ? tr("Activer le son") : tr("Couper le son")}
              aria-label={tr("Volume")}
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="w-4 h-4" />
              ) : volume < 0.5 ? (
                <Volume1 className="w-4 h-4" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={isMuted ? 0 : volume}
              onChange={(e) => setVolume(parseFloat(e.target.value))}
              className="w-16 h-1 bg-slate-200 dark:bg-sf-sunken rounded-full accent-sf-accent dark:accent-sf-accent-2 cursor-pointer"
              aria-label={tr("Niveau du volume")}
            />
          </div>
        </div>
      </div>
    </footer>
      {showLegal && currentTrack && (
        <LegalSourceModal track={currentTrack} onClose={() => setShowLegal(false)} />
      )}
    </>
  );
};
