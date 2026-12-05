import { t as tr } from './i18n';
import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { canScan, scanLibrary, isAutoScanEnabled } from './services/libraryScan';
import { PlayerProvider, usePlayer } from './context/PlayerContext';
import { Track } from './types';
import { streamUrlFor } from './services/libraryScan';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { PlayerBar } from './components/PlayerBar';
import { PersistentPlayer } from './components/PersistentPlayer';
import { QueueDrawer } from './components/QueueDrawer';
import { HomeView } from './views/HomeView';
const SearchView = lazy(() => import('./views/SearchView').then((m) => ({ default: m.SearchView })));
const LibraryView = lazy(() => import('./views/LibraryView').then((m) => ({ default: m.LibraryView })));
const VideosView = lazy(() => import('./views/VideosView').then((m) => ({ default: m.VideosView })));
const PlaylistsView = lazy(() => import('./views/PlaylistsView').then((m) => ({ default: m.PlaylistsView })));
const LyricsView = lazy(() => import('./views/LyricsView').then((m) => ({ default: m.LyricsView })));
const RadioView = lazy(() => import('./views/RadioView').then((m) => ({ default: m.RadioView })));
const PodcastsView = lazy(() => import('./views/PodcastsView').then((m) => ({ default: m.PodcastsView })));
const TvView = lazy(() => import('./views/TvView').then((m) => ({ default: m.TvView })));
const StatsView = lazy(() => import('./views/StatsView').then((m) => ({ default: m.StatsView })));
const RemoteView = lazy(() => import('./views/RemoteView').then((m) => ({ default: m.RemoteView })));
const NowPlayingView = lazy(() => import('./components/NowPlayingView').then((m) => ({ default: m.NowPlayingView })));
const SettingsView = lazy(() => import('./views/SettingsView').then((m) => ({ default: m.SettingsView })));
const DownloadsView = lazy(() => import('./views/DownloadsView').then((m) => ({ default: m.DownloadsView })));
import { QuickSearch } from './components/QuickSearch';
import { ShortcutsHelp } from './components/ShortcutsHelp';
import { EqualizerModal } from './components/EqualizerButton';
import { Onboarding, onboardingDone, markOnboardingDone } from './components/Onboarding';
import { SalonView } from './views/SalonView';
import { KaraokeModal } from './components/KaraokeModal';
import { RemotePairingModal } from './components/RemotePairingModal';
import { getAlarms, shouldAlarmTrigger, calculateFadeInVolume } from './services/alarm';
import { broadcastPlayerState } from './services/remoteControl';
import { viewForDigit } from './services/shortcuts';
import { applyAccessibility } from './services/accessibility';
import { hasYoutubeKey } from './services/youtubeKeys';
import { useLang, t } from './i18n';
import { startPodcastWatcher } from './services/podcastWatcher';
import { SeasonalExperience } from './components/SeasonalExperience';
import { ThemeSync } from './components/ThemeSync';
import { ErrorBoundary } from './components/ErrorBoundary';

const AppContent: React.FC = () => {
  const {
    activeView, isLyricsOpen, setIsLyricsOpen, isNowPlayingOpen, setIsNowPlayingOpen,
    togglePlay, nextTrack, prevTrack, seek, volume, setVolume, toggleMute, toggleShuffle, cycleRepeat, setActiveView, settings,
    currentTrack, isPlaying, isMuted, playTrack,
  } = usePlayer();
  const lang = useLang();

  // Ouverture directe d'un fichier audio (double-clic dans l'explorateur) : on le lit dans SF Musique
  useEffect(() => {
    const sf = (window as any).sf;
    if (!sf?.onOpenFile) return;
    const off = sf.onOpenFile(async (filePath: string) => {
      try {
        await sf.lib.open(filePath);
        const tags = (await sf.lib.tags(filePath)) || {};
        const base = String(filePath).split(/[\\/]/).pop() || filePath;
        const name = base.replace(/\.[^/.]+$/, '').replace(/_/g, ' ').trim();
        const track: Track = {
          id: 'loc_' + filePath,
          title: (tags.title && String(tags.title).trim()) || name,
          artist: (tags.artist && String(tags.artist).trim()) || 'Fichier local',
          album: tags.album || undefined,
          duration: typeof tags.duration === 'number' ? tags.duration : 0,
          source: 'local',
          audioUrl: streamUrlFor(filePath),
          genre: tags.genre,
          year: tags.year,
        };
        playTrack(track, [track], 0);
        setActiveView('home');
      } catch (e) {
        console.warn('Ouverture de fichier audio impossible :', e);
      }
    });
    return () => { try { off?.(); } catch {} };
  }, [playTrack, setActiveView]);
  useEffect(() => { const off = (window as any).sf?.downloads?.onUpdate?.((item: any) => window.dispatchEvent(new CustomEvent('sf_download_update', { detail: item }))); return () => off?.(); }, []);
  useEffect(() => { const off = (window as any).sf?.ytdl?.onUpdate?.((item: any) => window.dispatchEvent(new CustomEvent('sf_ytdl_update', { detail: item }))); return () => off?.(); }, []);

  // Veille des nouveaux épisodes de podcasts (tant que l'application est ouverte)
  useEffect(() => {
    const stop = startPodcastWatcher();
    const open = () => setActiveView('podcasts');
    window.addEventListener('sf_open_podcasts', open);
    return () => {
      stop();
      window.removeEventListener('sf_open_podcasts', open);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const ctl = useRef({ togglePlay, nextTrack, prevTrack, seek, volume, setVolume, toggleMute, toggleShuffle, cycleRepeat, setActiveView, activeView, isNowPlayingOpen });
  ctl.current = { togglePlay, nextTrack, prevTrack, seek, volume, setVolume, toggleMute, toggleShuffle, cycleRepeat, setActiveView, activeView, isNowPlayingOpen };

  // Diffusion de l'état en temps réel pour la télécommande smartphone (Module F)
  useEffect(() => {
    broadcastPlayerState({
      isPlaying,
      title: currentTrack?.title || t("SF Musique 3.0"),
      artist: currentTrack?.artist || '',
      thumbnail: currentTrack?.thumbnail,
      volume,
      isMuted,
      currentTime: timeRef.current.cur,
      duration: currentTrack?.duration || timeRef.current.dur || 0,
      source: currentTrack?.source || 'local',
      activeView,
    });
  }, [currentTrack, isPlaying, volume, isMuted, activeView]);

  // Écoute des commandes émises par la télécommande smartphone
  useEffect(() => {
    let channel: BroadcastChannel | null = null;
    try {
      if ('BroadcastChannel' in window) {
        channel = new BroadcastChannel('sf_remote_cmd_channel_v3');
        channel.onmessage = (e) => {
          const cmd = e.data;
          if (!cmd) return;
          const k = ctl.current;
          if (cmd.action === 'toggle' || cmd.action === 'play' || cmd.action === 'pause') k.togglePlay();
          else if (cmd.action === 'next') k.nextTrack();
          else if (cmd.action === 'prev') k.prevTrack();
          else if (cmd.action === 'volume' && typeof cmd.payload === 'number') k.setVolume(cmd.payload);
        };
      }
    } catch {
      // ignore
    }
    return () => channel?.close();
  }, []);


  // Fenêtres globales : aide (?), recherche rapide (Ctrl+K), égaliseur, guide de bienvenue
  const [showHelp, setShowHelp] = useState(false);
  const [showPalette, setShowPalette] = useState(false);
  const [showEq, setShowEq] = useState(false);
  const [showTour, setShowTour] = useState(false);
  const [showSalon, setShowSalon] = useState(false);
  const [showKaraoke, setShowKaraoke] = useState(false);
  const [showRemoteModal, setShowRemoteModal] = useState(false);

  // Détection URL pour mode télécommande direct sur smartphone
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('view') === 'remote') {
        setActiveView('remote');
      }
    } catch {
      // ignore
    }
  }, [setActiveView]);

  useEffect(() => {
    applyAccessibility();
  }, []);

  // Premier lancement : le guide s'ouvre une fois (sauf si une clé YouTube est déjà disponible)
  useEffect(() => {
    if (onboardingDone()) return;
    // Une clé personnelle ou une clé intégrée à l'application suffit : plus besoin de réclamer la clé.
    if (hasYoutubeKey(settings.youtubeApiKey)) markOnboardingDone();
    else setShowTour(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Écouteurs d'événements personnalisés pour SF Musique 3.0
  useEffect(() => {
    const open = () => setShowTour(true);
    window.addEventListener('sf_open_tour', open);
    const openHelp = () => setShowHelp(true);
    window.addEventListener('sf_open_help', openHelp);
    const openSalon = () => setShowSalon((s) => !s);
    window.addEventListener('sf_open_salon', openSalon);
    const openKaraoke = () => setShowKaraoke((k) => !k);
    window.addEventListener('sf_open_karaoke', openKaraoke);
    const openRemote = () => setShowRemoteModal((r) => !r);
    window.addEventListener('sf_open_remote_modal', openRemote);

    return () => {
      window.removeEventListener('sf_open_tour', open);
      window.removeEventListener('sf_open_help', openHelp);
      window.removeEventListener('sf_open_salon', openSalon);
      window.removeEventListener('sf_open_karaoke', openKaraoke);
      window.removeEventListener('sf_open_remote_modal', openRemote);
    };
  }, []);

  // Surveillance périodique du réveil musical (Module L)
  useEffect(() => {
    const checkAlarm = () => {
      const alarms = getAlarms();
      const now = new Date();
      for (const al of alarms) {
        if (shouldAlarmTrigger(al, now)) {
          // Déclencher lecture et montée progressive du volume
          ctl.current.togglePlay();
          let elapsed = 0;
          const fadeDuration = al.fadeInDurationSeconds || 60;
          const targetVol = ctl.current.volume || 0.8;
          ctl.current.setVolume(0.05);

          const fadeInterval = setInterval(() => {
            elapsed += 2;
            const newVol = calculateFadeInVolume(elapsed, fadeDuration, targetVol);
            ctl.current.setVolume(newVol);
            if (elapsed >= fadeDuration) {
              clearInterval(fadeInterval);
            }
          }, 2000);
          break;
        }
      }
    };

    const alarmInterval = setInterval(checkAlarm, 15000);
    return () => clearInterval(alarmInterval);
  }, []);

  const timeRef = useRef({ cur: 0, dur: 0 });

  // Suivi du temps de lecture (pour avancer / reculer)
  useEffect(() => {
    const h = (e: Event) => {
      const d = (e as CustomEvent).detail || {};
      timeRef.current = { cur: d.currentTime || 0, dur: d.duration || 0 };
    };
    window.addEventListener('sf_playback_time', h);
    return () => window.removeEventListener('sf_playback_time', h);
  }, []);

  // Scan automatique de la bibliothèque (application Windows) : au démarrage, puis quand on revient dans l'application
  useEffect(() => {
    if (!canScan()) return;
    let last = 0;
    const run = () => {
      if (!isAutoScanEnabled()) return;
      last = Date.now();
      void scanLibrary();
    };
    const t = setTimeout(run, 2500);
    const onFocus = () => {
      if (Date.now() - last > 5 * 60 * 1000) run();
    };
    window.addEventListener('focus', onFocus);
    return () => {
      clearTimeout(t);
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  // Raccourcis clavier (liste complète : touche ? ou src/services/shortcuts.ts)
  useEffect(() => {
    const TV_KEYS = new Set([' ', 'f', 'F', 'm', 'M', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', '0', '1', '2', '3', '4', '5', '6', '7', '8', '9']);
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = !!t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable);
      if (e.altKey || e.metaKey) return;
      const k = ctl.current;
      // Recherche rapide : fonctionne même dans un champ de saisie
      if (e.ctrlKey && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        setShowPalette((v) => !v);
        return;
      }
      if (typing) return;
      // Ctrl + 1…9 : changer d'onglet
      if (e.ctrlKey && /^[1-9]$/.test(e.key)) {
        const v = viewForDigit(e.key);
        if (v) {
          e.preventDefault();
          k.setActiveView(v);
        }
        return;
      }
      if (e.key === 'F11') {
        e.preventDefault();
        setShowSalon((s) => !s);
        return;
      }
      if (e.key === '?') {
        e.preventDefault();
        setShowHelp((v) => !v);
        return;
      }
      const clamp = (v: number) => Math.min(1, Math.max(0, v));
      const now = timeRef.current;
      if (e.ctrlKey) {
        if (e.key === 'ArrowRight') k.nextTrack();
        else if (e.key === 'ArrowLeft') k.prevTrack();
        else if (e.key === 'ArrowUp') k.setVolume(clamp(k.volume + 0.05));
        else if (e.key === 'ArrowDown') k.setVolume(clamp(k.volume - 0.05));
        else return;
        e.preventDefault();
        return;
      }
      // Sur l'onglet TV, la télévision gère elle-même ces touches
      if (k.activeView === 'tv' && TV_KEYS.has(e.key)) return;
      // Maj + flèches : avancer / reculer de 5 s, volume. Sur l'écran « En lecture », les flèches seules font pareil.
      if (e.shiftKey || k.isNowPlayingOpen) {
        let used = true;
        if (e.key === 'ArrowLeft') k.seek(Math.max(0, now.cur - 5));
        else if (e.key === 'ArrowRight') k.seek(Math.min(now.dur || Infinity, now.cur + 5));
        else if (e.key === 'ArrowUp') k.setVolume(clamp(k.volume + 0.05));
        else if (e.key === 'ArrowDown') k.setVolume(clamp(k.volume - 0.05));
        else used = false;
        if (used) {
          e.preventDefault();
          return;
        }
      }
      switch (e.key) {
        case ' ': e.preventDefault(); k.togglePlay(); break;
        case 'n': case 'N': k.nextTrack(); break;
        case 'p': case 'P': k.prevTrack(); break;
        case 'm': case 'M': k.toggleMute(); break;
        case 's': case 'S': k.toggleShuffle(); break;
        case 'r': case 'R': k.cycleRepeat(); break;
        case 'j': case 'J': k.seek(Math.max(0, now.cur - 10)); break;
        case 'l': case 'L': k.seek(Math.min(now.dur || Infinity, now.cur + 10)); break;
        case '+': case '=': k.setVolume(clamp(k.volume + 0.05)); break;
        case '-': k.setVolume(clamp(k.volume - 0.05)); break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Commandes venant de l'icône de la barre des tâches et des touches multimédia (application Windows)
  useEffect(() => {
    const sf = (window as any).sf;
    if (!sf?.onCmd) return;
    return sf.onCmd((c: string) => {
      const k = ctl.current;
      if (c === 'toggle') k.togglePlay();
      else if (c === 'next') k.nextTrack();
      else if (c === 'prev') k.prevTrack();
    });
  }, []);
  const mainRef = useRef<HTMLElement>(null);

  // Donne le focus à la zone de contenu pour que les flèches / Page ↓ fassent défiler
  useEffect(() => {
    mainRef.current?.focus({ preventScroll: true });
    mainRef.current?.scrollTo({ top: 0 });
    setIsNowPlayingOpen(false); // changer d'onglet ferme l'écran « En lecture »
  }, [activeView, setIsNowPlayingOpen]);

  return (
    <div className="h-screen overflow-hidden bg-[#F3F5FA] dark:bg-sf-bg text-slate-900 dark:text-sf-text transition-colors selection:bg-sf-accent/30 selection:text-sf-text">
      <ThemeSync />
      <SeasonalExperience />
      <a href="#sf-main" onClick={(e) => { e.preventDefault(); mainRef.current?.focus(); }} className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[60] focus:px-4 focus:py-2 focus:rounded-xl focus:bg-sf-accent focus:text-white focus:text-sm focus:font-semibold">
        {t('Aller au contenu')}
      </a>

      {/* Menu latéral (grand écran) ou tiroir (petit écran) */}
      <Sidebar key={`s-${lang}`} />

      {/* Persistent Audio & YouTube engine (never unmounted for continuous background playback) */}
      <PersistentPlayer />

      {/* Zone de contenu : à droite du menu latéral */}
      <div className="h-full flex flex-col transition-[padding] duration-300" style={{ paddingLeft: 'var(--sf-sidebar-w)' }}>
      <TopBar key={`t-${lang}`} onOpenPalette={() => setShowPalette(true)} />
      <main id="sf-main" key={`m-${lang}`} ref={mainRef} className="flex-1 min-h-0 overflow-y-auto pb-28 focus:outline-none" tabIndex={-1}>
        <div key={activeView} className="sf-page-enter">
        <Suspense fallback={<div className="p-8 text-sm text-slate-400 flex items-center gap-2"><span className="w-4 h-4 border-2 border-sf-accent-2 border-t-transparent rounded-full animate-spin" />{tr("Chargement…")}</div>}>
          <ErrorBoundary>
          {activeView === 'home' && <HomeView />}
          {activeView === 'search' && <SearchView />}
          {activeView === 'library' && <LibraryView />}
          {activeView === 'videos' && <VideosView />}
          {activeView === 'playlists' && <PlaylistsView />}
          {activeView === 'radio' && <RadioView />}
          {activeView === 'podcasts' && <PodcastsView />}
          {activeView === 'tv' && <TvView />}
          {activeView === 'stats' && <StatsView />}
          {activeView === 'lyrics' && <LyricsView />}
          {activeView === 'settings' && <SettingsView />}
          {activeView === 'downloads' && <DownloadsView />}
          {activeView === 'remote' && <RemoteView />}
          </ErrorBoundary>
        </Suspense>
        </div>
      </main>
      </div>

      {/* Sliding / Full Lyrics Overlay Modal when triggered from bottom bar outside the lyrics view */}
      {isLyricsOpen && activeView !== 'lyrics' && (
        <div className="fixed inset-0 top-16 bottom-24 z-40 bg-sf-bg/95 backdrop-blur-xl border-t border-sf-border md:left-[var(--sf-sidebar-w)] animate-in fade-in duration-200 flex flex-col">
          <Suspense fallback={null}>
            <ErrorBoundary>
              <LyricsView />
            </ErrorBoundary>
          </Suspense>
        </div>
      )}

      {/* Écran « En lecture » */}
      {isNowPlayingOpen && (
        <div className="fixed inset-0 top-16 bottom-24 z-40 md:left-[var(--sf-sidebar-w)] bg-sf-bg animate-in fade-in duration-200">
          <Suspense fallback={null}>
            <ErrorBoundary>
              <NowPlayingView />
            </ErrorBoundary>
          </Suspense>
        </div>
      )}

      {showPalette && (
        <QuickSearch
          onClose={() => setShowPalette(false)}
          onOpenEq={() => setShowEq(true)}
          onOpenHelp={() => setShowHelp(true)}
          onOpenTour={() => setShowTour(true)}
        />
      )}
      {showHelp && <ShortcutsHelp onClose={() => setShowHelp(false)} />}
      {showEq && <EqualizerModal onClose={() => setShowEq(false)} />}
      {showTour && <Onboarding onClose={() => setShowTour(false)} />}

      {/* Mode Salon TV plein écran (Module G) */}
      {showSalon && (
        <SalonView
          onClose={() => setShowSalon(false)}
          onNavigate={(v) => {
            setShowSalon(false);
            setActiveView(v);
          }}
        />
      )}

      {/* Mode Karaoké plein écran (Module J) */}
      {showKaraoke && (
        <KaraokeModal
          onClose={() => setShowKaraoke(false)}
          onOpenNowPlaying={() => {
            setShowKaraoke(false);
            setIsNowPlayingOpen(true);
          }}
        />
      )}

      {/* Modal Télécommande smartphone (Module F) */}
      {showRemoteModal && (
        <RemotePairingModal
          onClose={() => setShowRemoteModal(false)}
          onOpenRemoteView={() => {
            setShowRemoteModal(false);
            setActiveView('remote');
          }}
        />
      )}

      {/* Sliding Queue Drawer */}
      <QueueDrawer />

      {/* Responsive Bottom Player Bar */}
      <PlayerBar />
    </div>
  );
};

export default function App() {
  return (
    <PlayerProvider>
      <AppContent />
    </PlayerProvider>
  );
}
