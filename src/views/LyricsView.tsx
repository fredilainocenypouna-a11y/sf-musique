import { t as tr } from '../i18n';
import React, { useState, useEffect, useRef } from 'react';
import { usePlayer } from '../context/PlayerContext';
import { getActiveLyricIndex, parseLRC, formatToLRC, formatTime } from '../utils/lyrics';
import { saveCustomLyrics } from '../services/db';
import { fetchOnlineLyrics } from '../services/lyricsOnline';
import { MediaImage } from '../components/MediaImage';
import {
  AlignCenter,
  AlignLeft,
  ArrowDown,
  Check,
  Edit3,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Subtitles,
  X,
} from 'lucide-react';

type OnlineState = 'idle' | 'loading' | 'notfound';

const SOURCE_NAMES: Record<string, string> = {
  youtube: 'YouTube',
  jamendo: 'Jamendo',
  local: 'Local',
  radio: 'Radio',
  podcast: 'Podcast',
  archive: 'Internet Archive',
  ccmixter: 'ccMixter',
  wikimedia: 'Wikimedia',
};

const FONT_CLASSES: Record<string, string> = {
  sans: 'font-sans',
  serif: 'font-serif',
  mono: 'font-mono',
};

/** Même taille pour toutes les lignes (comme un lecteur de paroles), la ligne active se distingue par sa graisse et sa luminosité. */
const SIZE_CLASSES: Record<string, string> = {
  sm: 'text-lg lg:text-xl',
  base: 'text-xl lg:text-2xl',
  lg: 'text-[22px] lg:text-[28px]',
  xl: 'text-[26px] lg:text-[34px]',
  '2xl': 'text-[30px] lg:text-[40px]',
};

const Toggle: React.FC<{ label: string; checked: boolean; onChange: (v: boolean) => void }> = ({
  label,
  checked,
  onChange,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className="flex w-full cursor-pointer items-center justify-between gap-4 rounded-lg px-1 py-1.5 text-left"
  >
    <span className="text-[13px] text-white/70">{label}</span>
    <span
      className={`relative h-5 w-9 shrink-0 rounded-full transition-colors duration-200 ${
        checked ? 'bg-sf-accent' : 'bg-white/15'
      }`}
    >
      <span
        className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-[left] duration-200 ${
          checked ? 'left-[18px]' : 'left-0.5'
        }`}
      />
    </span>
  </button>
);

export const LyricsView: React.FC = () => {
  const {
    currentTrack,
    seek,
    settings,
    updateSettings,
    isPlaying,
    togglePlay,
    isLyricsOpen,
    setIsLyricsOpen,
    activeView,
    setActiveView,
  } = usePlayer();

  const [showSettings, setShowSettings] = useState<boolean>(false);
  const [isEditing, setIsEditing] = useState<boolean>(false);
  const [editorText, setEditorText] = useState<string>('');
  const [saveSuccess, setSaveSuccess] = useState<boolean>(false);
  const [onlineState, setOnlineState] = useState<OnlineState>('idle');
  const [isFollowing, setIsFollowing] = useState<boolean>(true);
  const [, forceRender] = useState(0);

  const isOverlay = isLyricsOpen && activeView !== 'lyrics';
  const noTrack = !currentTrack;

  // Recherche automatique des paroles en ligne quand le morceau n'en a pas
  useEffect(() => {
    setOnlineState('idle');
    const track = currentTrack;
    if (!track || settings.onlineLyrics === false) return;
    if ((track.lyrics && track.lyrics.length > 0) || track.rawLyrics) return;
    if (track.source === 'radio' || track.source === 'podcast') return;
    let cancelled = false;
    setOnlineState('loading');
    fetchOnlineLyrics(track).then(async (lrc) => {
      if (cancelled) return;
      if (!lrc) {
        setOnlineState('notfound');
        return;
      }
      const tagged = `[by:LRCLIB]\n${lrc}`; // la mention de la source reste avec les paroles mémorisées
      track.lyrics = parseLRC(tagged);
      track.rawLyrics = tagged;
      track.lyricsSource = 'lrclib';
      try {
        await saveCustomLyrics(track.id, tagged); // mémorisé : pas de nouvelle recherche la prochaine fois
      } catch {
        // ignore
      }
      setOnlineState('idle');
      forceRender((n) => n + 1);
    });
    return () => {
      cancelled = true;
    };
  }, [currentTrack?.id, settings.onlineLyrics]);

  const scrollRef = useRef<HTMLDivElement>(null);
  const activeLineRef = useRef<HTMLButtonElement>(null);

  // Met à jour le texte de l'éditeur quand le morceau change ou quand l'édition s'ouvre
  useEffect(() => {
    if (currentTrack) {
      setEditorText(currentTrack.rawLyrics || (currentTrack.lyrics ? formatToLRC(currentTrack.lyrics) : ''));
    }
  }, [currentTrack?.id, isEditing]);

  const lyrics = currentTrack?.lyrics || [];
  const subtitleConfig = settings.subtitles;

  // La vue ne se redessine que lorsque la ligne active change (et non 4 fois par seconde)
  const lastTimeRef = useRef<number>(0);
  const lyricsRef = useRef(lyrics);
  const offsetRef = useRef(subtitleConfig.syncOffset);
  lyricsRef.current = lyrics;
  offsetRef.current = subtitleConfig.syncOffset;
  const [activeIndex, setActiveIndex] = useState<number>(() =>
    getActiveLyricIndex(lyrics, 0, subtitleConfig.syncOffset)
  );

  useEffect(() => {
    const handleTime = (e: any) => {
      lastTimeRef.current = e.detail.currentTime || 0;
      const idx = getActiveLyricIndex(lyricsRef.current, lastTimeRef.current, offsetRef.current);
      setActiveIndex((prev) => (prev === idx ? prev : idx));
    };
    window.addEventListener('sf_playback_time', handleTime);
    return () => window.removeEventListener('sf_playback_time', handleTime);
  }, []);

  useEffect(() => {
    setActiveIndex(getActiveLyricIndex(lyricsRef.current, lastTimeRef.current, offsetRef.current));
  }, [currentTrack?.id, currentTrack?.lyrics, subtitleConfig.syncOffset]);

  // Avant le premier horodatage, la première ligne est présentée comme la ligne courante.
  const displayIndex = activeIndex >= 0 ? activeIndex : lyrics.length > 0 ? 0 : -1;

  // Recentre la ligne active dans la colonne de paroles (sans faire défiler la page)
  useEffect(() => {
    if (!subtitleConfig.autoScroll || !isFollowing || isEditing) return;
    const container = scrollRef.current;
    const line = activeLineRef.current;
    if (!container || !line) return;
    const target = line.offsetTop - container.clientHeight * 0.42 + line.offsetHeight / 2;
    container.scrollTo({ top: Math.max(0, target), behavior: 'smooth' });
  }, [displayIndex, subtitleConfig.autoScroll, isFollowing, isEditing, currentTrack?.id, lyrics.length]);

  // Nouveau titre : on suit de nouveau la lecture et on ferme l'éditeur
  useEffect(() => {
    setIsFollowing(true);
    setShowSettings(false);
    setIsEditing(false);
  }, [currentTrack?.id]);

  // Échap ferme les réglages, puis la vue en superposition
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (showSettings) {
        setShowSettings(false);
        return;
      }
      if (isOverlay) setIsLyricsOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showSettings, isOverlay, setIsLyricsOpen]);

  const handleSaveLyrics = async () => {
    if (!currentTrack) return;
    const parsed = parseLRC(editorText);
    currentTrack.lyrics = parsed;
    currentTrack.rawLyrics = editorText;
    await saveCustomLyrics(currentTrack.id, editorText);
    setIsEditing(false);
    setSaveSuccess(true);
    setTimeout(() => setSaveSuccess(false), 2500);
  };

  const handleAdjustOffset = (delta: number) => {
    updateSettings({
      subtitles: {
        ...subtitleConfig,
        syncOffset: Math.round((subtitleConfig.syncOffset + delta) * 10) / 10,
      },
    });
  };

  const fontClass = FONT_CLASSES[subtitleConfig.fontFamily] || 'font-sans';
  const sizeClass = SIZE_CLASSES[subtitleConfig.fontSize] || SIZE_CLASSES.lg;
  const alignClass = subtitleConfig.textAlign === 'center' ? 'text-center' : 'text-left';

  const actionButton =
    'inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-3 text-xs font-semibold text-white/80 backdrop-blur transition-colors hover:bg-white/[0.12] hover:text-white';
  const iconButton =
    'inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-white/10 bg-white/[0.06] text-white/70 backdrop-blur transition-colors hover:bg-white/[0.12] hover:text-white';
  const segActive = 'bg-white text-slate-900 shadow-sm';
  const segIdle = 'text-white/55 hover:bg-white/[0.06] hover:text-white';

  return (
    <div
      className={`relative flex select-none flex-col overflow-hidden bg-sf-bg text-white ${
        isOverlay ? 'h-full' : 'h-[calc(100vh-11rem)]'
      }`}
    >
      {/* Fond : la pochette floutée donne l'atmosphère du morceau */}
      {currentTrack?.thumbnail && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 scale-125 bg-cover bg-center opacity-40 blur-3xl saturate-150"
          style={{ backgroundImage: `url(${currentTrack.thumbnail})` }}
        />
      )}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-sf-bg/55 via-sf-bg/80 to-sf-bg"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-24 top-1/3 h-72 w-72 rounded-full bg-sf-accent/10 blur-3xl"
      />

      {/* Barre du haut : identité de la page et actions */}
      <header className="relative z-20 flex h-16 shrink-0 items-center gap-3 border-b border-white/[0.06] bg-sf-bg/30 px-4 backdrop-blur-sm md:px-8">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-sf-accent to-sf-violet text-white shadow-[0_8px_24px_-8px_rgba(47,107,255,0.8)]">
          <Subtitles className="h-[18px] w-[18px]" />
        </div>
        <div className="min-w-0">
          <h1 className="truncate text-sm font-bold leading-tight text-white">
            {currentTrack?.title || tr('Paroles')}
          </h1>
          <p className="truncate text-[11px] text-white/45">
            {currentTrack?.artist || tr('Sélectionnez un titre')}
          </p>
        </div>

        <div className="ml-auto flex shrink-0 items-center gap-2">
          <span className="sr-only" role="status" aria-live="polite">
            {saveSuccess ? tr('Paroles enregistrées') : ''}
          </span>
          {saveSuccess && (
            <span className="hidden items-center gap-1 text-[11px] font-semibold text-sf-accent-2 md:inline-flex">
              <Check className="h-3.5 w-3.5" /> {tr('Paroles enregistrées')}
            </span>
          )}
          {currentTrack && (
            <>
              <button
                type="button"
                onClick={() => {
                  setShowSettings(false);
                  setIsEditing((v) => !v);
                }}
                aria-pressed={isEditing}
                aria-label={isEditing ? tr('Aperçu') : tr('Éditer les paroles')}
                title={isEditing ? tr('Aperçu') : tr('Éditer les paroles')}
                className={`${actionButton} ${
                  isEditing ? 'border-transparent bg-gradient-to-r from-sf-accent-deep to-sf-accent text-white' : ''
                }`}
              >
                <Edit3 className="h-4 w-4" />
                <span className="hidden sm:inline">{isEditing ? tr('Aperçu') : tr('Éditer les paroles')}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowSettings((v) => !v)}
                aria-expanded={showSettings}
                aria-controls="sf-lyrics-settings"
                title={tr("Personnaliser l'affichage des sous-titres")}
                aria-label={tr('Personnaliser les sous-titres')}
                className={`${iconButton} ${showSettings ? 'bg-white/15 text-white' : ''}`}
              >
                <SlidersHorizontal className="h-4 w-4" />
              </button>
            </>
          )}
          {isOverlay && (
            <button
              type="button"
              onClick={() => setIsLyricsOpen(false)}
              title={tr("Fermer l'affichage des paroles")}
              aria-label={tr('Fermer les paroles')}
              className={iconButton}
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </header>

      {/* Scène : pochette à gauche, paroles à droite */}
      <div className="relative z-10 min-h-0 flex-1">
        <div className="mx-auto flex h-full max-w-[1280px] flex-col gap-5 px-4 py-4 md:px-8 md:py-6 lg:grid lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)] lg:gap-12 xl:gap-16">
          {/* Pochette et informations du morceau */}
          <aside className="flex shrink-0 items-center gap-4 lg:flex-col lg:items-stretch lg:justify-center lg:gap-5">
            <div className="group relative w-16 shrink-0 lg:w-full lg:max-w-[min(340px,36vh)]">
              <MediaImage
                src={currentTrack?.thumbnail}
                alt={currentTrack?.title || tr('Aucun morceau')}
                iconSize="lg"
                className="aspect-square h-16 w-16 rounded-2xl border border-white/10 object-cover shadow-[0_18px_50px_-12px_rgba(0,0,0,0.8)] lg:h-auto lg:w-full"
              />
              {currentTrack && (
                <button
                  type="button"
                  onClick={togglePlay}
                  aria-label={isPlaying ? tr('Pause') : tr('Lire')}
                  className="absolute inset-0 hidden cursor-pointer items-center justify-center rounded-2xl bg-black/45 opacity-0 backdrop-blur-[1px] transition-opacity duration-300 focus-visible:opacity-100 group-hover:opacity-100 lg:flex"
                >
                  <span className="flex h-14 w-14 items-center justify-center rounded-full bg-white text-slate-900 shadow-2xl transition-transform duration-300 hover:scale-105">
                    {isPlaying ? (
                      <Pause className="h-6 w-6 fill-current" />
                    ) : (
                      <Play className="h-6 w-6 translate-x-[1px] fill-current" />
                    )}
                  </span>
                </button>
              )}
            </div>

            <div className="min-w-0 flex-1 lg:flex-none">
              <p className="mb-1.5 hidden items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-sf-accent-soft/70 lg:flex">
                <span className={`sf-eq flex h-3 items-end gap-[3px] ${isPlaying ? '' : 'sf-paused'}`} aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </span>
                {isPlaying ? tr('En lecture') : tr('En pause')}
              </p>
              <h2 className="truncate text-lg font-bold leading-tight tracking-tight text-white lg:whitespace-normal lg:text-2xl">
                {currentTrack?.title || tr('Aucun morceau')}
              </h2>
              <p className="mt-0.5 truncate text-sm text-white/60">
                {currentTrack?.artist || tr('Sélectionnez un titre')}
              </p>

              {currentTrack && (
                <>
                  <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-medium text-white/45">
                    {currentTrack.album && <span className="max-w-full truncate">{currentTrack.album}</span>}
                    {currentTrack.album && currentTrack.year && <span className="text-white/20">•</span>}
                    {currentTrack.year && <span>{currentTrack.year}</span>}
                    <span className="text-white/20">•</span>
                    <span className="font-mono tabular-nums">{formatTime(currentTrack.duration)}</span>
                  </div>
                  <div className="mt-3 hidden items-center gap-2 lg:flex">
                    <span className="rounded-md border border-white/10 bg-white/[0.05] px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-white/50">
                      {SOURCE_NAMES[currentTrack.source] || currentTrack.source}
                    </span>
                  </div>
                  {currentTrack.description && (
                    <p className="mt-3 hidden max-w-sm text-[11px] leading-relaxed text-white/35 lg:line-clamp-3">
                      {currentTrack.description}
                    </p>
                  )}
                </>
              )}
            </div>
          </aside>

          {/* Colonne des paroles */}
          <section className="flex min-h-0 flex-1 flex-col">
            <div className="relative min-h-0 flex-1">
              {isEditing && currentTrack ? (
                /* Éditeur LRC */
                <div className="flex h-full flex-col gap-3">
                  <div>
                    <p className="text-sm font-bold text-white">{tr('Éditeur de paroles synchronisées (Format LRC) :')}</p>
                    <p className="mt-1 text-[11px] leading-relaxed text-white/40">
                      {tr('Colle les paroles au format LRC : un horodatage [mm:ss.xx] devant chaque ligne.')}
                    </p>
                  </div>
                  <textarea
                    value={editorText}
                    onChange={(e) => setEditorText(e.target.value)}
                    placeholder={'[00:15.00] Première ligne de parole...\n[00:25.50] Deuxième ligne de refrain...'}
                    spellCheck={false}
                    className="min-h-[140px] w-full flex-1 resize-none rounded-2xl border border-white/10 bg-black/30 p-4 font-mono text-[12.5px] leading-6 text-white/90 shadow-inner outline-none transition-colors placeholder:text-white/20 focus:border-sf-accent-2/60"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-white/35">
                      LRC
                    </span>
                    <div className="ml-auto flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setIsEditing(false)}
                        className="cursor-pointer rounded-full px-4 py-2 text-xs font-semibold text-white/55 transition-colors hover:bg-white/[0.06] hover:text-white"
                      >
                        {tr('Annuler')}
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveLyrics}
                        className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-gradient-to-r from-sf-accent-deep to-sf-accent px-5 py-2 text-xs font-bold text-white shadow-[0_8px_24px_-8px_rgba(47,107,255,0.9)] transition-opacity hover:opacity-90"
                      >
                        <Check className="h-4 w-4" /> {tr('Enregistrer les paroles')}
                      </button>
                    </div>
                  </div>
                </div>
              ) : onlineState === 'loading' && lyrics.length === 0 ? (
                /* Chargement des paroles en ligne */
                <div className="mx-auto w-full max-w-2xl px-3 pt-10" aria-busy="true" aria-live="polite">
                  <span className="sr-only">{tr('Recherche des paroles en ligne…')}</span>
                  {[92, 74, 86, 62, 80, 68].map((width, i) => (
                    <div
                      key={i}
                      className="mb-5 h-5 animate-pulse rounded-full bg-white/[0.07]"
                      style={{ width: `${width}%`, animationDelay: `${i * 110}ms` }}
                    />
                  ))}
                </div>
              ) : lyrics.length === 0 ? (
                /* Aucune parole */
                <div className="flex h-full flex-col items-center justify-center gap-5 px-4 text-center">
                  <div className="relative">
                    <div className="absolute inset-0 rounded-3xl bg-sf-accent/25 blur-2xl" aria-hidden="true" />
                    <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.06] shadow-inner">
                      <Sparkles className="h-7 w-7 text-sf-accent-soft" />
                    </div>
                  </div>
                  <div className="max-w-md">
                    <h3 className="text-xl font-bold tracking-tight text-white">
                      {noTrack ? tr('Aucun morceau') : tr('Aucune parole synchronisée pour ce morceau')}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-white/50">
                      {noTrack
                        ? tr('Choisis un titre dans ta bibliothèque pour voir ses paroles.')
                        : onlineState === 'notfound'
                        ? tr("Aucune parole trouvée en ligne pour ce titre. Vous pouvez les introduire vous-même et les synchroniser avec la musique.")
                        : tr('Vous pouvez introduire les paroles de la chanson en temps réel et les synchroniser avec la musique.')}
                    </p>
                  </div>
                  {noTrack ? (
                    <button
                      type="button"
                      onClick={() => setActiveView('home')}
                      className="cursor-pointer rounded-full bg-white/10 px-5 py-2.5 text-xs font-bold text-white transition-colors hover:bg-white/15"
                    >
                      {tr('Accueil')}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setIsEditing(true)}
                      className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-gradient-to-r from-sf-accent-deep to-sf-accent px-5 py-2.5 text-xs font-bold text-white shadow-[0_10px_30px_-10px_rgba(47,107,255,0.9)] transition-opacity hover:opacity-90"
                    >
                      <Edit3 className="h-4 w-4" /> {tr('Introduire les paroles')}
                    </button>
                  )}
                </div>
              ) : (
                /* Paroles synchronisées, défilement centré sur la ligne en cours */
                <>
                  <div
                    ref={scrollRef}
                    role="region"
                    aria-label={tr('Paroles')}
                    onWheel={() => {
                      const c = scrollRef.current;
                      if (c && c.scrollHeight > c.clientHeight + 4) setIsFollowing(false);
                    }}
                    onTouchMove={() => {
                      const c = scrollRef.current;
                      if (c && c.scrollHeight > c.clientHeight + 4) setIsFollowing(false);
                    }}
                    className="-mr-1 h-full overflow-y-auto overscroll-contain pr-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                    style={{
                      scrollbarWidth: 'none',
                      maskImage:
                        'linear-gradient(to bottom, transparent 0%, #000 10%, #000 88%, transparent 100%)',
                      WebkitMaskImage:
                        'linear-gradient(to bottom, transparent 0%, #000 10%, #000 88%, transparent 100%)',
                    }}
                  >
                    <div className={`mx-auto max-w-2xl pb-72 pt-32 lg:pt-64 ${alignClass} ${fontClass}`}>
                      {lyrics.map((line, idx) => {
                        const isActive = idx === displayIndex;
                        const isPast = idx < displayIndex;
                        const distance = Math.abs(idx - displayIndex);
                        const opacity = isActive ? 1 : isPast ? 0.55 : Math.max(0.22, 0.62 - distance * 0.09);

                        return (
                          <button
                            key={`${line.time}-${idx}`}
                            type="button"
                            ref={isActive ? activeLineRef : undefined}
                            aria-current={isActive ? 'true' : undefined}
                            onClick={() => {
                              seek(line.time);
                              setIsFollowing(true);
                            }}
                            className={`group block w-full cursor-pointer rounded-xl px-3 py-2 transition-opacity duration-500 ${sizeClass} ${alignClass}`}
                            style={{ opacity }}
                          >
                            <span
                              className={`block leading-[1.35] tracking-[-0.015em] transition-colors duration-300 ${
                                isActive
                                  ? 'font-extrabold text-white drop-shadow-[0_2px_16px_rgba(0,0,0,0.35)]'
                                  : 'font-semibold text-white/95 group-hover:text-white'
                              }`}
                            >
                              {line.text || '♪'}
                            </span>
                            {subtitleConfig.showTranslation && line.translation && (
                              <span
                                className={`mt-1 block text-[0.52em] font-medium leading-snug ${
                                  isActive ? 'text-sf-accent-soft' : 'text-white/60'
                                }`}
                              >
                                {line.translation}
                              </span>
                            )}
                            {subtitleConfig.showRomanization && line.romanization && (
                              <span className="mt-0.5 block text-[0.48em] font-normal italic leading-snug text-white/45">
                                {line.romanization}
                              </span>
                            )}
                          </button>
                        );
                      })}
                      {currentTrack?.rawLyrics?.includes('[by:LRCLIB]') && (
                        <p className="px-3 pt-8 text-[11px] leading-relaxed text-white/25">
                          {tr('Paroles fournies par LRCLIB (base communautaire) · tu peux les corriger avec « Modifier ».')}
                        </p>
                      )}
                    </div>
                  </div>

                  {!isFollowing && subtitleConfig.autoScroll && (
                    <button
                      type="button"
                      onClick={() => setIsFollowing(true)}
                      className="absolute bottom-3 left-1/2 z-10 inline-flex -translate-x-1/2 cursor-pointer items-center gap-1.5 rounded-full border border-white/10 bg-sf-surface/90 px-3.5 py-2 text-[11px] font-semibold text-white/80 shadow-xl backdrop-blur transition-colors hover:text-white"
                    >
                      <ArrowDown className="h-3.5 w-3.5" /> {tr('Revenir à la ligne en cours')}
                    </button>
                  )}
                </>
              )}
            </div>
          </section>
        </div>
      </div>

      {/* Réglages de lecture des paroles */}
      {showSettings && (
        <>
          <button
            type="button"
            tabIndex={-1}
            aria-label={tr('Fermer')}
            onClick={() => setShowSettings(false)}
            className="absolute inset-0 z-30 cursor-default bg-black/30 backdrop-blur-[1px]"
          />
          <div
            id="sf-lyrics-settings"
            role="dialog"
            aria-label={tr('Personnaliser les sous-titres')}
            className="absolute right-3 top-[70px] z-40 w-[min(92vw,380px)] overflow-hidden rounded-2xl border border-white/10 bg-sf-surface/95 shadow-2xl backdrop-blur-xl md:right-8"
          >
            <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-3.5">
              <p className="text-sm font-bold text-white">{tr('Personnaliser les sous-titres')}</p>
              <button
                type="button"
                onClick={() => setShowSettings(false)}
                aria-label={tr('Fermer')}
                className="cursor-pointer rounded-lg p-1 text-white/40 transition-colors hover:bg-white/[0.06] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-[calc(100vh-14rem)] space-y-5 overflow-y-auto px-5 py-4">
              <div>
                <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.16em] text-white/35">{tr('Taille :')}</p>
                <div className="grid grid-cols-5 gap-1 rounded-xl bg-black/30 p-1">
                  {(['sm', 'base', 'lg', 'xl', '2xl'] as const).map((sz, i) => (
                    <button
                      key={sz}
                      type="button"
                      aria-pressed={subtitleConfig.fontSize === sz}
                      onClick={() => updateSettings({ subtitles: { ...subtitleConfig, fontSize: sz } })}
                      className={`cursor-pointer rounded-lg py-1.5 text-[11px] font-bold transition-colors ${
                        subtitleConfig.fontSize === sz ? segActive : segIdle
                      }`}
                    >
                      {['S', 'M', 'L', 'XL', '2XL'][i]}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.16em] text-white/35">{tr('Police :')}</p>
                <div className="grid grid-cols-3 gap-1 rounded-xl bg-black/30 p-1">
                  {(
                    [
                      ['sans', 'font-sans'],
                      ['serif', 'font-serif'],
                      ['mono', 'font-mono'],
                    ] as const
                  ).map(([family, cls]) => (
                    <button
                      key={family}
                      type="button"
                      aria-pressed={subtitleConfig.fontFamily === family}
                      onClick={() => updateSettings({ subtitles: { ...subtitleConfig, fontFamily: family } })}
                      className={`cursor-pointer rounded-lg py-1.5 text-[11px] font-bold transition-colors ${cls} ${
                        subtitleConfig.fontFamily === family ? segActive : segIdle
                      }`}
                    >
                      {tr(family === 'sans' ? 'Sans' : family === 'serif' ? 'Sérif' : 'Mono')}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between">
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-white/35">{tr('Alignement')}</p>
                <div className="flex items-center gap-1 rounded-xl bg-black/30 p-1">
                  <button
                    type="button"
                    onClick={() => updateSettings({ subtitles: { ...subtitleConfig, textAlign: 'left' } })}
                    aria-pressed={subtitleConfig.textAlign === 'left'}
                    title={tr('Aligner à gauche')}
                    aria-label={tr('Aligner à gauche')}
                    className={`cursor-pointer rounded-lg p-1.5 transition-colors ${
                      subtitleConfig.textAlign === 'left' ? segActive : segIdle
                    }`}
                  >
                    <AlignLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => updateSettings({ subtitles: { ...subtitleConfig, textAlign: 'center' } })}
                    aria-pressed={subtitleConfig.textAlign === 'center'}
                    title={tr('Centrer le texte')}
                    aria-label={tr('Centrer le texte')}
                    className={`cursor-pointer rounded-lg p-1.5 transition-colors ${
                      subtitleConfig.textAlign === 'center' ? segActive : segIdle
                    }`}
                  >
                    <AlignCenter className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-white/35">{tr('Calibrage :')}</p>
                  {subtitleConfig.syncOffset !== 0 && (
                    <button
                      type="button"
                      onClick={() => updateSettings({ subtitles: { ...subtitleConfig, syncOffset: 0 } })}
                      className="inline-flex cursor-pointer items-center gap-1 text-[10px] font-semibold text-white/40 transition-colors hover:text-white"
                    >
                      <RotateCcw className="h-3 w-3" /> {tr('Réinitialiser')}
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleAdjustOffset(-0.5)}
                    className="h-9 flex-1 cursor-pointer rounded-xl bg-white/[0.06] font-mono text-xs font-semibold text-white/70 transition-colors hover:bg-white/[0.12] hover:text-white"
                  >
                    -0.5 s
                  </button>
                  <span className="w-16 text-center font-mono text-sm font-bold tabular-nums text-sf-accent-soft">
                    {subtitleConfig.syncOffset > 0 ? `+${subtitleConfig.syncOffset}s` : `${subtitleConfig.syncOffset}s`}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleAdjustOffset(+0.5)}
                    className="h-9 flex-1 cursor-pointer rounded-xl bg-white/[0.06] font-mono text-xs font-semibold text-white/70 transition-colors hover:bg-white/[0.12] hover:text-white"
                  >
                    +0.5 s
                  </button>
                </div>
              </div>

              <div className="space-y-0.5 border-t border-white/[0.07] pt-3">
                <Toggle
                  label={tr('Défilement automatique')}
                  checked={subtitleConfig.autoScroll}
                  onChange={(v) => updateSettings({ subtitles: { ...subtitleConfig, autoScroll: v } })}
                />
                <Toggle
                  label={tr('Afficher la traduction')}
                  checked={subtitleConfig.showTranslation}
                  onChange={(v) => updateSettings({ subtitles: { ...subtitleConfig, showTranslation: v } })}
                />
                <Toggle
                  label={tr('Afficher la romanisation')}
                  checked={subtitleConfig.showRomanization}
                  onChange={(v) => updateSettings({ subtitles: { ...subtitleConfig, showRomanization: v } })}
                />
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
