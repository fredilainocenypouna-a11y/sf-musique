import { t as tr } from '../i18n';
import React, { useEffect, useRef } from 'react';
import { usePlayer } from '../context/PlayerContext';
import { Minimize2 } from 'lucide-react';
import { getProgress, getRate, saveProgress } from '../services/podcasts';

declare global {
  interface Window {
    YT: any;
    onYouTubeIframeAPIReady: () => void;
  }
}

export const PersistentPlayer: React.FC = () => {
  const {
    currentTrack,
    isPlaying,
    volume,
    isMuted,
    repeatMode,
    isVideoMode,
    toggleVideoMode,
    nextTrack,
    consumeSleepAfterTrack,
    ytPlayerRef,
    audioElRef,
    notifyPlayerError,
  } = usePlayer();

  // Les callbacks du lecteur YouTube sont créés une seule fois : ils doivent lire
  // les valeurs les plus récentes via cette ref (sinon ils gardent l'état du 1er rendu).
  // Le lecteur YouTube ne doit réagir que si le morceau en cours est vraiment un titre YouTube.
  const isYtTrack = currentTrack?.source === 'youtube' && !currentTrack.localBlob;
  const latest = useRef({ nextTrack, consumeSleepAfterTrack, notifyPlayerError, repeatMode, volume, isMuted, isPlaying, isYtTrack });
  latest.current = { nextTrack, consumeSleepAfterTrack, notifyPlayerError, repeatMode, volume, isMuted, isPlaying, isYtTrack };

  const isYtApiLoaded = useRef<boolean>(false);
  const isYtReady = useRef<boolean>(false);
  const pendingVideoId = useRef<string | null>(null);
  const timePollerRef = useRef<number | null>(null);
  const ytContainerRef = useRef<HTMLDivElement>(null);

  // Initialize YouTube IFrame API
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const createPlayer = () => {
      if (!ytContainerRef.current) return;
      if (ytPlayerRef.current) return;

      try {
        // Clear any old elements inside our isolated container
        ytContainerRef.current.innerHTML = '';
        const targetEl = document.createElement('div');
        targetEl.style.width = '100%';
        targetEl.style.height = '100%';
        ytContainerRef.current.appendChild(targetEl);

        ytPlayerRef.current = new window.YT.Player(targetEl, {
          height: '100%',
          width: '100%',
          playerVars: {
            playsinline: 1,
            enablejsapi: 1,
            origin: window.location.origin,
            rel: 0,
            modestbranding: 1,
            controls: 1,
            iv_load_policy: 3,
            fs: 1,
          },
          events: {
            onReady: (event: any) => {
              isYtReady.current = true;
              const L = latest.current;
              event.target.setVolume(L.isMuted ? 0 : Math.round(L.volume * 100));
              if (pendingVideoId.current) {
                // Au démarrage on ne lance pas la lecture toute seule : on prépare seulement la vidéo
                if (L.isPlaying) event.target.loadVideoById(pendingVideoId.current);
                else event.target.cueVideoById(pendingVideoId.current);
                pendingVideoId.current = null;
              }
            },
            onStateChange: (event: any) => {
              // 0 = ended, 1 = playing, 2 = paused, 3 = buffering
              const L = latest.current;
              // Titre local en cours : le lecteur YouTube caché doit rester muet et ne rien déclencher
              if (!L.isYtTrack) {
                if (event.data === 1 || event.data === 3) {
                  try {
                    event.target.pauseVideo();
                  } catch {
                    // ignore
                  }
                }
                return;
              }
              if (event.data === 0) {
                if (L.consumeSleepAfterTrack()) return;
                if (L.repeatMode === 'one') {
                  event.target.seekTo(0);
                  event.target.playVideo();
                } else {
                  L.nextTrack();
                }
              } else if ((event.data === -1 || event.data === 5) && L.isPlaying) {
                // Vidéo chargée mais pas démarrée alors que l'utilisateur veut écouter : on relance
                setTimeout(() => {
                  try {
                    if (latest.current.isPlaying && latest.current.isYtTrack) event.target.playVideo();
                  } catch {
                    // ignore
                  }
                }, 400);
              }
            },
            onError: (event: any) => {
              if (!latest.current.isYtTrack) return; // erreur d'un lecteur YouTube inactif : on l'ignore
              latest.current.notifyPlayerError(event.data);
            },
          },
        });
      } catch (e) {
        console.warn('YouTube Player initialization failed:', e);
      }
    };

    const initYT = () => {
      if (window.YT && window.YT.Player) {
        createPlayer();
        return;
      }

      // Check if script tag is already in DOM
      if (!document.getElementById('youtube-iframe-api-script')) {
        const tag = document.createElement('script');
        tag.id = 'youtube-iframe-api-script';
        tag.src = 'https://www.youtube.com/iframe_api';
        document.head.appendChild(tag);
      }

      window.onYouTubeIframeAPIReady = () => {
        isYtApiLoaded.current = true;
        createPlayer();
      };
    };

    initYT();

    return () => {
      if (timePollerRef.current) {
        clearInterval(timePollerRef.current);
      }
    };
  }, []);

  // Update track in YouTube player when currentTrack changes
  useEffect(() => {
    if (!currentTrack || currentTrack.source !== 'youtube' || currentTrack.localBlob) {
      return;
    }

    const videoId = currentTrack.youtubeId;
    if (!videoId) return;

    // Si le lecteur est prêt, c'est playTrack() (PlayerContext) qui charge la vidéo.
    // Ici on ne garde que le cas « lecteur pas encore prêt » pour éviter un double chargement.
    if (!(isYtReady.current && ytPlayerRef.current)) {
      pendingVideoId.current = videoId;
    }
  }, [currentTrack?.id, currentTrack?.youtubeId]);

  // Sync polling for YouTube playback time and duration
  useEffect(() => {
    if (timePollerRef.current) clearInterval(timePollerRef.current);

    let tick = 0;
    timePollerRef.current = window.setInterval(() => {
      if (document.hidden && tick++ % 4 !== 0) return; // fenêtre cachée : 1 mise à jour par seconde
      if (currentTrack?.source === 'youtube' && !currentTrack.localBlob && isYtReady.current && ytPlayerRef.current) {
        try {
          if (typeof ytPlayerRef.current.getCurrentTime === 'function') {
            const cur = ytPlayerRef.current.getCurrentTime();
            const dur = ytPlayerRef.current.getDuration();
            if (isFinite(cur) && cur >= 0) {
              const event = new CustomEvent('sf_playback_time', {
                detail: { currentTime: cur, duration: isFinite(dur) && dur > 0 ? dur : currentTrack.duration },
              });
              window.dispatchEvent(event);
            }
          }
        } catch {
          // Player might be unready or loading
        }
      }
    }, 250);

    return () => {
      if (timePollerRef.current) clearInterval(timePollerRef.current);
    };
  }, [currentTrack]);

  // Podcasts : vitesse de lecture choisie (1× pour tout le reste)
  const applyRate = () => {
    const a = audioElRef.current;
    if (!a) return;
    const r = currentTrack?.source === 'podcast' ? getRate() : 1;
    a.defaultPlaybackRate = r; // conservé quand la source change
    a.playbackRate = r;
  };
  useEffect(() => {
    applyRate();
    window.addEventListener('sf_podcast_rate', applyRate);
    return () => window.removeEventListener('sf_podcast_rate', applyRate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTrack?.id, currentTrack?.source]);

  // Podcasts : sauvegarde de la position (toutes les 5 s, en pause et à la fermeture)
  const lastSaveRef = useRef(0);
  const saveNow = () => {
    const a = audioElRef.current;
    if (!a || currentTrack?.source !== 'podcast' || !currentTrack.id) return;
    const dur = isFinite(a.duration) && a.duration > 0 ? a.duration : currentTrack.duration || 0;
    if (a.currentTime > 1) saveProgress(currentTrack.id, a.currentTime, dur);
  };
  useEffect(() => {
    const onHide = () => saveNow();
    window.addEventListener('beforeunload', onHide);
    return () => window.removeEventListener('beforeunload', onHide);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTrack?.id]);

  const handleLoadedMetadata = () => {
    const a = audioElRef.current;
    if (!a || currentTrack?.source !== 'podcast') return;
    applyRate();
    const p = getProgress(currentTrack.id);
    if (p && !p.done && p.pos > 5 && (!isFinite(a.duration) || p.pos < a.duration - 15)) {
      try {
        a.currentTime = p.pos; // reprise là où l'écoute s'était arrêtée
      } catch {
        // ignore
      }
    }
  };

  // HTML5 Audio element event listeners
  const handleAudioTimeUpdate = () => {
    if (!audioElRef.current || currentTrack?.source === 'youtube') return;
    if (currentTrack?.source === 'podcast' && Date.now() - lastSaveRef.current > 5000) {
      lastSaveRef.current = Date.now();
      saveNow();
    }
    const cur = audioElRef.current.currentTime;
    const dur = audioElRef.current.duration;
    const event = new CustomEvent('sf_playback_time', {
      detail: { currentTime: cur, duration: isFinite(dur) && dur > 0 ? dur : currentTrack?.duration || 0 },
    });
    window.dispatchEvent(event);
  };

  const handleAudioEnded = () => {
    if (currentTrack?.source === 'podcast' && audioElRef.current) {
      const d = audioElRef.current.duration;
      saveProgress(currentTrack.id, isFinite(d) ? d : currentTrack.duration, isFinite(d) ? d : currentTrack.duration); // épisode terminé
    }
    if (consumeSleepAfterTrack()) return;
    if (repeatMode === 'one' && audioElRef.current) {
      audioElRef.current.currentTime = 0;
      audioElRef.current.play().catch(() => {});
    } else {
      nextTrack();
    }
  };

  return (
    <>
      {/* Native HTML5 Audio element */}
      <audio
        ref={audioElRef}
        onTimeUpdate={handleAudioTimeUpdate}
        onLoadedMetadata={handleLoadedMetadata}
        onPause={saveNow}
        onEnded={handleAudioEnded}
        onError={() => {
          const a = audioElRef.current;
          // Ignore les erreurs « source vide » quand on bascule vers YouTube
          if (isYtTrack || !a || !a.getAttribute('src')) return;
          notifyPlayerError(5);
        }}
        className="hidden"
        preload="auto"
      />

      {/* Persistent YouTube Iframe Container */}
      <div
        className={`fixed transition-all duration-300 z-40 ${
          isVideoMode && isYtTrack
            ? 'bottom-24 right-6 w-80 md:w-96 aspect-video bg-black rounded-xl overflow-hidden shadow-2xl border border-neutral-800'
            : 'w-80 aspect-video opacity-0 pointer-events-none -left-[9999px] bottom-0'
        }`}
        aria-hidden={!isVideoMode}
      >
        {/* Controls Overlay - always maintained in React virtual DOM to prevent insertBefore reconciliation errors */}
        <div
          className={`absolute top-2 right-2 z-50 flex items-center gap-1 bg-neutral-900/80 backdrop-blur-md rounded-lg p-1 transition-opacity duration-200 ${
            isVideoMode && isYtTrack ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          <button
            onClick={toggleVideoMode}
            className="p-1 text-neutral-300 hover:text-white transition-colors"
            title={tr("Réduire en mode audio en arrière-plan")}
            aria-label={tr("Réduire en arrière-plan")}
          >
            <Minimize2 className="w-4 h-4" />
          </button>
        </div>

        {/* Isolated leaf container for YouTube API - React never manages its children */}
        <div ref={ytContainerRef} className="w-full h-full" />
      </div>
    </>
  );
};
