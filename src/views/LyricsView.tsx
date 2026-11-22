import { t as tr } from '../i18n';
import React, { useState, useEffect, useRef } from 'react';
import { usePlayer } from '../context/PlayerContext';
import { getActiveLyricIndex, parseLRC, formatToLRC, formatTime } from '../utils/lyrics';
import { saveCustomLyrics } from '../services/db';
import { fetchOnlineLyrics } from '../services/lyricsOnline';
import {
  Sliders,
  Type,
  AlignLeft,
  AlignCenter,
  Edit3,
  Check,
  RotateCcw,
  Clock,
  Sparkles,
  Info,
  Layers,
  ChevronDown,
  Volume2,
} from 'lucide-react';

export const LyricsView: React.FC = () => {
  const { currentTrack, seek, settings, updateSettings } = usePlayer();
  const [showSettings, setShowSettings] = useState<boolean>(false);
  const [isEditing, setIsEditing] = useState<boolean>(false);
  const [editorText, setEditorText] = useState<string>('');
  const [saveSuccess, setSaveSuccess] = useState<boolean>(false);
  const [infoOpen, setInfoOpen] = useState<boolean>(false);
  const [onlineState, setOnlineState] = useState<'idle' | 'loading' | 'notfound'>('idle');
  const [, forceRender] = useState(0);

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

  const containerRef = useRef<HTMLDivElement>(null);
  const activeLineRef = useRef<HTMLDivElement>(null);

  // Update editor text when track changes or edit starts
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

  // Auto-scroll to active lyric line
  useEffect(() => {
    if (subtitleConfig.autoScroll && activeLineRef.current && containerRef.current && !isEditing) {
      activeLineRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }
  }, [activeIndex, subtitleConfig.autoScroll, isEditing]);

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

  // Font family styles
  const fontClass =
    subtitleConfig.fontFamily === 'serif'
      ? 'font-serif'
      : subtitleConfig.fontFamily === 'mono'
      ? 'font-mono'
      : 'font-sans';

  // Font size styles
  const sizeClasses: Record<string, string> = {
    sm: 'text-base md:text-lg',
    base: 'text-lg md:text-xl',
    lg: 'text-xl md:text-2xl',
    xl: 'text-2xl md:text-3xl',
    '2xl': 'text-3xl md:text-4xl',
  };

  return (
    <div className="relative h-[calc(100vh-4rem-5rem)] flex flex-col overflow-hidden bg-sf-bg text-white select-none">
      {/* Blurred Album Art Atmosphere in Background with deep navy vignette */}
      {currentTrack?.thumbnail && (
        <div
          className="absolute inset-0 bg-cover bg-center opacity-20 filter blur-3xl scale-110 pointer-events-none transition-all duration-700 mix-blend-screen"
          style={{ backgroundImage: `url(${currentTrack.thumbnail})` }}
        />
      )}
      <div className="absolute inset-0 bg-gradient-to-b from-sf-bg/60 via-sf-sunken/80 to-sf-bg pointer-events-none" />

      {/* Top Toolbar */}
      <div className="relative z-10 px-6 py-4 flex items-center justify-between border-b border-sf-border bg-sf-sunken/80 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-bold truncate text-sf-text">
              {currentTrack?.title || tr("Aucun morceau")}
            </h2>
            <p className="text-xs text-slate-400 truncate">
              {currentTrack?.artist || tr("Sélectionnez un titre")}
            </p>
          </div>
          {currentTrack && (
            <button
              onClick={() => setInfoOpen(!infoOpen)}
              className="p-1.5 text-slate-400 hover:text-sf-accent-2 rounded-lg transition-colors cursor-pointer"
              title={tr("Informations sur le titre")}
              aria-label={tr("Informations sur le titre")}
            >
              <Info className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Customization & Editor Actions */}
        <div className="flex items-center gap-2">
          {saveSuccess && (
            <span className="text-xs text-sf-accent-2 flex items-center gap-1 font-medium">
              <Check className="w-3.5 h-3.5" /> Enregistré !
            </span>
          )}

          <button
            onClick={() => setIsEditing(!isEditing)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg flex items-center gap-1.5 transition-all cursor-pointer ${
              isEditing
                ? 'bg-gradient-to-r from-sf-accent-deep to-sf-accent text-white shadow-sm'
                : 'bg-white/10 hover:bg-sf-accent/20 text-slate-200 border border-transparent hover:border-sf-accent-2/40'
            }`}
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>{isEditing ? 'Aperçu' : tr("Éditer les paroles")}</span>
          </button>

          <button
            onClick={() => setShowSettings(!showSettings)}
            className={`p-2 rounded-lg transition-all cursor-pointer ${
              showSettings
                ? 'bg-gradient-to-r from-sf-accent-deep to-sf-accent text-white shadow-sm'
                : 'bg-white/10 hover:bg-sf-accent/20 text-slate-200 border border-transparent hover:border-sf-accent-2/40'
            }`}
            title={tr("Personnaliser l'affichage des sous-titres")}
            aria-label={tr("Personnaliser les sous-titres")}
          >
            <Sliders className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Song Info Flyout */}
      {infoOpen && currentTrack && (
        <div className="relative z-20 mx-6 my-2 p-4 bg-sf-sunken/95 border border-sf-border rounded-xl backdrop-blur-lg grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs animate-in fade-in slide-in-from-top-2 shadow-xl">
          <div>
            <span className="text-slate-400 block">{tr("Genre")}</span>
            <span className="font-semibold text-sf-text">{currentTrack.genre || 'Variété'}</span>
          </div>
          <div>
            <span className="text-slate-400 block">{tr("Année")}</span>
            <span className="font-semibold text-sf-text">{currentTrack.year || '2026'}</span>
          </div>
          <div>
            <span className="text-slate-400 block">{tr("Source")}</span>
            <span className="font-semibold text-sf-text capitalize">{currentTrack.source}</span>
          </div>
          <div>
            <span className="text-slate-400 block">{tr("Durée")}</span>
            <span className="font-semibold font-mono text-sf-accent-2">{formatTime(currentTrack.duration)}</span>
          </div>
          {currentTrack.description && (
            <div className="col-span-2 sm:col-span-4 mt-1 pt-2 border-t border-sf-border text-slate-300">
              {currentTrack.description}
            </div>
          )}
        </div>
      )}

      {/* Subtitles Customization Drawer / Panel */}
      {showSettings && (
        <div className="relative z-20 mx-6 my-2 p-4 bg-sf-sunken/95 border border-sf-border rounded-xl backdrop-blur-xl flex flex-wrap items-center gap-6 text-xs text-slate-300 shadow-2xl">
          {/* Font Size */}
          <div className="flex items-center gap-2">
            <span className="text-slate-400 font-medium">{tr("Taille :")}</span>
            {(['sm', 'base', 'lg', 'xl', '2xl'] as const).map((sz) => (
              <button
                key={sz}
                onClick={() =>
                  updateSettings({
                    subtitles: { ...subtitleConfig, fontSize: sz },
                  })
                }
                className={`px-2 py-1 rounded transition-colors cursor-pointer ${
                  subtitleConfig.fontSize === sz
                    ? 'bg-gradient-to-r from-sf-accent-deep to-sf-accent text-white font-bold shadow-xs'
                    : 'hover:bg-white/10 text-slate-300'
                }`}
              >
                {sz.toUpperCase()}
              </button>
            ))}
          </div>

          {/* Typography */}
          <div className="flex items-center gap-2">
            <span className="text-slate-400 font-medium">{tr("Police :")}</span>
            <button
              onClick={() => updateSettings({ subtitles: { ...subtitleConfig, fontFamily: 'sans' } })}
              className={`px-2 py-1 rounded transition-colors cursor-pointer ${
                subtitleConfig.fontFamily === 'sans' ? 'bg-gradient-to-r from-sf-accent-deep to-sf-accent text-white font-bold shadow-xs' : 'hover:bg-white/10 text-slate-300'
              }`}
            >
              {tr("Sans")}
            </button>
            <button
              onClick={() => updateSettings({ subtitles: { ...subtitleConfig, fontFamily: 'serif' } })}
              className={`px-2 py-1 rounded font-serif transition-colors cursor-pointer ${
                subtitleConfig.fontFamily === 'serif' ? 'bg-gradient-to-r from-sf-accent-deep to-sf-accent text-white font-bold shadow-xs' : 'hover:bg-white/10 text-slate-300'
              }`}
            >
              {tr("Sérif")}
            </button>
            <button
              onClick={() => updateSettings({ subtitles: { ...subtitleConfig, fontFamily: 'mono' } })}
              className={`px-2 py-1 rounded font-mono transition-colors cursor-pointer ${
                subtitleConfig.fontFamily === 'mono' ? 'bg-gradient-to-r from-sf-accent-deep to-sf-accent text-white font-bold shadow-xs' : 'hover:bg-white/10 text-slate-300'
              }`}
            >
              {tr("Mono")}
            </button>
          </div>

          {/* Alignment */}
          <div className="flex items-center gap-1">
            <button
              onClick={() => updateSettings({ subtitles: { ...subtitleConfig, textAlign: 'left' } })}
              className={`p-1.5 rounded transition-colors cursor-pointer ${
                subtitleConfig.textAlign === 'left' ? 'bg-sf-accent text-white' : 'hover:bg-white/10 text-slate-300'
              }`}
              title={tr("Aligner à gauche")}
            >
              <AlignLeft className="w-4 h-4" />
            </button>
            <button
              onClick={() => updateSettings({ subtitles: { ...subtitleConfig, textAlign: 'center' } })}
              className={`p-1.5 rounded transition-colors cursor-pointer ${
                subtitleConfig.textAlign === 'center' ? 'bg-sf-accent text-white' : 'hover:bg-white/10 text-slate-300'
              }`}
              title={tr("Centrer le texte")}
            >
              <AlignCenter className="w-4 h-4" />
            </button>
          </div>

          {/* Calibration Offset */}
          <div className="flex items-center gap-2">
            <span className="text-slate-400 font-medium">{tr("Calibrage :")}</span>
            <button
              onClick={() => handleAdjustOffset(-0.5)}
              className="px-1.5 py-0.5 bg-white/10 hover:bg-sf-accent/20 rounded font-mono cursor-pointer"
            >
              -0.5s
            </button>
            <span className="font-mono text-sf-accent-2 font-semibold">
              {subtitleConfig.syncOffset > 0 ? `+${subtitleConfig.syncOffset}s` : `${subtitleConfig.syncOffset}s`}
            </span>
            <button
              onClick={() => handleAdjustOffset(+0.5)}
              className="px-1.5 py-0.5 bg-white/10 hover:bg-sf-accent/20 rounded font-mono cursor-pointer"
            >
              +0.5s
            </button>
            {subtitleConfig.syncOffset !== 0 && (
              <button
                onClick={() => updateSettings({ subtitles: { ...subtitleConfig, syncOffset: 0 } })}
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
                title={tr("Réinitialiser")}
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Auto Scroll */}
          <label className="flex items-center gap-2 cursor-pointer select-none text-slate-300">
            <input
              type="checkbox"
              checked={subtitleConfig.autoScroll}
              onChange={(e) =>
                updateSettings({
                  subtitles: { ...subtitleConfig, autoScroll: e.target.checked },
                })
              }
              className="rounded accent-sf-accent-2"
            />
            <span>{tr("Défilement automatique")}</span>
          </label>
        </div>
      )}

      {/* Main Content: Lyrics Stream or Editor */}
      <div
        ref={containerRef}
        className="relative z-10 flex-1 overflow-y-auto px-6 py-12 scroll-smooth"
      >
        {isEditing ? (
          /* Real-time Lyrics Editor */
          <div className="max-w-2xl mx-auto flex flex-col gap-4">
            <div className="bg-sf-sunken/90 p-4 rounded-xl border border-sf-border text-xs text-slate-300">
              <p className="font-semibold text-sf-text mb-1">{tr("Éditeur de paroles synchronisées (Format LRC) :")}</p>
              <p className="text-slate-400">
                Chaque ligne peut commencer par un marqueur de temps au format <code className="text-sf-accent-2">[mm:ss.xx]</code> suivi du texte de la chanson.
              </p>
            </div>
            <textarea
              value={editorText}
              onChange={(e) => setEditorText(e.target.value)}
              placeholder="[00:15.00] Première ligne de parole...&#10;[00:25.50] Deuxième ligne de refrain..."
              rows={14}
              className="w-full bg-sf-sunken border border-sf-border rounded-xl p-4 font-mono text-sm text-sf-text focus:outline-none focus:border-sf-accent transition-colors"
            />
            <div className="flex items-center justify-end gap-3">
              <button
                onClick={() => setIsEditing(false)}
                className="px-4 py-2 text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                {tr("Annuler")}
              </button>
              <button
                onClick={handleSaveLyrics}
                className="px-5 py-2 text-xs font-semibold bg-gradient-to-r from-sf-accent-deep via-sf-accent-deep to-sf-accent hover:opacity-95 text-white rounded-lg transition-all flex items-center gap-2 shadow-[0_0_15px_rgba(0,163,255,0.4)] cursor-pointer"
              >
                <Check className="w-4 h-4" /> Enregistrer les paroles
              </button>
            </div>
          </div>
        ) : lyrics.length === 0 ? (
          /* Empty Lyrics State */
          <div className="h-full flex flex-col items-center justify-center text-center p-8 text-slate-400">
            <Sparkles className="w-12 h-12 mb-3 stroke-[1.2] text-sf-accent-2" />
            <h3 className="text-lg font-semibold text-sf-text mb-1">
              {onlineState === 'loading' ? tr("Recherche des paroles en ligne…") : tr("Aucune parole synchronisée pour ce morceau")}
            </h3>
            <p className="text-sm max-w-md text-slate-400 mb-6">
              {onlineState === 'loading'
                ? tr("Nous cherchons les paroles à partir du titre et de l’artiste.")
                : onlineState === 'notfound'
                ? tr("Aucune parole trouvée en ligne pour ce titre. Vous pouvez les introduire vous-même et les synchroniser avec la musique.")
                : tr("Vous pouvez introduire les paroles de la chanson en temps réel et les synchroniser avec la musique.")}
            </p>
            <button
              onClick={() => setIsEditing(true)}
              className="px-5 py-2.5 bg-gradient-to-r from-sf-accent-deep via-sf-accent-deep to-sf-accent text-white font-semibold text-xs rounded-xl hover:opacity-95 transition-all shadow-[0_4px_14px_rgba(0,85,212,0.4)] flex items-center gap-2 cursor-pointer"
            >
              <Edit3 className="w-4 h-4" /> Introduire les paroles
            </button>
          </div>
        ) : (
          /* Live Karaoke Synchronized Lyrics Stream */
          <div
            className={`max-w-3xl mx-auto space-y-6 ${
              subtitleConfig.textAlign === 'center' ? 'text-center' : 'text-left'
            } ${fontClass}`}
          >
            {lyrics.map((line, idx) => {
              const isActive = idx === activeIndex;
              const isPast = idx < activeIndex;

              return (
                <div
                  key={`${line.time}-${idx}`}
                  ref={isActive ? activeLineRef : undefined}
                  onClick={() => seek(line.time)}
                  className={`group cursor-pointer transition-all duration-300 py-3 px-5 rounded-2xl ${
                    isActive
                      ? `${sizeClasses[subtitleConfig.fontSize]} font-bold text-white scale-105 tracking-wide bg-gradient-to-r from-sf-accent/20 via-sf-accent-2/10 to-transparent border-l-4 border-sf-accent-2 shadow-[0_0_25px_rgba(0,163,255,0.2)]`
                      : isPast
                      ? `${sizeClasses[subtitleConfig.fontSize]} text-slate-400/60 hover:text-slate-200`
                      : `${sizeClasses[subtitleConfig.fontSize]} text-slate-500/50 hover:text-slate-300`
                  }`}
                >
                  <p className="transition-transform group-hover:translate-x-1 duration-200">
                    {line.text}
                  </p>
                  {subtitleConfig.showTranslation && line.translation && (
                    <p className="text-xs font-normal text-sf-accent-2/90 mt-1">
                      {line.translation}
                    </p>
                  )}
                  {subtitleConfig.showRomanization && line.romanization && (
                    <p className="text-xs font-normal italic text-slate-400 mt-0.5">
                      {line.romanization}
                    </p>
                  )}
                </div>
              );
            })}
            {currentTrack?.rawLyrics?.includes('[by:LRCLIB]') && (
              <p className="pt-6 text-center text-[11px] text-slate-500">
                {tr("Paroles fournies par LRCLIB (base communautaire) · tu peux les corriger avec « Modifier ».")}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
