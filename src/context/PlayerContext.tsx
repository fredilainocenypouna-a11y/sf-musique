import { t as tr } from '../i18n';
import { countStationClick } from '../services/radio';
import { isLocalPodcastUrl } from '../services/podcasts';
import { recordListening, flushStats } from '../services/stats';
import { prepareAudioElement, getFx, subscribeFx, fadeMultiplier } from '../services/audioFx';
import React, { createContext, useContext, useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { DEFAULT_KEYS } from '../config';
import { Track, Playlist, RepeatMode, SubtitleSettings, AppSettings, ActiveView } from '../types';
import { CURATED_TRACKS } from '../services/catalog';
import {
  saveOfflineTrack,
  getOfflineTrackBlob,
  deleteOfflineTrack,
  getAllOfflineTracks,
  getAllLocalAudioFiles,
  savePlaylist,
  getAllPlaylists,
  getAppData,
  setAppData,
  getCustomLyrics,
} from '../services/db';
import { findAlternativeTrack } from '../services/api';
import { parseLRC } from '../utils/lyrics';

interface PlayerContextType {
  // Playback state
  currentTrack: Track | null;
  queue: Track[];
  queueIndex: number;
  isPlaying: boolean;
  volume: number; // 0 to 1
  isMuted: boolean;
  isShuffle: boolean;
  repeatMode: RepeatMode;
  isVideoMode: boolean;
  isBuffering: boolean;
  lastError: string | null;
  setLastError: (m: string | null) => void;

  // Actions
  playTrack: (track: Track, newQueue?: Track[], index?: number) => void;
  togglePlay: () => void;
  pause: () => void;
  resume: () => void;
  nextTrack: () => void;
  prevTrack: () => void;
  seek: (seconds: number) => void;
  setVolume: (val: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  toggleVideoMode: () => void;
  addToQueue: (track: Track) => void;
  removeFromQueue: (index: number) => void;
  clearQueue: () => void;

  // Favorites & Playlists
  favorites: Track[];
  isFavorite: (track: Track) => boolean;
  toggleFavorite: (track: Track) => void;
  recentTracks: Track[];
  playlists: Playlist[];
  createPlaylist: (name: string, description?: string) => Promise<Playlist>;
  addTrackToPlaylist: (playlistId: string, track: Track) => Promise<void>;
  removeTrackFromPlaylist: (playlistId: string, trackId: string) => Promise<void>;
  deleteUserPlaylist: (playlistId: string) => Promise<void>;
  renamePlaylist: (playlistId: string, name: string, description?: string) => Promise<void>;
  reorderPlaylistTracks: (playlistId: string, fromIndex: number, toIndex: number) => Promise<void>;
  importPlaylists: (raw: unknown) => Promise<{ imported: number; tracks: number; skipped: number }>;

  // Offline Caching
  downloadTrackForOffline: (track: Track) => Promise<boolean>;
  removeOfflineTrack: (trackId: string) => Promise<void>;
  offlineTrackIds: Set<string>;

  // Settings & Theme
  settings: AppSettings;
  updateSettings: (newSettings: Partial<AppSettings>) => void;
  activeView: ActiveView;
  setActiveView: (view: ActiveView) => void;
  sleepEndsAt: number | null;
  sleepAfterTrack: boolean;
  setSleepTimer: (option: number | 'track' | null) => void;
  consumeSleepAfterTrack: () => boolean;
  isNowPlayingOpen: boolean;
  setIsNowPlayingOpen: (open: boolean) => void;
  isLyricsOpen: boolean;
  setIsLyricsOpen: (open: boolean) => void;
  isQueueOpen: boolean;
  setIsQueueOpen: (open: boolean) => void;

  // YouTube / Audio engine bridge refs
  ytPlayerRef: React.MutableRefObject<any>;
  audioElRef: React.MutableRefObject<HTMLAudioElement | null>;
  notifyPlayerError: (errorCode: number) => void;
}

const DEFAULT_SUBTITLES: SubtitleSettings = {
  fontSize: 'lg',
  fontFamily: 'sans',
  textAlign: 'center',
  syncOffset: 0,
  highlightColor: 'indigo',
  showTranslation: true,
  showRomanization: true,
  autoScroll: true,
};

const withDefaults = (s: AppSettings): AppSettings => {
  // Migration one-shot : le basculement automatique remplaçait le morceau écouté par une
  // « version alternative » différente, ce qui empêchait d'écouter le son demandé.
  // On le désactive pour les configurations existantes (settingsVersion < 1).
  const migratedAutoFallback = (s.settingsVersion ?? 0) < 1 ? false : s.autoFallbackOnError;
  return {
    ...s,
    youtubeApiKey: s.youtubeApiKey || DEFAULT_KEYS.youtube,
    jamendoClientId: s.jamendoClientId || DEFAULT_KEYS.jamendo,
    // les réglages enregistrés par une ancienne version n'ont pas les nouveaux champs des sous-titres
    subtitles: { ...DEFAULT_SUBTITLES, ...(s.subtitles || {}) },
    autoFallbackOnError: migratedAutoFallback,
    settingsVersion: Math.max(s.settingsVersion ?? 0, 1),
  };
};

const DEFAULT_SETTINGS: AppSettings = {
  themeMode: 'auto',
  youtubeApiKey: '',
  jamendoClientId: '',
  autoFallbackOnError: false,
  subtitles: DEFAULT_SUBTITLES,
  settingsVersion: 1,
  audioQuality: 'high',
};

const PlayerContext = createContext<PlayerContextType | null>(null);

// Un vrai fichier audio fait toujours plus de quelques Ko et n'est pas du texte
const isValidAudioBlob = (b: Blob | null | undefined): b is Blob =>
  !!b && b.size > 20000 && !b.type.startsWith('text/');

export const PlayerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // App settings & view
  const [settings, setSettings] = useState<AppSettings>(() => {
    try {
      const stored = localStorage.getItem('sf_settings');
      return withDefaults(stored ? { ...DEFAULT_SETTINGS, ...JSON.parse(stored) } : DEFAULT_SETTINGS);
    } catch {
      return DEFAULT_SETTINGS;
    }
  });

  const [activeView, setActiveView] = useState<ActiveView>('home');
  const [isLyricsOpen, setIsLyricsOpen] = useState(false);
  const [isNowPlayingOpen, setIsNowPlayingOpen] = useState(false);
  const [isQueueOpen, setIsQueueOpen] = useState(false);

  // Playback state
  const [queue, setQueue] = useState<Track[]>(CURATED_TRACKS);
  const [queueIndex, setQueueIndex] = useState<number>(0);
  const [currentTrack, setCurrentTrack] = useState<Track | null>(CURATED_TRACKS[0] || null);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  // Heure de lecture : simple référence (pas d'état) pour ne pas re-rendre toute l'application
  const playbackTimeRef = useRef<{ cur: number; dur: number }>({ cur: 0, dur: CURATED_TRACKS[0]?.duration || 0 });
  useEffect(() => {
    const onTime = (e: Event) => {
      const d = (e as CustomEvent).detail || {};
      playbackTimeRef.current = { cur: d.currentTime || 0, dur: d.duration || playbackTimeRef.current.dur };
    };
    window.addEventListener('sf_playback_time', onTime);
    return () => window.removeEventListener('sf_playback_time', onTime);
  }, []);
  const [volume, setVolumeState] = useState<number>(() => {
    const v = localStorage.getItem('sf_vol');
    return v !== null ? parseFloat(v) : 0.85;
  });
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [isShuffle, setIsShuffle] = useState<boolean>(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('off');
  const [isVideoMode, setIsVideoMode] = useState<boolean>(false);
  const [isBuffering, setIsBuffering] = useState<boolean>(false);
  const [lastError, setLastError] = useState<string | null>(null);

  // Data collections
  const [favorites, setFavorites] = useState<Track[]>([]);
  const [recentTracks, setRecentTracks] = useState<Track[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const playlistsRef = useRef<Playlist[]>([]);
  const [offlineTrackIds, setOfflineTrackIds] = useState<Set<string>>(new Set());

  // Bridge refs to players
  const ytPlayerRef = useRef<any>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const currentObjectUrlRef = useRef<string | null>(null);
  // Suivi de la chaîne de secours (évite les boucles sur le même morceau)
  const currentTrackRef = useRef<Track | null>(null);
  const fallbackChainRef = useRef<{ tried: Set<string>; count: number }>({ tried: new Set(), count: 0 });

  currentTrackRef.current = currentTrack;
  playlistsRef.current = playlists;

  // Load persisted data on mount
  useEffect(() => {
    async function initData() {
      try {
        const [favs, recs, pls, offlines] = await Promise.all([
          getAppData<Track[]>('favorites', []),
          getAppData<Track[]>('recent', []),
          getAllPlaylists(),
          getAllOfflineTracks(),
        ]);
        setFavorites(favs);
        setRecentTracks(recs);
        setPlaylists(pls);
        // Nettoyage : anciennes entrées factices (ex. titres YouTube « téléchargés » sans audio)
        const valid = offlines.filter((o) => o.track?.source !== 'youtube' && isValidAudioBlob(o.blob));
        const invalid = offlines.filter((o) => !valid.includes(o));
        await Promise.all(invalid.map((o) => deleteOfflineTrack(o.id)));
        setOfflineTrackIds(new Set(valid.map((o) => o.id)));
      } catch (e) {
        console.warn('Error loading initial data from DB:', e);
      }
    }
    initData();
  }, []);

  // Update theme mode in document classList
  useEffect(() => {
    const root = document.documentElement;
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

    const applyTheme = () => {
      if (settings.themeMode === 'dark') {
        root.classList.add('dark');
      } else if (settings.themeMode === 'light') {
        root.classList.remove('dark');
      } else {
        // Auto / system mode
        if (mediaQuery.matches) {
          root.classList.add('dark');
        } else {
          root.classList.remove('dark');
        }
      }
    };

    applyTheme();
    mediaQuery.addEventListener('change', applyTheme);
    return () => mediaQuery.removeEventListener('change', applyTheme);
  }, [settings.themeMode]);

  // Save settings when changed
  const updateSettings = useCallback((newSettings: Partial<AppSettings>) => {
    setSettings((prev) => {
      const merged = { ...prev, ...newSettings };
      if (newSettings.subtitles) {
        merged.subtitles = { ...prev.subtitles, ...newSettings.subtitles };
      }
      setAppData('settings', merged);
      return withDefaults(merged);
    });
  }, []);

  // Setup MediaSession API whenever currentTrack updates
  useEffect(() => {
    if (!currentTrack || typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;

    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentTrack.title,
        artist: currentTrack.artist,
        album: currentTrack.album || 'SF Musique',
        artwork: currentTrack.thumbnail
          ? [
              { src: currentTrack.thumbnail, sizes: '96x96', type: 'image/jpeg' },
              { src: currentTrack.thumbnail, sizes: '256x256', type: 'image/jpeg' },
              { src: currentTrack.thumbnail, sizes: '512x512', type: 'image/jpeg' },
            ]
          : [],
      });

      navigator.mediaSession.setActionHandler('play', () => resume());
      navigator.mediaSession.setActionHandler('pause', () => pause());
      navigator.mediaSession.setActionHandler('previoustrack', () => prevTrack());
      navigator.mediaSession.setActionHandler('nexttrack', () => nextTrack());
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (details.seekTime !== undefined) seek(details.seekTime);
      });
      navigator.mediaSession.setActionHandler('seekbackward', () => seek(Math.max(0, playbackTimeRef.current.cur - 10)));
      navigator.mediaSession.setActionHandler('seekforward', () => seek(Math.min(playbackTimeRef.current.dur, playbackTimeRef.current.cur + 10)));
    } catch (err) {
      console.warn('MediaSession handler warning:', err);
    }
  }, [currentTrack]);

  // Load custom lyrics if available in DB
  useEffect(() => {
    if (!currentTrack) return;
    let isMounted = true;

    async function checkCustomLyrics() {
      if (!currentTrack) return;
      const customLrc = await getCustomLyrics(currentTrack.id);
      if (customLrc && isMounted) {
        setCurrentTrack((prev) => (prev && prev.id === currentTrack.id ? { ...prev, lyrics: parseLRC(customLrc), rawLyrics: customLrc } : prev));
      }
    }
    checkCustomLyrics();

    return () => {
      isMounted = false;
    };
  }, [currentTrack?.id]);

  // Play track implementation
  const playTrack = useCallback(
    async (track: Track, newQueue?: Track[], index?: number, isFallback?: boolean) => {
      if (!isFallback) {
        fallbackChainRef.current = { tried: new Set(), count: 0 };
        setLastError(null);
      }
      let targetTrack = { ...track };

      const needsNet =
        track.source === 'youtube' ||
        track.source === 'radio' ||
        (track.source === 'podcast' && !isLocalPodcastUrl(track.audioUrl));
      if (needsNet && typeof navigator !== 'undefined' && !navigator.onLine) {
        setLastError(
          track.source === 'radio'
            ? tr("Pas de connexion Internet : les radios en ligne ne peuvent pas être écoutées hors-ligne.")
            : track.source === 'podcast'
              ? tr("Pas de connexion Internet : cet épisode n'est pas téléchargé. Les épisodes téléchargés restent disponibles hors-ligne.")
              : tr("Pas de connexion Internet : les titres YouTube ne peuvent pas être lus hors-ligne.")
        );
        return;
      }
      if (track.source === 'radio') countStationClick(track.id);

      // Check if track is available offline as cached blob or local file
      const offlineBlob = track.source === 'youtube' || track.source === 'radio' || track.source === 'podcast' ? null : await getOfflineTrackBlob(track.id);
      if (isValidAudioBlob(offlineBlob)) {
        targetTrack.localBlob = offlineBlob;
        targetTrack.isOfflineAvailable = true;
      }

      // If user passed a new queue
      if (newQueue && newQueue.length > 0) {
        setQueue(newQueue);
        const idx = index !== undefined ? index : newQueue.findIndex((t) => t.id === targetTrack.id);
        setQueueIndex(idx >= 0 ? idx : 0);
      } else {
        // Add to queue if not present
        const existingIdx = queue.findIndex((t) => t.id === targetTrack.id);
        if (existingIdx >= 0) {
          setQueueIndex(existingIdx);
        } else {
          setQueue((prev) => [targetTrack, ...prev]);
          setQueueIndex(0);
        }
      }

      setCurrentTrack(targetTrack);
      playbackTimeRef.current = { cur: 0, dur: targetTrack.duration || 0 };
      setIsPlaying(true);

      // Record to recent tracks
      setRecentTracks((prev) => {
        const filtered = prev.filter((t) => t.id !== targetTrack.id);
        const updated = [targetTrack, ...filtered].slice(0, 30);
        setAppData('recent', updated);
        return updated;
      });

      // Cleanup prior blob URL if any
      if (currentObjectUrlRef.current) {
        URL.revokeObjectURL(currentObjectUrlRef.current);
        currentObjectUrlRef.current = null;
      }

      // Route playback depending on source
      if (targetTrack.source === 'youtube' && !targetTrack.localBlob) {
        // Stop audio element
        if (audioElRef.current) {
          audioElRef.current.pause();
          audioElRef.current.removeAttribute('src');
        }

        // Trigger YouTube player
        if (ytPlayerRef.current && typeof ytPlayerRef.current.loadVideoById === 'function') {
          try {
            ytPlayerRef.current.loadVideoById(targetTrack.youtubeId);
            ytPlayerRef.current.setVolume(isMuted ? 0 : Math.round(volume * 100));
            ytPlayerRef.current.playVideo();
          } catch (e) {
            console.warn('Error commanding YouTube player:', e);
          }
        }
      } else {
        // Stop YouTube player if playing
        if (ytPlayerRef.current && typeof ytPlayerRef.current.stopVideo === 'function') {
          try {
            ytPlayerRef.current.stopVideo();
          } catch {
            // ignore
          }
        }

        // Native Audio element playback
        if (audioElRef.current) {
          prepareAudioElement(audioElRef.current); // égaliseur / visualiseur : branchement avant de charger la source
          if (targetTrack.localBlob) {
            const url = URL.createObjectURL(targetTrack.localBlob);
            currentObjectUrlRef.current = url;
            audioElRef.current.src = url;
          } else if (targetTrack.audioUrl) {
            audioElRef.current.src = targetTrack.audioUrl;
          }
          audioElRef.current.volume = isMuted ? 0 : volume;
          audioElRef.current.play().catch((err) => {
            console.warn('Audio play request interrupted:', err);
          });
        }
      }
    },
    [queue, volume, isMuted]
  );

  const pause = useCallback(() => {
    setIsPlaying(false);
    if (currentTrack?.source === 'youtube' && !currentTrack.localBlob) {
      if (ytPlayerRef.current && typeof ytPlayerRef.current.pauseVideo === 'function') {
        ytPlayerRef.current.pauseVideo();
      }
    } else {
      if (audioElRef.current) {
        audioElRef.current.pause();
      }
      try {
        ytPlayerRef.current?.pauseVideo?.();
      } catch {
        // ignore
      }
    }
  }, [currentTrack]);

  const resume = useCallback(() => {
    setIsPlaying(true);
    if (currentTrack?.source === 'youtube' && !currentTrack.localBlob) {
      if (ytPlayerRef.current && typeof ytPlayerRef.current.playVideo === 'function') {
        ytPlayerRef.current.playVideo();
      }
    } else {
      if (audioElRef.current) {
        audioElRef.current.play().catch((err) => console.warn('Audio resume error:', err));
      }
    }
  }, [currentTrack]);

  const togglePlay = useCallback(() => {
    if (isPlaying) {
      pause();
    } else {
      if (!currentTrack && queue.length > 0) {
        playTrack(queue[0], queue, 0);
      } else {
        resume();
      }
    }
  }, [isPlaying, pause, resume, currentTrack, queue, playTrack]);

  // ---------- Statistiques d'écoute ----------
  // Une fois par seconde, on regarde de combien la position de lecture a avancé. On ne compte que
  // l'avance normale (pause, chargement et sauts dans le titre n'ajoutent rien).
  const statsTrackRef = useRef<Track | null>(currentTrack);
  statsTrackRef.current = currentTrack;
  const statsTrackId = currentTrack?.id;
  useEffect(() => {
    if (!isPlaying || !statsTrackId) return;
    let lastPos = playbackTimeRef.current.cur;
    let lastWall = Date.now();
    let sinceFlush = 0;
    const iv = window.setInterval(() => {
      const now = Date.now();
      const wall = (now - lastWall) / 1000;
      const pos = playbackTimeRef.current.cur;
      const delta = pos - lastPos;
      lastWall = now;
      lastPos = pos;
      const track = statsTrackRef.current;
      // vitesse maximale 2× : la position ne peut pas avancer de plus de ~2,5× le temps écoulé
      if (track && delta > 0 && delta <= wall * 2.5 + 0.5) recordListening(track, delta, now);
      if (++sinceFlush >= 15) {
        sinceFlush = 0;
        flushStats();
      }
    }, 1000);
    return () => {
      window.clearInterval(iv);
      flushStats();
    };
  }, [isPlaying, statsTrackId]);

  // ---------- Minuteur de sommeil ----------
  const [sleepEndsAt, setSleepEndsAt] = useState<number | null>(null);
  const [sleepAfterTrack, setSleepAfterTrack] = useState(false);
  const sleepAfterTrackRef = useRef(false);
  sleepAfterTrackRef.current = sleepAfterTrack;
  const baseVolumeRef = useRef(1);
  baseVolumeRef.current = isMuted ? 0 : volume;
  const pauseRef = useRef(pause);
  pauseRef.current = pause;

  useEffect(() => {
    if (!sleepEndsAt) return;
    const FADE_MS = 8000; // le volume baisse doucement pendant les 8 dernières secondes
    const applyVolume = (v: number) => {
      if (audioElRef.current) audioElRef.current.volume = Math.max(0, Math.min(1, v));
      try {
        ytPlayerRef.current?.setVolume?.(Math.round(Math.max(0, Math.min(1, v)) * 100));
      } catch {
        // ignore
      }
    };
    const tick = window.setInterval(() => {
      const left = sleepEndsAt - Date.now();
      if (left <= 0) {
        clearInterval(tick);
        pauseRef.current();
        applyVolume(baseVolumeRef.current); // volume rétabli pour la prochaine écoute
        setSleepEndsAt(null);
      } else if (left < FADE_MS) {
        applyVolume(baseVolumeRef.current * (left / FADE_MS));
      }
    }, 250);
    return () => {
      clearInterval(tick);
      applyVolume(baseVolumeRef.current);
    };
  }, [sleepEndsAt]);

  const setSleepTimer = useCallback((option: number | 'track' | null) => {
    if (option === null) {
      setSleepEndsAt(null);
      setSleepAfterTrack(false);
    } else if (option === 'track') {
      setSleepEndsAt(null);
      setSleepAfterTrack(true);
    } else {
      setSleepAfterTrack(false);
      setSleepEndsAt(Date.now() + option * 60000);
    }
  }, []);

  // ---------- Fondu entre les titres (musique uniquement) ----------
  const [fadeCfg, setFadeCfg] = useState(() => getFx().fade);
  useEffect(() => subscribeFx(() => setFadeCfg(getFx().fade)), []);
  const fadeSource = currentTrack?.source;
  useEffect(() => {
    if (!fadeCfg.on || !isPlaying || !(fadeSource === 'youtube' || fadeSource === 'jamendo' || fadeSource === 'local')) return;
    let last = -1;
    const apply = (v: number) => {
      const vol = Math.max(0, Math.min(1, v));
      if (Math.abs(vol - last) < 0.01) return;
      last = vol;
      if (audioElRef.current && fadeSource !== 'youtube') audioElRef.current.volume = vol;
      try {
        if (fadeSource === 'youtube') ytPlayerRef.current?.setVolume?.(Math.round(vol * 100));
      } catch {
        // ignore
      }
    };
    const iv = window.setInterval(() => {
      if (sleepEndsAt && sleepEndsAt - Date.now() < 8500) return; // le minuteur gère déjà la descente du volume
      const { cur, dur } = playbackTimeRef.current;
      apply(baseVolumeRef.current * fadeMultiplier(cur, dur, fadeCfg.secs));
    }, 250);
    return () => {
      window.clearInterval(iv);
      apply(baseVolumeRef.current);
    };
  }, [fadeCfg.on, fadeCfg.secs, isPlaying, fadeSource, currentTrack?.id, sleepEndsAt]);

  // Appelé quand un titre se termine : si « à la fin du titre » est armé, on s'arrête
  const consumeSleepAfterTrack = useCallback(() => {
    if (!sleepAfterTrackRef.current) return false;
    setSleepAfterTrack(false);
    pauseRef.current();
    return true;
  }, []);

  const nextTrack = useCallback(() => {
    if (queue.length === 0) return;
    let nextIdx: number;

    if (isShuffle) {
      nextIdx = Math.floor(Math.random() * queue.length);
    } else {
      nextIdx = queueIndex + 1;
      if (nextIdx >= queue.length) {
        if (repeatMode === 'all') {
          nextIdx = 0;
        } else {
          // Finished playlist
          pause();
          return;
        }
      }
    }

    setQueueIndex(nextIdx);
    playTrack(queue[nextIdx], queue, nextIdx);
  }, [queue, queueIndex, isShuffle, repeatMode, pause, playTrack]);

  const prevTrack = useCallback(() => {
    if (playbackTimeRef.current.cur > 4) {
      seek(0);
      return;
    }
    if (queue.length === 0) return;
    const prevIdx = queueIndex > 0 ? queueIndex - 1 : queue.length - 1;
    setQueueIndex(prevIdx);
    playTrack(queue[prevIdx], queue, prevIdx);
  }, [queue, queueIndex, playTrack]);

  const seek = useCallback(
    (seconds: number) => {
      playbackTimeRef.current = { ...playbackTimeRef.current, cur: seconds };
      if (currentTrack?.source === 'youtube' && !currentTrack.localBlob) {
        if (ytPlayerRef.current && typeof ytPlayerRef.current.seekTo === 'function') {
          ytPlayerRef.current.seekTo(seconds, true);
        }
      } else {
        if (audioElRef.current) {
          audioElRef.current.currentTime = seconds;
        }
      }
    },
    [currentTrack]
  );

  const setVolume = useCallback(
    (val: number) => {
      const clamped = Math.max(0, Math.min(1, val));
      setVolumeState(clamped);
      setIsMuted(clamped === 0);
      localStorage.setItem('sf_vol', String(clamped));

      if (ytPlayerRef.current && typeof ytPlayerRef.current.setVolume === 'function') {
        ytPlayerRef.current.setVolume(Math.round(clamped * 100));
      }
      if (audioElRef.current) {
        audioElRef.current.volume = clamped;
      }
    },
    []
  );

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      const targetVol = next ? 0 : volume || 0.8;
      if (ytPlayerRef.current && typeof ytPlayerRef.current.setVolume === 'function') {
        ytPlayerRef.current.setVolume(Math.round(targetVol * 100));
      }
      if (audioElRef.current) {
        audioElRef.current.volume = targetVol;
      }
      return next;
    });
  }, [volume]);

  const toggleShuffle = useCallback(() => {
    setIsShuffle((prev) => !prev);
  }, []);

  const cycleRepeat = useCallback(() => {
    setRepeatMode((prev) => {
      if (prev === 'off') return 'all';
      if (prev === 'all') return 'one';
      return 'off';
    });
  }, []);

  const toggleVideoMode = useCallback(() => {
    setIsVideoMode((prev) => !prev);
  }, []);

  const addToQueue = useCallback((track: Track) => {
    setQueue((prev) => [...prev, track]);
  }, []);

  const removeFromQueue = useCallback(
    (index: number) => {
      setQueue((prev) => {
        const next = [...prev];
        next.splice(index, 1);
        return next;
      });
      if (index === queueIndex) {
        nextTrack();
      } else if (index < queueIndex) {
        setQueueIndex((prev) => prev - 1);
      }
    },
    [queueIndex, nextTrack]
  );

  const clearQueue = useCallback(() => {
    setQueue([]);
    setQueueIndex(-1);
    pause();
  }, [pause]);

  // Favorites
  const isFavorite = useCallback(
    (track: Track) => {
      return favorites.some((f) => f.id === track.id);
    },
    [favorites]
  );

  const toggleFavorite = useCallback((track: Track) => {
    setFavorites((prev) => {
      const exists = prev.some((f) => f.id === track.id);
      let updated: Track[];
      if (exists) {
        updated = prev.filter((f) => f.id !== track.id);
      } else {
        updated = [track, ...prev];
      }
      setAppData('favorites', updated);
      return updated;
    });
  }, []);

  // Playlists
  const createPlaylist = useCallback(async (name: string, description?: string) => {
    const newPl: Playlist = {
      id: `pl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: name.trim() || tr("Ma Playlist"),
      description,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      tracks: [],
    };
    await savePlaylist(newPl);
    playlistsRef.current = [newPl, ...playlistsRef.current];
    setPlaylists((prev) => [newPl, ...prev]);
    return newPl;
  }, []);

  const addTrackToPlaylist = useCallback(
    async (playlistId: string, track: Track) => {
      const target = playlistsRef.current.find((p) => p.id === playlistId);
      if (!target) return;
      const updatedPl: Playlist = {
        ...target,
        tracks: [
          ...target.tracks.filter((t) => t.id !== track.id),
          // une adresse blob: n'existe que pendant la session : on ne la garde pas
          track.thumbnail?.startsWith('blob:') ? { ...track, thumbnail: undefined } : track,
        ],
        updatedAt: Date.now(),
      };
      await savePlaylist(updatedPl);
      playlistsRef.current = playlistsRef.current.map((p) => (p.id === playlistId ? updatedPl : p));
      setPlaylists((prev) => prev.map((p) => (p.id === playlistId ? updatedPl : p)));
    },
    []
  );

  const removeTrackFromPlaylist = useCallback(
    async (playlistId: string, trackId: string) => {
      const target = playlistsRef.current.find((p) => p.id === playlistId);
      if (!target) return;
      const updatedPl: Playlist = {
        ...target,
        tracks: target.tracks.filter((t) => t.id !== trackId),
        updatedAt: Date.now(),
      };
      await savePlaylist(updatedPl);
      playlistsRef.current = playlistsRef.current.map((p) => (p.id === playlistId ? updatedPl : p));
      setPlaylists((prev) => prev.map((p) => (p.id === playlistId ? updatedPl : p)));
    },
    []
  );

  const deleteUserPlaylist = useCallback(async (playlistId: string) => {
    try {
      const { deletePlaylist: delPl } = await import('../services/db');
      await delPl(playlistId);
    } catch (e) {
      console.warn('Error deleting playlist:', e);
    }
    setPlaylists((prev) => prev.filter((p) => p.id !== playlistId));
  }, []);

  const renamePlaylist = useCallback(async (playlistId: string, name: string, description?: string) => {
    const target = playlistsRef.current.find((p) => p.id === playlistId);
    const clean = name.trim();
    if (!target || !clean) return;
    const updated: Playlist = {
      ...target,
      name: clean.slice(0, 60),
      description: description?.trim() || undefined,
      updatedAt: Date.now(),
    };
    await savePlaylist(updated);
    playlistsRef.current = playlistsRef.current.map((p) => (p.id === playlistId ? updated : p));
    setPlaylists((prev) => prev.map((p) => (p.id === playlistId ? updated : p)));
  }, []);

  const reorderPlaylistTracks = useCallback(async (playlistId: string, fromIndex: number, toIndex: number) => {
    const target = playlistsRef.current.find((p) => p.id === playlistId);
    if (!target) return;
    const n = target.tracks.length;
    if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0 || fromIndex >= n || toIndex >= n) return;
    const tracks = [...target.tracks];
    const [moved] = tracks.splice(fromIndex, 1);
    tracks.splice(toIndex, 0, moved);
    const updated: Playlist = { ...target, tracks, updatedAt: Date.now() };
    await savePlaylist(updated);
    playlistsRef.current = playlistsRef.current.map((p) => (p.id === playlistId ? updated : p));
    setPlaylists((prev) => prev.map((p) => (p.id === playlistId ? updated : p)));
  }, []);

  // Import robuste : accepte un tableau de playlists ou un fichier exporté par SF Musique
  const importPlaylists = useCallback(async (raw: unknown) => {
    const list: any[] | null = Array.isArray(raw)
      ? raw
      : raw && typeof raw === 'object' && Array.isArray((raw as any).playlists)
      ? (raw as any).playlists
      : null;
    if (!list) throw new Error(tr("Format de fichier non reconnu"));

    let imported = 0;
    let tracksCount = 0;
    let skipped = 0;
    const created: Playlist[] = [];
    const usedNames = new Set(playlistsRef.current.map((p) => p.name.toLowerCase()));

    for (const item of list) {
      if (!item || typeof item.name !== 'string' || !item.name.trim()) continue;
      const rawTracks: any[] = Array.isArray(item.tracks) ? item.tracks : Array.isArray(item.items) ? item.items : [];
      const seen = new Set<string>();
      const tracks: Track[] = [];
      for (const t of rawTracks) {
        if (!t || typeof t.id !== 'string' || typeof t.title !== 'string') {
          skipped++;
          continue;
        }
        // Les fichiers locaux ne sont pas transportables d'un appareil à l'autre
        if (t.source === 'local') {
          skipped++;
          continue;
        }
        if (seen.has(t.id)) continue;
        seen.add(t.id);
        const { localBlob, ...clean } = t;
        tracks.push(clean as Track);
      }
      let name = item.name.trim().slice(0, 60);
      if (usedNames.has(name.toLowerCase())) name = `${name} (importée)`;
      usedNames.add(name.toLowerCase());
      const pl: Playlist = {
        id: `pl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        name,
        description: typeof item.description === 'string' ? item.description : undefined,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        tracks,
      };
      await savePlaylist(pl);
      created.push(pl);
      imported++;
      tracksCount += tracks.length;
    }
    if (created.length > 0) {
      playlistsRef.current = [...created, ...playlistsRef.current];
      setPlaylists((prev) => [...created, ...prev]);
    }
    return { imported, tracks: tracksCount, skipped };
  }, []);

  // Offline Caching
  const downloadTrackForOffline = useCallback(async (track: Track): Promise<boolean> => {
    try {
      // YouTube : le téléchargement est interdit par les conditions d'utilisation de YouTube
      if (track.source === 'radio') {
        setLastError(tr("Les radios en direct ne peuvent pas être téléchargées."));
        return false;
      }
      if (track.source === 'podcast') {
        setLastError(tr("Les épisodes de podcasts se téléchargent depuis l'onglet « Podcasts »."));
        return false;
      }
      if (track.source === 'youtube') {
        setLastError(tr("Le téléchargement n'est pas disponible pour les titres YouTube. Utilise « Musique libre » ou « Ma musique » pour l'écoute hors-ligne."));
        return false;
      }

      let blob: Blob | null = null;
      if (track.source === 'local' && track.localBlob) {
        blob = track.localBlob;
      } else {
        const url = track.audioUrl || track.downloadUrl;
        if (!url) throw new Error(tr("Aucune source audio"));
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          setLastError(tr("Pas de connexion Internet : impossible de télécharger maintenant."));
          return false;
        }
        const res = await fetch(url);
        if (!res.ok) throw new Error(tr("Téléchargement échoué (") + res.status + ')');
        const raw = await res.blob();
        blob = raw.type && raw.type.startsWith('audio/') ? raw : new Blob([raw], { type: 'audio/mpeg' });
      }

      if (!isValidAudioBlob(blob)) throw new Error(tr("Fichier audio invalide"));

      await saveOfflineTrack(track, blob);
      setOfflineTrackIds((prev) => new Set([...prev, track.id]));
      setLastError('« ' + track.title + ' » est disponible hors-ligne.');
      return true;
    } catch (err) {
      console.error('Erreur téléchargement piste:', err);
      setLastError(tr("Téléchargement impossible. Vérifie ta connexion et réessaie."));
      return false;
    }
  }, []);

  const removeOfflineTrack = useCallback(async (trackId: string) => {
    await deleteOfflineTrack(trackId);
    setOfflineTrackIds((prev) => {
      const next = new Set(prev);
      next.delete(trackId);
      return next;
    });
  }, []);

  // YouTube Error handler and Anti-blocking Fallback
  const notifyPlayerError = useCallback(
    async (errorCode: number) => {
      console.warn('YouTube Player emitted error code:', errorCode);
      const failed = currentTrackRef.current; // toujours le morceau réellement en cours
      if (failed && (failed.source === 'radio' || failed.source === 'local' || failed.source === 'podcast')) {
        setIsPlaying(false);
        setLastError(
          failed.source === 'radio'
            ? tr("Cette station ne répond pas pour le moment. Essaie-en une autre.")
            : failed.source === 'podcast'
              ? tr("Impossible de lire cet épisode pour le moment (serveur du podcast indisponible ou fichier supprimé).")
              : tr("Impossible de lire ce fichier : il est peut-être corrompu ou dans un format non pris en charge.")
        );
        return;
      }
      let errorMsg = tr("Erreur de lecture");

      if (errorCode === 150 || errorCode === 101 || errorCode === 153) {
        errorMsg = tr("Vidéo restreinte à l'intégration par l'auteur (Code ") + errorCode + ').';
      } else if (errorCode === 100) {
        errorMsg = tr("Vidéo YouTube introuvable ou supprimée (Code 100).");
      } else if (errorCode === 2) {
        errorMsg = tr("Paramètre URL vidéo invalide (Code 2).");
      }

      setLastError(errorMsg);
      if (!failed) return;

      // Fichier local illisible : pas de recherche YouTube de secours, on s'arrête proprement
      if (failed.source !== 'youtube' || failed.localBlob) {
        setIsPlaying(false);
        setLastError(tr("Impossible de lire ce fichier audio (format non pris en charge ou fichier abîmé)."));
        return;
      }

      const chain = fallbackChainRef.current;
      chain.tried.add(failed.id);
      if (failed.youtubeId) chain.tried.add(failed.youtubeId);
      chain.count += 1;

      // Secours automatique : 3 essais maximum, jamais deux fois la même vidéo
      if (settings.autoFallbackOnError && chain.count <= 3) {
        try {
          const alternative = await findAlternativeTrack(failed, settings.youtubeApiKey, Array.from(chain.tried));
          if (alternative && !chain.tried.has(alternative.id)) {
            setLastError(`Basculement automatique vers version alternative : « ${alternative.title} »`);
            setTimeout(() => {
              playTrack(alternative, undefined, undefined, true);
            }, 1200);
            return;
          }
        } catch (e) {
          console.warn('Auto fallback failed:', e);
        }
      }

      // Plus d'alternative : morceau suivant de la file, sinon on s'arrête proprement
      setIsPlaying(false);
      if (queue.length > 1) {
        setLastError(errorMsg + ' Passage au morceau suivant…');
        setTimeout(() => nextTrack(), 2000);
      } else {
        setLastError(errorMsg + tr(" Essaie « Ouvrir sur YouTube » ou un autre titre."));
      }
    },
    [settings.autoFallbackOnError, settings.youtubeApiKey, playTrack, queue.length, nextTrack]
  );

  const contextValue = useMemo(
    () => ({
    currentTrack,
    queue,
    queueIndex,
    isPlaying,
    volume,
    isMuted,
    isShuffle,
    repeatMode,
    isVideoMode,
    isBuffering,
    lastError,
    setLastError,
    playTrack,
    togglePlay,
    pause,
    resume,
    nextTrack,
    prevTrack,
    seek,
    setVolume,
    toggleMute,
    toggleShuffle,
    cycleRepeat,
    toggleVideoMode,
    addToQueue,
    removeFromQueue,
    clearQueue,
    favorites,
    isFavorite,
    toggleFavorite,
    recentTracks,
    playlists,
    createPlaylist,
    addTrackToPlaylist,
    removeTrackFromPlaylist,
    deleteUserPlaylist,
    renamePlaylist,
    reorderPlaylistTracks,
    importPlaylists,
    downloadTrackForOffline,
    removeOfflineTrack,
    offlineTrackIds,
    settings,
    updateSettings,
    activeView,
    setActiveView,
    sleepEndsAt,
    sleepAfterTrack,
    setSleepTimer,
    consumeSleepAfterTrack,
    isNowPlayingOpen,
    setIsNowPlayingOpen,
    isLyricsOpen,
    setIsLyricsOpen,
    isQueueOpen,
    setIsQueueOpen,
    ytPlayerRef,
    audioElRef,
    notifyPlayerError,
    }),
    [currentTrack, queue, queueIndex, isPlaying, volume, isMuted, isShuffle, repeatMode, isVideoMode, isBuffering, lastError, playTrack, togglePlay, pause, resume, nextTrack, prevTrack, seek, setVolume, toggleMute, toggleShuffle, cycleRepeat, toggleVideoMode, addToQueue, removeFromQueue, clearQueue, favorites, isFavorite, toggleFavorite, recentTracks, playlists, createPlaylist, addTrackToPlaylist, removeTrackFromPlaylist, deleteUserPlaylist, renamePlaylist, reorderPlaylistTracks, importPlaylists, downloadTrackForOffline, removeOfflineTrack, offlineTrackIds, settings, updateSettings, activeView, setActiveView, sleepEndsAt, sleepAfterTrack, setSleepTimer, consumeSleepAfterTrack, isNowPlayingOpen, setIsNowPlayingOpen, isLyricsOpen, setIsLyricsOpen, isQueueOpen, setIsQueueOpen, ytPlayerRef, audioElRef, notifyPlayerError]
  );

  return <PlayerContext.Provider value={contextValue}>{children}</PlayerContext.Provider>;
};

export const usePlayer = () => {
  const context = useContext(PlayerContext);
  if (!context) {
    throw new Error('usePlayer must be used within a PlayerProvider');
  }
  return context;
};
