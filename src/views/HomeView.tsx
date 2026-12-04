import { t as tr, tn } from '../i18n';
import React, { useEffect, useMemo, useState } from 'react';
import { usePlayer } from '../context/PlayerContext';
import { Track } from '../types';
import { CURATED_TRACKS } from '../services/catalog';
import { getTrendingJamendo } from '../services/api';
import { getSubscriptions } from '../services/podcasts';
import { dayKey, formatDuration, getStats, summarize } from '../services/stats';
import { buildDailyMix, buildHeroSlides, dailySeed, greetingFor, pickPhrase } from '../services/home';
import { formatTime } from '../utils/lyrics';
import { Play, Pause, Heart, Plus, Clock, Shuffle, Sparkles, ChevronRight, Mic, Activity } from 'lucide-react';
import { MediaImage } from '../components/MediaImage';
import { AddToPlaylistButton } from '../components/AddToPlaylistButton';
import { useSeasonalEvent } from '../components/SeasonalExperience';
import { cachedPalette, extractPalette, fallbackPalette } from '../services/colorPalette';

const TREND_KEY = 'sf_home_trending_v1';
const TREND_TTL = 3 * 60 * 60 * 1000;
const HERO_SECONDS = 7;

const SOURCE_NAMES: Record<string, string> = { youtube: 'YouTube', jamendo: 'Musique libre', radio: 'Radio', podcast: 'Podcast', local: 'Ma musique' };
// Les noms sont traduits à chaque lecture, pour suivre la langue choisie
const SOURCE_LABEL = new Proxy(SOURCE_NAMES, { get: (o, k) => tr((o as any)[k as string] ?? '') }) as typeof SOURCE_NAMES;

/** Trois barres qui dansent pendant la lecture. */
const Equalizer: React.FC<{ paused?: boolean; className?: string }> = ({ paused, className = '' }) => (
  <span className={`sf-eq inline-flex items-end gap-[2px] h-3 ${paused ? 'sf-paused' : ''} ${className}`} aria-hidden="true">
    <span />
    <span />
    <span />
  </span>
);

const readTrending = (): { t: number; items: Track[] } => {
  try {
    const c = JSON.parse(localStorage.getItem(TREND_KEY) || 'null');
    if (c && Array.isArray(c.items)) return { t: Number(c.t) || 0, items: c.items.filter((x: any) => x && typeof x.id === 'string' && typeof x.title === 'string') };
  } catch {
    // ignore
  }
  return { t: 0, items: [] };
};

export const HomeView: React.FC = () => {
  const {
    currentTrack,
    isPlaying,
    togglePlay,
    playTrack,
    addToQueue,
    isFavorite,
    toggleFavorite,
    recentTracks,
    favorites,
    settings,
    setActiveView,
  } = usePlayer();

  const now = new Date();
  const seed = dailySeed(now);
  const greeting = greetingFor(now.getHours());

  // Nouveautés « Musique libre » (Jamendo) : se renouvellent chaque semaine, gardées 3 h pour ne pas solliciter le réseau à chaque visite
  const [trending, setTrending] = useState<Track[]>(() => readTrending().items);
  useEffect(() => {
    let alive = true;
    const cached = readTrending();
    if (cached.items.length > 0 && Date.now() - cached.t < TREND_TTL) return;
    getTrendingJamendo(settings.jamendoClientId)
      .then((items) => {
        if (!alive || items.length === 0) return;
        setTrending(items);
        try {
          localStorage.setItem(TREND_KEY, JSON.stringify({ t: Date.now(), items }));
        } catch {
          // stockage plein : sans importance
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [settings.jamendoClientId]);

  // Le haut de l'accueil et le mix sont figés tant que rien d'important ne change : lancer un titre ne les rebat pas sous tes yeux
  const hasFavs = favorites.length > 0;
  const hasRecents = recentTracks.length > 0;
  const [mixSeed, setMixSeed] = useState(seed);
  const slides = useMemo(
    () => buildHeroSlides({ recents: recentTracks, favorites, curated: CURATED_TRACKS, trending }, seed),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [seed, trending, hasFavs, hasRecents]
  );
  const mix = useMemo(
    () => buildDailyMix({ recents: recentTracks, favorites, curated: CURATED_TRACKS, trending }, mixSeed),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mixSeed, trending, hasFavs, hasRecents]
  );

  const [heroIdx, setHeroIdx] = useState(0);
  const idx = slides.length ? heroIdx % slides.length : 0;
  const slide = slides[idx];
  const slideTracks = useMemo(() => slides.map((s) => s.track), [slides]);
  const season = useSeasonalEvent();

  // Fond « héros » : les deux couleurs dominantes de la pochette, avec une teinte
  // de secours stable si l'image distante n'autorise pas la lecture canvas.
  const [heroColors, setHeroColors] = useState<[string, string]>(() => {
    const src = slides[0]?.track.thumbnail;
    return (src && cachedPalette(src)) || fallbackPalette(slides[0]?.track.title || 'sf-musique');
  });
  useEffect(() => {
    const src = slide?.track.thumbnail;
    if (!src) return;
    const known = cachedPalette(src);
    if (known) {
      setHeroColors(known);
      return;
    }
    setHeroColors(fallbackPalette(slide?.track.title || src));
    let alive = true;
    extractPalette(src).then((colors) => {
      if (alive && colors) setHeroColors(colors);
    });
    return () => {
      alive = false;
    };
  }, [slide?.track.thumbnail, slide?.track.title]);

  const stats = useMemo(() => {
    const d = getStats();
    return { has: Object.keys(d.days).length > 0, week: summarize(d, 7), today: d.days[dayKey(Date.now())]?.s || 0 };
  }, []);
  const subs = useMemo(() => getSubscriptions().slice(0, 8), []);

  const quickGenres = [
    { name: 'Lofi & Détente', filter: 'Lofi / Chill', icon: '☕' },
    { name: 'Pop & Énergie', filter: 'Pop', icon: '⚡' },
    { name: 'Piano & Classique', filter: 'Classique', icon: '🎹' },
    { name: 'Acoustique Libre', filter: 'Acoustique', icon: '🎸' },
  ];

  const heroPlay = () => {
    if (!slide) return;
    if (currentTrack?.id === slide.track.id) togglePlay();
    else playTrack(slide.track, slideTracks, idx);
  };
  const heroThis = !!slide && currentTrack?.id === slide.track.id;
  const heroPlaying = heroThis && isPlaying;

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 space-y-9 select-none pb-28">
      {/* Salutation : change avec l'heure, le jour et ce que tu as déjà écouté */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sf-rise">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 dark:text-sf-text">{tr(greeting)}</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">{tr(pickPhrase(seed))}</p>
        </div>
        {stats.today > 0 && (
          <button
            onClick={() => setActiveView('stats')}
            className="self-start sm:self-auto px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-sf-sunken border border-transparent dark:border-sf-border text-xs font-semibold text-slate-700 dark:text-sf-text flex items-center gap-2 cursor-pointer hover:border-sf-accent/40"
          >
            <Activity className="w-3.5 h-3.5 text-sf-accent-2" />
            Aujourd'hui : {formatDuration(stats.today)} d'écoute
          </button>
        )}
      </div>

      {/* À la une : défile tout seul, s'arrête quand la souris est dessus */}
      {slide && (
        <section
          className="sf-hero relative overflow-hidden rounded-3xl min-h-[270px] text-white sf-rise border border-white/10"
          style={{
            ['--i' as any]: 1,
            backgroundImage: `linear-gradient(118deg, ${heroColors[0]} 0%, ${heroColors[1]} 52%, #06080f 100%)`,
          }}
          aria-label={tr("À la une")}
        >
          <div className="absolute inset-0 overflow-hidden" aria-hidden="true">
            <div className="absolute inset-0 blur-3xl sf-drift opacity-70">
              {slides.map((s, i) => (
                <img
                  key={s.track.id}
                  src={s.track.thumbnail}
                  alt=""
                  referrerPolicy="no-referrer"
                  className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-1000 ${i === idx ? 'opacity-100' : 'opacity-0'}`}
                />
              ))}
            </div>
            <div className="absolute inset-0 bg-gradient-to-r from-black/75 via-black/35 to-black/10" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent" />
            {season && <div className="sf-season-texture" />}
          </div>

          <div className="relative flex flex-col sm:flex-row items-start sm:items-center gap-6 p-6 sm:p-8 min-h-[270px]">
            <div key={`c-${slide.track.id}`} className="sf-rise w-36 h-36 sm:w-44 sm:h-44 rounded-2xl overflow-hidden shadow-[0_12px_40px_rgba(0,0,0,0.55)] shrink-0 bg-sf-sunken">
              <MediaImage src={slide.track.thumbnail} alt={slide.track.title} className="w-full h-full object-cover" iconSize="lg" />
            </div>

            <div key={`t-${slide.track.id}`} className="sf-rise min-w-0 flex-1 space-y-3" style={{ ['--i' as any]: 1 }}>
              <p className="text-xs font-semibold text-white/85 flex items-center gap-2 uppercase tracking-[0.14em]">
                {heroThis ? <Equalizer paused={!isPlaying} /> : <Sparkles className="w-3.5 h-3.5" />}
                {heroThis ? (isPlaying ? tr("En lecture") : tr("En pause")) : tr(slide.label)}
                {season && <span className="ml-1 normal-case tracking-normal text-[11px] px-2 py-0.5 rounded-full bg-white/12 border border-white/15">{season.icon} {season.name}</span>}
              </p>
              <h2 className="text-2xl sm:text-3xl font-extrabold leading-tight line-clamp-2">{slide.track.title}</h2>
              <p className="text-sm text-white/70 truncate">{slide.track.artist}</p>
              <div className="flex items-center gap-2 pt-1">
                <button
                  onClick={heroPlay}
                  className="relative px-5 py-2.5 rounded-xl bg-gradient-to-r from-sf-accent-deep to-sf-accent-2 text-sm font-semibold flex items-center gap-2 shadow-[0_6px_24px_rgba(0,163,255,0.45)] hover:opacity-95 cursor-pointer"
                >
                  {heroPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current" />}
                  {heroPlaying ? 'Pause' : heroThis ? 'Reprendre' : tr("Écouter")}
                </button>
                <button
                  onClick={() => toggleFavorite(slide.track)}
                  className={`p-2.5 rounded-xl bg-white/10 hover:bg-white/20 cursor-pointer ${isFavorite(slide.track) ? 'text-rose-400' : 'text-white/80'}`}
                  aria-label={isFavorite(slide.track) ? tr("Retirer des favoris") : tr("Ajouter aux favoris")}
                >
                  <Heart className={`w-4 h-4 ${isFavorite(slide.track) ? 'fill-rose-400' : ''}`} />
                </button>
              </div>
            </div>
          </div>

          {slides.length > 1 && (
            <div className="absolute left-6 right-6 sm:left-8 sm:right-8 bottom-4 flex items-center gap-2" role="group" aria-label={tr("Choisir un titre à la une")}>
              {slides.map((s, i) => (
                <button
                  key={s.track.id}
                  onClick={() => setHeroIdx(i)}
                  className="group flex-1 py-2 cursor-pointer"
                  aria-label={tr("Afficher {title}", { title: s.track.title })}
                  aria-current={i === idx}
                >
                  <span className="block h-[3px] rounded-full bg-white/20 overflow-hidden">
                    {i < idx && <span className="block h-full bg-white/70" />}
                    {i === idx && (
                      <span
                        key={`p-${idx}-${s.track.id}`}
                        className="block h-full bg-white sf-fill"
                        style={{ ['--dur' as any]: `${HERO_SECONDS}s` }}
                        onAnimationEnd={() => setHeroIdx((n) => (n + 1) % slides.length)}
                      />
                    )}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Ambiances */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {quickGenres.map((g, i) => {
          const matched = CURATED_TRACKS.find((t) => t.genre && t.genre.toLowerCase().includes(g.filter.toLowerCase()));
          return (
            <button
              key={tr(g.name)}
              style={{ ['--i' as any]: i + 2 }}
              onClick={() => (matched ? playTrack(matched, CURATED_TRACKS) : setActiveView('search'))}
              className="sf-rise p-3.5 rounded-xl bg-white dark:bg-sf-surface hover:bg-blue-50/50 dark:hover:bg-sf-raised border border-slate-200/80 dark:border-sf-border hover:border-sf-accent/40 text-left transition-all group shadow-xs flex items-center gap-3 cursor-pointer"
            >
              <span className="text-xl group-hover:scale-125 group-hover:-rotate-6 transition-transform">{g.icon}</span>
              <div className="min-w-0">
                <span className="text-xs font-semibold block text-slate-900 dark:text-sf-text truncate group-hover:text-sf-accent dark:group-hover:text-sf-accent-2 transition-colors">{tr(g.name)}</span>
                <span className="text-[11px] text-slate-400 truncate block">{tr("Lancer le mix")}</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Pour toi aujourd'hui */}
      {mix.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-sf-text">{tr("Pour toi aujourd'hui")}</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">{tr("Un mélange de tes titres et de nouveautés. Il change chaque jour.")}</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => setMixSeed((Date.now() % 1000000007) + 1)}
                className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-sf-sunken border border-transparent dark:border-sf-border text-xs font-semibold text-slate-700 dark:text-sf-text flex items-center gap-1.5 cursor-pointer hover:border-sf-accent/40"
                title={tr("Proposer un autre mélange")}
              >
                <Shuffle className="w-3.5 h-3.5 text-sf-accent-2" /> Mélanger
              </button>
              <button
                onClick={() => playTrack(mix[0], mix, 0)}
                className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-sf-accent-deep via-sf-accent-deep to-sf-accent text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" /> Tout lire
              </button>
            </div>
          </div>

          <div className="flex gap-4 overflow-x-auto snap-x pb-3 -mx-1 px-1">
            {mix.map((track, i) => {
              const isThis = currentTrack?.id === track.id;
              return (
                <div
                  key={`${mixSeed}-${track.id}`}
                  style={{ ['--i' as any]: i }}
                  onClick={() => playTrack(track, mix, i)}
                  className="sf-rise group w-40 shrink-0 snap-start p-2.5 rounded-2xl bg-white dark:bg-sf-surface hover:bg-blue-50/30 dark:hover:bg-sf-raised border border-slate-200/80 dark:border-sf-border hover:border-sf-accent/50 hover:-translate-y-1 transition-all cursor-pointer shadow-xs"
                >
                  <div className="relative aspect-square rounded-xl overflow-hidden bg-slate-100 dark:bg-sf-sunken mb-2.5">
                    <MediaImage src={track.thumbnail} alt={track.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" iconSize="lg" />
                    <div className="absolute inset-0 bg-sf-sunken/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                      <div className="w-10 h-10 rounded-full bg-gradient-to-r from-sf-accent-deep to-sf-accent-2 text-white flex items-center justify-center shadow-[0_0_15px_rgba(0,163,255,0.6)]">
                        <Play className="w-4 h-4 fill-current translate-x-0.5" />
                      </div>
                    </div>
                    {isThis && (
                      <div className="absolute bottom-2 left-2 bg-sf-sunken/90 backdrop-blur-md px-2 py-1 rounded text-sf-accent-2 border border-sf-accent/40">
                        <Equalizer paused={!isPlaying} />
                      </div>
                    )}
                  </div>
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-sf-text truncate group-hover:text-sf-accent dark:group-hover:text-sf-accent-2 transition-colors">{track.title}</h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">{track.artist}</p>
                  <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-1.5 flex items-center justify-between">
                    <span>{tr(SOURCE_LABEL[track.source] || '')}</span>
                    {track.duration > 0 && track.duration < 86400 && <span className="font-mono">{formatTime(track.duration)}</span>}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Cette semaine */}
      {stats.has && stats.week.totalSecs > 0 && (
        <section
          onClick={() => setActiveView('stats')}
          className="sf-rise rounded-2xl bg-white dark:bg-sf-surface border border-slate-200/80 dark:border-sf-border p-5 flex flex-col sm:flex-row sm:items-center gap-5 cursor-pointer hover:border-sf-accent/40 transition-colors"
        >
          <div className="min-w-0 sm:w-56">
            <p className="text-xs text-slate-500 dark:text-slate-400">{tr("Cette semaine")}</p>
            <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-sf-text">{formatDuration(stats.week.totalSecs)}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {stats.week.streak > 1 ? tr("{n} jours d'affilée", { n: stats.week.streak }) : tn(stats.week.activeDays, "{n} jour d'écoute", "{n} jours d'écoute")}
            </p>
          </div>
          <div className="flex-1 flex items-end gap-1.5 h-16" aria-hidden="true">
            {(() => {
              const max = Math.max(1, ...stats.week.chart.map((c) => c.secs));
              return stats.week.chart.map((c, i) => (
                <div key={c.day} className="flex-1 h-full flex items-end">
                  <div
                    className={`sf-grow w-full rounded-t-md ${c.secs ? 'bg-sf-accent' : 'bg-slate-200 dark:bg-sf-border'}`}
                    style={{ ['--i' as any]: i, height: c.secs ? `${Math.max(8, (c.secs / max) * 100)}%` : '3px' }}
                  />
                </div>
              ));
            })()}
          </div>
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1 shrink-0">
            {tr("Voir les statistiques")} <ChevronRight className="w-3.5 h-3.5" />
          </span>
        </section>
      )}

      {/* Tes podcasts */}
      {subs.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Mic className="w-4 h-4 text-sf-accent-2" />
              <h2 className="text-lg font-bold text-slate-900 dark:text-sf-text">{tr("Tes podcasts")}</h2>
            </div>
            <button onClick={() => setActiveView('podcasts')} className="text-xs font-medium text-slate-500 hover:text-sf-accent dark:text-slate-400 dark:hover:text-sf-accent-2 flex items-center gap-1 cursor-pointer">
              <span>{tr("Voir les épisodes")}</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex gap-4 overflow-x-auto pb-2">
            {subs.map((p, i) => (
              <button key={p.id} onClick={() => setActiveView('podcasts')} style={{ ['--i' as any]: i }} className="sf-rise group w-24 shrink-0 text-left cursor-pointer">
                <div className="w-24 h-24 rounded-2xl overflow-hidden bg-slate-100 dark:bg-sf-sunken border border-transparent dark:border-sf-border group-hover:-translate-y-1 transition-transform">
                  <MediaImage src={p.image} alt={p.title} className="w-full h-full object-cover" iconSize="md" />
                </div>
                <p className="mt-2 text-[11px] font-semibold text-slate-800 dark:text-sf-text line-clamp-2 leading-snug">{p.title}</p>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Récemment écoutés */}
      {recentTracks.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-sf-accent-2" />
            <h2 className="text-lg font-bold text-slate-900 dark:text-sf-text">{tr("Récemment écoutés")}</h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {recentTracks.slice(0, 6).map((track, i) => {
              const favorited = isFavorite(track);
              const isThis = currentTrack?.id === track.id;
              return (
                <div
                  key={`${track.id}-${i}`}
                  style={{ ['--i' as any]: i }}
                  className="sf-rise group flex items-center justify-between gap-3 p-2.5 rounded-xl bg-white dark:bg-sf-surface hover:bg-blue-50/30 dark:hover:bg-sf-raised border border-slate-200/80 dark:border-sf-border hover:border-sf-accent/40 transition-all shadow-xs"
                >
                  <div onClick={() => playTrack(track, recentTracks, i)} className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer">
                    <div className="w-10 h-10 rounded-lg overflow-hidden bg-slate-100 dark:bg-sf-sunken shrink-0 border border-transparent dark:border-sf-border">
                      <MediaImage src={track.thumbnail} alt={track.title} className="w-full h-full object-cover" iconSize="sm" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold truncate text-slate-900 dark:text-sf-text group-hover:text-sf-accent dark:group-hover:text-sf-accent-2 transition-colors flex items-center gap-2">
                        {isThis && <Equalizer paused={!isPlaying} className="text-sf-accent-2 shrink-0" />}
                        <span className="truncate">{track.title}</span>
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{track.artist}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={() => toggleFavorite(track)}
                      className={`p-1.5 rounded-lg transition-colors cursor-pointer ${favorited ? 'text-rose-500' : 'text-slate-400 hover:text-slate-700 dark:hover:text-sf-text'}`}
                      aria-label={tr("Favori")}
                    >
                      <Heart className={`w-4 h-4 ${favorited ? 'fill-rose-500' : ''}`} />
                    </button>
                    <AddToPlaylistButton track={track} />
                    <button
                      onClick={() => addToQueue(track)}
                      className="p-1.5 text-slate-400 hover:text-sf-accent dark:hover:text-sf-accent-2 rounded-lg transition-colors cursor-pointer"
                      aria-label={tr("Ajouter à la file")}
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Vos coups de cœur */}
      {favorites.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Heart className="w-4 h-4 text-rose-500 fill-rose-500" />
              <h2 className="text-lg font-bold text-slate-900 dark:text-sf-text">{tr("Vos coups de cœur")} ({favorites.length})</h2>
            </div>
            <button onClick={() => setActiveView('playlists')} className="text-xs font-medium text-slate-500 hover:text-sf-accent dark:text-slate-400 dark:hover:text-sf-accent-2 flex items-center gap-1 transition-colors cursor-pointer">
              <span>{tr("Voir la playlist")}</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {favorites.slice(0, 4).map((track, i) => (
              <div
                key={track.id}
                style={{ ['--i' as any]: i }}
                onClick={() => playTrack(track, favorites, i)}
                className="sf-rise group p-2.5 rounded-xl bg-white dark:bg-sf-surface hover:bg-blue-50/30 dark:hover:bg-sf-raised border border-slate-200/80 dark:border-sf-border hover:border-sf-accent/40 transition-all cursor-pointer shadow-xs flex items-center gap-3"
              >
                <div className="w-11 h-11 rounded-lg overflow-hidden bg-slate-100 dark:bg-sf-sunken shrink-0 border border-transparent dark:border-sf-border">
                  <MediaImage src={track.thumbnail} alt={track.title} className="w-full h-full object-cover" iconSize="sm" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold truncate text-slate-900 dark:text-sf-text group-hover:text-sf-accent dark:group-hover:text-sf-accent-2 transition-colors">{track.title}</p>
                  <p className="text-[11px] text-slate-400 truncate">{track.artist}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
