import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Heart, ListMusic, Subtitles, Music2, ExternalLink } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { getActiveLyricIndex } from '../utils/lyrics';
import { formatTime } from '../utils/lyrics';
import { MediaImage } from './MediaImage';
import { AddToPlaylistButton } from './AddToPlaylistButton';
import { SleepTimerButton } from './SleepTimerButton';
import { PlaybackRateButton } from './PlaybackRateButton';
import { EqualizerButton } from './EqualizerButton';
import { Visualizer } from './Visualizer';
import { attachNow, fxSupported, getFx, isGraphAttached, subscribeFx, updateFx } from '../services/audioFx';
import { t, t as tr } from '../i18n';
import { LegalSourceModal } from './LegalSourceModal';

/**
 * Écran « En lecture » : grande pochette, fond flou aux couleurs de l'image,
 * aperçu des paroles et prochains titres.
 */
export const NowPlayingView: React.FC = () => {
  const {
    currentTrack,
    isPlaying,
    queue,
    queueIndex,
    playTrack,
    isFavorite,
    toggleFavorite,
    setIsNowPlayingOpen,
    setActiveView,
    setIsQueueOpen,
    settings,
  } = usePlayer();

  const lyrics = currentTrack?.lyrics || [];
  const lyricsRef = useRef(lyrics);
  const offsetRef = useRef(settings.subtitles.syncOffset);
  const lastTimeRef = useRef(0);
  lyricsRef.current = lyrics;
  offsetRef.current = settings.subtitles.syncOffset;
  const [activeIndex, setActiveIndex] = useState(-1);
  const [showLegal, setShowLegal] = useState(false);

  // Ne se redessine que lorsque la ligne active change
  useEffect(() => {
    const onTime = (e: Event) => {
      lastTimeRef.current = (e as CustomEvent).detail?.currentTime || 0;
      const idx = getActiveLyricIndex(lyricsRef.current, lastTimeRef.current, offsetRef.current);
      setActiveIndex((prev) => (prev === idx ? prev : idx));
    };
    window.addEventListener('sf_playback_time', onTime);
    return () => window.removeEventListener('sf_playback_time', onTime);
  }, []);

  useEffect(() => {
    setActiveIndex(getActiveLyricIndex(lyricsRef.current, lastTimeRef.current, offsetRef.current));
  }, [currentTrack?.id, currentTrack?.lyrics]);

  // Échap = fermer
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setIsNowPlayingOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [setIsNowPlayingOpen]);

  const [viz, setViz] = useState(() => getFx().viz);
  useEffect(() => subscribeFx(() => setViz(getFx().viz)), []);
  const cycleViz = () => {
    const order = ['bars', 'wave', 'circle'] as const;
    if (!viz.on) {
      updateFx({ viz: { on: true, style: 'bars' } });
      const el = document.querySelector('audio');
      if (currentTrack && currentTrack.source !== 'youtube' && el && el.getAttribute('src') && !isGraphAttached()) attachNow(el);
    } else if (viz.style === order[order.length - 1]) updateFx({ viz: { on: false } });
    else updateFx({ viz: { style: order[order.indexOf(viz.style) + 1] } });
  };

  if (!currentTrack) {
    return (
      <div className="h-full flex items-center justify-center text-slate-400 gap-2">
        <Music2 className="w-5 h-5" />
        <span>{tr("Aucun titre en cours")}</span>
      </div>
    );
  }

  const favorited = isFavorite(currentTrack);
  const upNext = queue.slice(queueIndex + 1, queueIndex + 6);
  const hasLyrics = lyrics.length > 0;
  // Fenêtre de paroles autour de la ligne en cours, dans le style de la vue Paroles
  const windowSize = 5;
  const windowStart = hasLyrics
    ? Math.max(0, Math.min(lyrics.length - windowSize, activeIndex >= 0 ? activeIndex - 1 : 0))
    : 0;
  const visibleLines = hasLyrics ? lyrics.slice(windowStart, windowStart + windowSize) : [];

  return (
    <div className="relative h-full overflow-hidden">
      {/* Fond : la pochette floutée donne les couleurs du titre */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-cover bg-center blur-3xl opacity-40 scale-125 pointer-events-none transition-all duration-700"
        style={currentTrack.thumbnail ? { backgroundImage: `url(${currentTrack.thumbnail})` } : undefined}
      />
      <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-b from-sf-bg/60 via-sf-bg/80 to-sf-bg pointer-events-none" />

      <div className="relative h-full overflow-y-auto px-6 py-6 md:px-12">
        <button
          onClick={() => setIsNowPlayingOpen(false)}
          className="mb-4 inline-flex items-center gap-1 text-sm text-slate-300 hover:text-white cursor-pointer"
          aria-label={tr("Fermer l'écran En lecture")}
        >
          <ChevronDown className="w-5 h-5" />
          <span>{tr("Réduire")}</span>
        </button>

        <div className="mx-auto max-w-5xl grid md:grid-cols-2 gap-8 md:gap-12 items-start">
          {/* Colonne gauche : pochette + infos */}
          <div className="flex flex-col items-center md:items-start gap-5">
            <MediaImage
              src={currentTrack.thumbnail}
              alt={currentTrack.title}
              iconSize="lg"
              className={`w-64 h-64 sm:w-80 sm:h-80 md:w-full md:max-w-sm md:h-auto md:aspect-square rounded-3xl object-cover shadow-[0_20px_60px_rgba(0,0,0,0.6)] border border-white/10 transition-transform duration-500 ${
                isPlaying ? 'scale-100' : 'scale-95'
              }`}
            />
            <div className="w-full text-center md:text-left min-w-0">
              <h2 className="text-2xl md:text-3xl font-bold text-white leading-tight break-words">{currentTrack.title}</h2>
              <p className="mt-1 text-base text-slate-300 truncate">{currentTrack.artist}</p>
              {currentTrack.duration > 0 && (
                <p className="mt-1 text-xs font-mono text-slate-400">{formatTime(currentTrack.duration)}</p>
              )}
            </div>

            {viz.on && (
              <Visualizer
                playing={isPlaying}
                style={viz.style}
                decorative={(currentTrack.source === 'youtube' && !currentTrack.localBlob) || !fxSupported() || !isGraphAttached()}
                className="w-full h-28 md:h-32"
              />
            )}

            <div className="flex items-center gap-2 flex-wrap justify-center md:justify-start">
              <button
                onClick={() => toggleFavorite(currentTrack)}
                className={`p-2.5 rounded-full bg-white/10 hover:bg-white/20 transition-colors cursor-pointer ${
                  favorited ? 'text-rose-500' : 'text-slate-200'
                }`}
                title={favorited ? tr("Retirer des favoris") : tr("Ajouter aux favoris")}
                aria-label={favorited ? tr("Retirer des favoris") : tr("Ajouter aux favoris")}
              >
                <Heart className={`w-5 h-5 ${favorited ? 'fill-rose-500' : ''}`} />
              </button>
              <AddToPlaylistButton
                track={currentTrack}
                className="p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-slate-200 transition-colors cursor-pointer"
              />
              <PlaybackRateButton className="px-3 py-2.5 rounded-full bg-white/10 hover:bg-white/20 text-slate-200 text-xs font-bold transition-colors cursor-pointer tabular-nums" />
              <SleepTimerButton className="p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-slate-200 transition-colors cursor-pointer flex items-center gap-1" />
              <EqualizerButton className="p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-slate-200 transition-colors cursor-pointer" />
              <button
                onClick={cycleViz}
                className={`px-3 py-2.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-bold transition-colors cursor-pointer ${viz.on ? 'text-sf-accent-2' : 'text-slate-200'}`}
                title={t('Visualiseur')}
                aria-label={t('Visualiseur')}
                aria-pressed={viz.on}
              >
                {viz.on ? ({ bars: t('Barres'), wave: t('Onde'), circle: t('Cercle') } as const)[viz.style] : t('Visualiseur')}
              </button>
              <button
                onClick={() => setIsQueueOpen(true)}
                className="p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-slate-200 transition-colors cursor-pointer"
                title={tr("File d'attente")}
                aria-label={tr("Ouvrir la file d'attente")}
              >
                <ListMusic className="w-5 h-5" />
              </button>
              <button
                onClick={() => {
                  setIsNowPlayingOpen(false);
                  setActiveView('lyrics');
                }}
                className="p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-slate-200 transition-colors cursor-pointer"
                title={tr("Ouvrir les paroles en grand")}
                aria-label={tr("Ouvrir les paroles")}
              >
                <Subtitles className="w-5 h-5" />
              </button>
              {currentTrack.youtubeId && (
                <a
                  href={`https://www.youtube.com/watch?v=${currentTrack.youtubeId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-2.5 rounded-full bg-rose-500 hover:bg-rose-600 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors"
                  title={tr("Ouvrir sur YouTube")}
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>{tr("Ouvrir sur YouTube")}</span>
                </a>
              )}
              {currentTrack.source === 'youtube' && (
                <button
                  onClick={() => setShowLegal(true)}
                  className="px-3 py-2.5 rounded-full bg-white/10 hover:bg-white/20 text-slate-200 text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
                  title={tr("Écouter sur une source libre")}
                >
                  <Music2 className="w-4 h-4" />
                  <span>{tr("Source libre")}</span>
                </button>
              )}
            </div>
          </div>

          {/* Colonne droite : paroles + à suivre */}
          <div className="flex flex-col gap-8 min-w-0">
            <section>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">{tr("Paroles")}</h3>
              {hasLyrics ? (
                <div className="space-y-1.5" style={{ maskImage: 'linear-gradient(to bottom, transparent 0%, #000 12%, #000 88%, transparent 100%)', WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, #000 12%, #000 88%, transparent 100%)' }}>
                  {visibleLines.map((line, i) => {
                    const globalIndex = windowStart + i;
                    const refIndex = activeIndex >= 0 ? activeIndex : 0;
                    const isActive = globalIndex === refIndex;
                    const isPast = globalIndex < refIndex;
                    const distance = Math.abs(globalIndex - refIndex);
                    const opacity = isActive ? 1 : isPast ? 0.5 : Math.max(0.2, 0.55 - distance * 0.08);
                    return (
                      <p
                        key={`${globalIndex}-${line.text}`}
                        style={{ opacity }}
                        className={`transition-all duration-300 leading-tight ${
                          isActive
                            ? 'text-2xl font-extrabold text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.35)]'
                            : 'text-lg font-semibold text-white/90'
                        }`}
                      >
                        {line.text || '♪'}
                      </p>
                    );
                  })}
                </div>
              ) : (
                <p className="text-sm text-slate-400">
                  {tr("Pas de paroles pour ce titre. Ouvre l'onglet Paroles pour en ajouter.")}
                </p>
              )}
            </section>

            <section>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">{tr("À suivre")}</h3>
              {upNext.length === 0 ? (
                <p className="text-sm text-slate-400">{tr("La file d'attente est vide après ce titre.")}</p>
              ) : (
                <ul className="space-y-1">
                  {upNext.map((t, i) => {
                    const idx = queueIndex + 1 + i;
                    return (
                      <li key={`${t.id}-${idx}`}>
                        <button
                          onClick={() => playTrack(t, queue, idx)}
                          className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-white/10 text-left cursor-pointer transition-colors"
                        >
                          <MediaImage
                            src={t.thumbnail}
                            alt={t.title}
                            iconSize="sm"
                            className="w-10 h-10 rounded-lg object-cover shrink-0"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm font-medium text-white truncate">{t.title}</span>
                            <span className="block text-xs text-slate-400 truncate">{t.artist}</span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        </div>
      </div>
      {showLegal && (
        <LegalSourceModal track={currentTrack} onClose={() => setShowLegal(false)} />
      )}
    </div>
  );
};
