import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { VideoItem, SubtitleSettings } from '../types';
import {
  saveVideoProgress,
  getVideoProgress,
  checkVideoFormatSupport,
  findNextEpisode,
} from '../services/videos';
import { convertSrtToVtt, createVttBlobUrl } from '../services/subtitles';
import { recordCategoryTime } from '../services/stats';
import { useLang, t } from '../i18n';
import {
  X,
  Play,
  Pause,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  PictureInPicture2,
  SkipForward,
  Subtitles,
  AlertTriangle,
  Sliders,
  Check,
} from 'lucide-react';

import { transcodeUrlForPath, probeVideo } from '../services/videoLibrary';
import { PcmPlayer } from '../services/pcmPlayer';

interface VideoPlayerModalProps {
  video: VideoItem;
  allVideos: VideoItem[];
  onClose: () => void;
  onSelectVideo: (video: VideoItem) => void;
}

export const VideoPlayerModal: React.FC<VideoPlayerModalProps> = ({
  video,
  allVideos,
  onClose,
  onSelectVideo,
}) => {
  const lang = useLang();
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(video.duration || 0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [showSubtitlesMenu, setShowSubtitlesMenu] = useState(false);
  const [subtitlesOffset, setSubtitlesOffset] = useState(0); // secondes
  const [subtitlesSize, setSubtitlesSize] = useState<'sm' | 'base' | 'lg' | 'xl'>('base');
  const [subtitlesColor, setSubtitlesColor] = useState<'white' | 'yellow' | 'cyan'>('yellow');
  const [unsupportedError, setUnsupportedError] = useState<string | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [mediaErrorCode, setMediaErrorCode] = useState<number | null>(null);
  const [mediaDiagnostic, setMediaDiagnostic] = useState<string | null>(null);
  // Mode de secours : conversion à la volée par FFmpeg quand Chromium ne sait pas décoder le fichier (HEVC, 10 bits, etc.)
  const [transcode, setTranscode] = useState<{ offset: number; duration: number; mode: 'webm' | 'frames' } | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [converting, setConverting] = useState(false);
  const offsetRef = useRef(0);
  offsetRef.current = transcode?.offset ?? 0;
  const [nextEpisodePrompt, setNextEpisodePrompt] = useState<VideoItem | null>(null);
  const [ytError, setYtError] = useState<number | null>(null);
  const ytFrameRef = useRef<HTMLIFrameElement>(null);
  const noFrameTimerRef = useRef<number | null>(null);

  // YouTube signale lui-même pourquoi une vidéo ne se lit pas (code d'erreur) : on l'écoute pour l'expliquer
  useEffect(() => {
    setYtError(null);
    if (video.source !== 'youtube') return;
    const onMsg = (e: MessageEvent) => {
      if (!/^https:\/\/(www\.)?youtube(-nocookie)?\.com$/.test(e.origin)) return;
      if (e.source !== ytFrameRef.current?.contentWindow) return;
      try {
        const d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
        if (d?.event === 'onError' && typeof d.info === 'number') setYtError(d.info);
      } catch {
        // message sans rapport
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [video.id, video.source]);

  // Vérification de format au chargement
  useEffect(() => {
    const filename = video.filePath || video.title;
    const formatCheck = checkVideoFormatSupport(filename);
    if (!formatCheck.supported && video.source === 'local') {
      setUnsupportedError(formatCheck.message || t("Ce fichier utilise un format que l'app ne lit pas directement."));
    } else {
      setUnsupportedError(null);
    }
  }, [video]);

  // Réinitialiser l'état du lecteur lorsqu'on change de vidéo.
  useEffect(() => {
    if (noFrameTimerRef.current !== null) window.clearTimeout(noFrameTimerRef.current);
    setMediaError(null);
    setMediaErrorCode(null);
    setMediaDiagnostic(null);
    setTranscode(null);
    setConverting(false);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(video.duration || 0);
    return () => {
      if (noFrameTimerRef.current !== null) window.clearTimeout(noFrameTimerRef.current);
    };
  }, [video.id, video.duration]);

  // Position de reprise : attendre les métadonnées pour éviter une recherche trop précoce.
  const restorePlaybackPosition = () => {
    const el = videoRef.current;
    if (!el || transcode || !Number.isFinite(el.duration) || el.duration <= 0) return;
    const saved = getVideoProgress(video.id);
    if (saved && !saved.completed && saved.position > 3) {
      const target = Math.min(Math.max(0, saved.position - 2), Math.max(0, el.duration - 0.25));
      try {
        el.currentTime = target;
        setCurrentTime(target);
      } catch (error) {
        console.warn('[SF Musique] Impossible de restaurer la position vidéo :', error);
      }
    }
  };

  // Sauvegarde périodique de la progression et stats de visionnage
  useEffect(() => {
    let lastRecorded = 0;
    const interval = setInterval(() => {
      if (videoRef.current && isPlaying) {
        const cur = videoRef.current.currentTime + offsetRef.current;
        const dur = (transcode ? transcode.duration : videoRef.current.duration) || duration;
        saveVideoProgress(video.id, cur, dur);
        recordCategoryTime('video', 2);
      }
    }, 2000);

    return () => clearInterval(interval);
  }, [video.id, isPlaying, duration]);

  // Détection épisode suivant
  const nextEp = findNextEpisode(video, allVideos);
  const currentVideoIndex = allVideos.findIndex((item) => item.id === video.id);
  const previousVideo = currentVideoIndex > 0 ? allVideos[currentVideoIndex - 1] : null;
  const nextVideo = nextEp || (currentVideoIndex >= 0 && currentVideoIndex < allVideos.length - 1 ? allVideos[currentVideoIndex + 1] : null);

  // Le portail sort le lecteur de la page animée (transform), sinon le fixed peut être limité
  // à la zone centrale et laisser la barre musicale visible en bas.
  useEffect(() => {
    document.documentElement.classList.add('sf-video-open');
    return () => document.documentElement.classList.remove('sf-video-open');
  }, []);

  const togglePlay = () => {
    if (!videoRef.current) return;
    if (videoRef.current.paused) {
      videoRef.current.play().then(() => { setIsPlaying(true); setMediaError(null); }).catch((error) => {
        const message = error instanceof Error ? error.message : String(error);
        setMediaError(`La lecture n'a pas pu démarrer : ${message}`);
        console.error('[SF Musique] Échec de video.play() :', error);
      });
    } else {
      videoRef.current.pause();
      setIsPlaying(false);
    }
  };

  const handleSeek = (newTime: number) => {
    if (!videoRef.current) return;
    if (transcode) {
      // Flux converti : on relance la conversion à partir de la nouvelle position.
      const t = Math.max(0, Math.min(Math.max(0, transcode.duration - 1), newTime));
      setTranscode({ ...transcode, offset: t });
      setCurrentTime(t);
      return;
    }
    videoRef.current.currentTime = Math.max(0, Math.min(duration, newTime));
    setCurrentTime(videoRef.current.currentTime);
  };

  const handleSkip = (seconds: number) => {
    if (!videoRef.current) return;
    handleSeek((transcode ? currentTime : videoRef.current.currentTime) + seconds);
  };

  const handleVolumeChange = (v: number) => {
    setVolume(v);
    setIsMuted(v === 0);
    if (videoRef.current) {
      videoRef.current.volume = v;
      videoRef.current.muted = v === 0;
    }
  };

  const toggleMute = () => {
    if (!videoRef.current) return;
    const next = !isMuted;
    setIsMuted(next);
    videoRef.current.muted = next;
  };

  const handleRateChange = (rate: number) => {
    setPlaybackRate(rate);
    if (videoRef.current) videoRef.current.playbackRate = rate;
  };

  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      document.exitFullscreen().then(() => setIsFullscreen(false)).catch(() => {});
    }
  };

  const togglePiP = async () => {
    if (!videoRef.current) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (document.pictureInPictureEnabled) {
        await videoRef.current.requestPictureInPicture();
      }
    } catch {
      // ignore
    }
  };

  // Clavier dans le lecteur vidéo
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) return;
      if (e.key === ' ' || e.key === 'k') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleSkip(10);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleSkip(-10);
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        toggleMute();
      } else if (e.key === 'p' || e.key === 'P') {
        e.preventDefault();
        togglePiP();
      } else if (e.key === 'Escape' && !document.fullscreenElement) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const formatTime = (secs: number) => {
    const s = Math.max(0, Math.floor(secs));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
    return `${m}:${String(sec).padStart(2, '0')}`;
  };

  // Traitement de fin de vidéo
  const handleEnded = () => {
    setIsPlaying(false);
    saveVideoProgress(video.id, duration, duration);
    if (nextEp) {
      setNextEpisodePrompt(nextEp);
    }
  };

  // Ne pas recréer une URL blob à chaque rendu React : cela interrompait certaines lectures.
  const videoSrc = useMemo(() => {
    if (transcode && video.nativePath) return transcodeUrlForPath(video.nativePath, transcode.offset, transcode.mode === 'frames' ? 'audio' : 'video');
    if (video.videoUrl) return video.videoUrl;
    if (video.fileBlob) return URL.createObjectURL(video.fileBlob);
    return '';
  }, [video.videoUrl, video.fileBlob, video.nativePath, transcode]);

  useEffect(() => {
    if (!videoSrc.startsWith('blob:')) return;
    return () => URL.revokeObjectURL(videoSrc);
  }, [videoSrc]);

  // Dernier secours : FFmpeg décode lui-même les images (JPEG) ; elles sont dessinées sur un canvas, synchronisées sur l'audio.
  const switchToFrames = () => {
    if (!transcode) return;
    const real = transcode.offset + (videoRef.current?.currentTime || 0);
    const t = Math.max(0, Math.min(Math.max(0, transcode.duration - 1), Number.isFinite(real) ? real : transcode.offset));
    setMediaError(null);
    setMediaErrorCode(null);
    setTranscode({ ...transcode, mode: 'frames', offset: t });
  };

  const startTranscode = async () => {
    if (!video.nativePath || transcode || converting) return;
    setConverting(true);
    setMediaError(null);
    setMediaErrorCode(null);
    try {
      const info = await probeVideo(video.nativePath);
      if (info.error) throw new Error(info.error);
      const saved = getVideoProgress(video.id);
      const dur = info.duration || video.duration || 0;
      const start = saved && !saved.completed && saved.position > 3 && dur > 0 ? Math.min(Math.max(0, saved.position - 2), Math.max(0, dur - 1)) : 0;
      setDuration(dur);
      setCurrentTime(start);
      setTranscode({ offset: start, duration: dur, mode: 'frames' });
    } catch (error) {
      setMediaError('Ce format n’est pas lisible directement et la conversion automatique (FFmpeg) a échoué.');
      setMediaErrorCode(4);
      setMediaDiagnostic(`FFmpeg : ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setConverting(false);
    }
  };

  const handleMediaError = async () => {
    const el = videoRef.current;
    if (noFrameTimerRef.current !== null) window.clearTimeout(noFrameTimerRef.current);
    const code = el?.error?.code ?? null;
    // Codec refusé par Chromium (erreur 3 ou 4) : bascule automatique vers la lecture convertie.
    if ((code === 3 || code === 4) && video.nativePath) {
      if (!transcode) { startTranscode(); return; }
      if (transcode.mode === 'webm') { switchToFrames(); return; }
    }
    const messages: Record<number, string> = {
      1: 'La lecture a été interrompue.',
      2: 'Impossible de recevoir le fichier vidéo. Vérifie que le disque ou le dossier contenant la vidéo est toujours accessible.',
      3: 'Le fichier a été reçu, mais son décodage a échoué. Le codec vidéo ou audio peut être incompatible avec cette version de SF Musique.',
      4: 'Le lecteur ne reconnaît pas la source vidéo. SF Musique vérifie maintenant l’accès au fichier local.'
    };
    const message = code ? messages[code] || 'Une erreur inconnue est survenue pendant la lecture.' : 'Le lecteur n’a pas pu charger cette vidéo.';
    setMediaError(message);
    setMediaErrorCode(code);
    setMediaDiagnostic('Vérification de la source locale…');
    setIsPlaying(false);

    let diagnostic = 'Adresse de lecture indisponible.';
    try {
      if (videoSrc && transcode) {
        // Flux converti : on lit le début pour savoir ce que FFmpeg a réellement produit.
        const ctrl = new AbortController();
        const response = await fetch(videoSrc, { cache: 'no-store', signal: ctrl.signal });
        if (!response.ok) {
          diagnostic = `Conversion FFmpeg : HTTP ${response.status} — ${(await response.text()).slice(0, 600)}`;
        } else {
          const reader = response.body!.getReader();
          let got = 0; let head = new Uint8Array(0);
          while (got < 262144) {
            const { value, done } = await reader.read();
            if (done || !value) break;
            if (head.length < 64) { const m = new Uint8Array(head.length + value.length); m.set(head); m.set(value, head.length); head = m; }
            got += value.length;
          }
          ctrl.abort();
          const sig = new TextDecoder('latin1').decode(head.slice(0, 64));
          diagnostic = `Conversion FFmpeg : ${got} octets reçus · format : ${sig.includes('ftyp') ? 'MP4' : sig.charCodeAt(0) === 0x1a ? 'WebM' : 'inconnu'} · Chromium refuse pourtant ce flux`;
        }
      } else if (videoSrc) {
        const response = await fetch(videoSrc, { method: 'HEAD', cache: 'no-store' });
        diagnostic = `Accès au fichier : HTTP ${response.status} ${response.statusText || ''} · Type : ${response.headers.get('content-type') || 'inconnu'} · Taille : ${response.headers.get('content-length') || 'inconnue'} octets`;
      }
    } catch (error) {
      diagnostic = `Vérification impossible : ${error instanceof Error ? error.message : String(error)}`;
    }
    setMediaDiagnostic(diagnostic);
    console.error('[SF Musique] Erreur média vidéo', {
      code,
      message: el?.error?.message,
      currentSrc: el?.currentSrc,
      networkState: el?.networkState,
      readyState: el?.readyState,
      videoId: video.id,
      nativePath: video.nativePath,
      diagnostic
    });
  };

  // Rendu des images JPEG envoyées par FFmpeg (mode « frames »)
  useEffect(() => {
    if (transcode?.mode !== 'frames' || !video.nativePath) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const ctrl = new AbortController();
    let alive = true;
    let raf = 0;
    // Horloge + son : PCM envoyé par FFmpeg, joué par Web Audio (remplace l'élément <audio>/<video> de Chromium)
    const player = new PcmPlayer(transcodeUrlForPath(video.nativePath, transcode.offset, 'pcm'), transcode.duration);
    player.volume = volume;
    player.muted = isMuted;
    (videoRef as any).current = player;
    player.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
    setMediaError(null);
    setMediaErrorCode(null);
    const clockTimer = window.setInterval(() => {
      setCurrentTime(player.currentTime + transcode.offset);
      if (player.ended) { window.clearInterval(clockTimer); handleEnded(); }
    }, 200);
    const queue: { pts: number; data: Uint8Array }[] = [];
    let drawing = false;
    let lastDrawn = -1;
    const FPS = 25;

    (async () => {
      try {
        const r = await fetch(transcodeUrlForPath(video.nativePath!, transcode.offset, 'frames'), { signal: ctrl.signal, cache: 'no-store' });
        if (!r.ok || !r.body) throw new Error(`HTTP ${r.status} ${(await r.text()).slice(0, 400)}`);
        const reader = r.body.getReader();
        let buf = new Uint8Array(1 << 20);
        let len = 0;
        let scan = 0;
        let n = 0;
        while (alive) {
          const { value, done } = await reader.read();
          if (done || !value) break;
          if (len + value.length > buf.length) {
            const nb = new Uint8Array(Math.max(buf.length * 2, len + value.length));
            nb.set(buf.subarray(0, len));
            buf = nb;
          }
          buf.set(value, len);
          len += value.length;
          // Chaque image JPEG se termine par FF D9
          for (let i = Math.max(scan, 1); i < len; i++) {
            if (buf[i - 1] === 0xff && buf[i] === 0xd9) {
              queue.push({ pts: n / FPS, data: buf.slice(0, i + 1) });
              n++;
              buf.copyWithin(0, i + 1, len);
              len -= i + 1;
              i = 0;
            }
          }
          scan = Math.max(0, len - 1);
          while (alive && queue.length > 90) await new Promise((res) => setTimeout(res, 40)); // ne pas saturer la mémoire
        }
      } catch (error) {
        if (!alive) return;
        setMediaError('Impossible d’afficher la vidéo, même en mode de compatibilité.');
        setMediaErrorCode(4);
        setMediaDiagnostic(`Mode images (FFmpeg) : ${error instanceof Error ? error.message : String(error)}`);
      }
    })();

    const tick = () => {
      if (!alive) return;
      const t = videoRef.current?.currentTime ?? 0;
      while (queue.length > 1 && queue[1].pts <= t) queue.shift();
      const f = queue[0];
      if (f && f.pts <= t + 0.01 && f.pts !== lastDrawn && !drawing) {
        drawing = true;
        lastDrawn = f.pts;
        createImageBitmap(new Blob([f.data as BlobPart], { type: 'image/jpeg' }))
          .then((bm) => {
            if (!alive) { bm.close(); return; }
            if (canvas.width !== bm.width || canvas.height !== bm.height) { canvas.width = bm.width; canvas.height = bm.height; }
            ctx.drawImage(bm, 0, 0);
            bm.close();
          })
          .catch(() => { /* image corrompue : on passe à la suivante */ })
          .finally(() => { drawing = false; });
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      alive = false; ctrl.abort(); cancelAnimationFrame(raf); window.clearInterval(clockTimer);
      player.dispose();
      if ((videoRef as any).current === player) (videoRef as any).current = null;
    };
  }, [transcode?.mode, transcode?.offset, video.nativePath]);

  return createPortal((
    <div
      ref={containerRef}
      className="fixed inset-0 z-50 bg-black flex flex-col items-center justify-center select-none"
      onMouseMove={() => setShowControls(true)}
    >
      {/* Barre supérieure */}
      <div
        className={`absolute top-0 inset-x-0 z-20 p-4 bg-gradient-to-b from-black/80 via-black/40 to-transparent flex items-center justify-between transition-opacity duration-300 ${
          showControls ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div className="flex items-center gap-3 text-white">
          <span className="px-2.5 py-1 text-xs font-semibold rounded-md bg-sf-accent text-white">
            {video.type === 'episode' ? t("Série") : video.type === 'movie' ? t("Film") : t("Vidéo")}
          </span>
          <h2 className="text-base font-bold text-slate-100 truncate max-w-xl">
            {video.title}
          </h2>
          {video.license && (
            <span className="text-xs text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/30">
              {video.license}
            </span>
          )}
        </div>
        <button
          onClick={onClose}
          className="p-2 text-white/80 hover:text-white rounded-full bg-white/10 hover:bg-white/20 transition-colors"
          title={t("Fermer le lecteur vidéo (Échap)")}
          aria-label={t("Fermer")}
        >
          <X className="w-6 h-6" />
        </button>
      </div>

      {/* Surface Vidéo */}
      <div className="relative w-full h-full flex items-center justify-center">
        {video.source === 'youtube' && video.youtubeId ? (
          // Lecteur YouTube officiel sans recouvrement illégal
          <iframe
            ref={ytFrameRef}
            key={video.youtubeId}
            src={`https://www.youtube-nocookie.com/embed/${video.youtubeId}?autoplay=1&enablejsapi=1&rel=0&playsinline=1`}
            title={video.title}
            className="w-full h-full border-0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            onLoad={() => {
              // « J'écoute » : sans cela YouTube n'envoie pas ses messages d'erreur
              try {
                ytFrameRef.current?.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*');
              } catch {
                // ignore
              }
            }}
          />
        ) : transcode?.mode === 'frames' ? (
          <>
            <canvas ref={canvasRef} className="w-full h-full object-contain bg-black" style={{ display: 'block', maxWidth: '100vw', maxHeight: '100vh' }} onClick={togglePlay} />
          </>
        ) : (
          <video
            key={`${video.id}:${videoSrc}`}
            ref={videoRef}
            src={videoSrc || undefined}
            className="w-full h-full object-contain bg-black"
            style={{ display: 'block', maxWidth: '100vw', maxHeight: '100vh' }}
            autoPlay
            playsInline
            preload="auto"
            onClick={togglePlay}
            onLoadStart={() => { setMediaError(null); setMediaErrorCode(null); }}
            onLoadedMetadata={() => {
              const el = videoRef.current;
              if (!el) return;
              setDuration(transcode ? transcode.duration : (Number.isFinite(el.duration) ? el.duration : (video.duration || 0)));
              restorePlaybackPosition();
            }}
            onLoadedData={() => {
              const el = videoRef.current;
              if (el) {
                if (el.videoWidth > 0 && noFrameTimerRef.current !== null) window.clearTimeout(noFrameTimerRef.current);
                console.info('[SF Musique] Image vidéo décodée', { width: el.videoWidth, height: el.videoHeight, currentSrc: el.currentSrc });
              }
            }}
            onCanPlay={() => { setMediaError(null); setMediaErrorCode(null); }}
            onError={handleMediaError}
            onTimeUpdate={() => {
              if (videoRef.current) {
                setCurrentTime(videoRef.current.currentTime + offsetRef.current);
                setDuration(transcode ? transcode.duration : (Number.isFinite(videoRef.current.duration) ? videoRef.current.duration : (video.duration || 0)));
              }
            }}
            onEnded={handleEnded}
            onPlay={() => {
              setIsPlaying(true);
              setMediaError(null);
              // Certains builds Electron peuvent démarrer l'audio sans décoder les images.
              if (noFrameTimerRef.current !== null) window.clearTimeout(noFrameTimerRef.current);
              noFrameTimerRef.current = window.setTimeout(() => {
                const el = videoRef.current;
                if (el && !el.paused && el.readyState >= 2 && el.videoWidth === 0) {
                  if (!transcode && video.nativePath) { startTranscode(); return; }
                  if (transcode?.mode === 'webm') { switchToFrames(); return; }
                  setMediaError('La lecture démarre, mais aucune image vidéo n’est décodée. Le codec ou le moteur graphique de cette version d’Electron est probablement en cause.');
                  setMediaErrorCode(3);
                }
              }, 2500);
            }}
            onPause={() => setIsPlaying(false)}
          >
            {/* Pistes de sous-titres converties */}
            {video.subtitles?.map((sub) => (
              <track
                key={sub.id}
                kind="subtitles"
                src={sub.vttUrl || (sub.vttContent ? createVttBlobUrl(convertSrtToVtt(sub.vttContent, subtitlesOffset)) : '')}
                srcLang={sub.lang}
                label={sub.label}
                default
              />
            ))}
          </video>
        )}

        {converting && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/80 text-center p-6" role="status">
            <div className="text-slate-100">
              <div className="w-10 h-10 mx-auto mb-3 border-4 border-white/20 border-t-sf-accent rounded-full animate-spin" />
              <p className="text-sm font-semibold">{t("Format non pris en charge directement : conversion automatique en cours…")}</p>
            </div>
          </div>
        )}

        {/* Fichier local introuvable (déplacé, supprimé, ou ajouté avant la mémorisation des chemins) */}
        {video.source === 'local' && (video.missing || !videoSrc) && (
          <div className="absolute inset-0 bg-black/90 z-30 flex items-center justify-center p-6 text-center" role="alert">
            <div className="max-w-md bg-slate-900 border border-amber-500/40 rounded-2xl p-6 text-slate-100 shadow-2xl">
              <AlertTriangle className="w-12 h-12 text-amber-400 mx-auto mb-4" />
              <h3 className="text-lg font-bold text-white mb-2">{t('Fichier introuvable')}</h3>
              <p className="text-sm text-slate-300 mb-5 leading-relaxed">{t("Ce fichier a été déplacé ou supprimé, ou il a été ajouté avant que l'application retienne son emplacement. Ajoute-le de nouveau avec « Ajouter des fichiers » ou « Surveiller & Scanner un dossier ».")}</p>
              <button onClick={onClose} className="px-4 py-2 rounded-xl bg-white/10 text-white text-sm font-semibold">{t('Fermer')}</button>
            </div>
          </div>
        )}

        {/* Vidéo YouTube indisponible : on explique pourquoi */}
        {ytError !== null && video.source === 'youtube' && (
          <div className="absolute inset-0 bg-black/90 z-30 flex items-center justify-center p-6 text-center" role="alert">
            <div className="max-w-md bg-slate-900 border border-amber-500/40 rounded-2xl p-6 text-slate-100 shadow-2xl">
              <AlertTriangle className="w-12 h-12 text-amber-400 mx-auto mb-4" />
              <h3 className="text-lg font-bold text-white mb-2">{t('Cette vidéo ne peut pas être lue ici')}</h3>
              <p className="text-sm text-slate-300 mb-5 leading-relaxed">
                {ytError === 100
                  ? t("Cette vidéo n'existe plus ou elle est privée.")
                  : ytError === 101 || ytError === 150
                    ? t("Son propriétaire interdit de la lire en dehors de YouTube. Tu peux l'ouvrir sur YouTube.")
                    : ytError === 2
                      ? t("Le lien de cette vidéo n'est pas valide.")
                      : t("YouTube n'a pas pu lire cette vidéo (code {code}). Tu peux l'ouvrir sur YouTube.", { code: ytError })}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <a href={`https://www.youtube.com/watch?v=${video.youtubeId}`} target="_blank" rel="noopener noreferrer" className="px-4 py-2 rounded-xl bg-sf-accent text-white text-sm font-semibold">{t('Ouvrir sur YouTube')}</a>
                {findNextEpisode(video, allVideos) && (
                  <button onClick={() => { const n = findNextEpisode(video, allVideos); if (n) onSelectVideo(n); }} className="px-4 py-2 rounded-xl bg-white/10 text-white text-sm font-semibold">{t('Épisode suivant')}</button>
                )}
                <button onClick={onClose} className="px-4 py-2 rounded-xl bg-white/10 text-white text-sm font-semibold">{t('Fermer')}</button>
              </div>
            </div>
          </div>
        )}

        {/* Erreur de chargement/décodage : ne jamais laisser un écran noir sans explication. */}
        {mediaError && !unsupportedError && video.source !== 'youtube' && (
          <div className="absolute inset-0 bg-black/90 z-30 flex items-center justify-center p-6 text-center" role="alert">
            <div className="max-w-lg bg-slate-900 border border-red-500/40 rounded-2xl p-6 text-slate-100 shadow-2xl">
              <AlertTriangle className="w-12 h-12 text-red-400 mx-auto mb-4" />
              <h3 className="text-lg font-bold text-white mb-2">{t('Impossible de lire cette vidéo')}</h3>
              <p className="text-sm text-slate-300 mb-4 leading-relaxed">{t(mediaError)}</p>
              {mediaDiagnostic && <p className="text-xs text-amber-200/90 mb-4 break-words">{mediaDiagnostic}</p>}
              {mediaErrorCode !== null && (
                <p className="text-xs text-slate-400 mb-4">{t('Code erreur du lecteur')}: {mediaErrorCode}</p>
              )}
              <div className="flex justify-center gap-3">
                <button
                  onClick={() => {
                    const el = videoRef.current;
                    if (!el) return;
                    setMediaError(null);
                    setMediaErrorCode(null);
                    setMediaDiagnostic(null);
                    el.load();
                    el.play().catch((error) => {
                      setMediaError(error instanceof Error ? error.message : 'La lecture a échoué après une nouvelle tentative.');
                    });
                  }}
                  className="px-4 py-2 rounded-xl bg-sf-accent text-white text-sm font-semibold"
                >{t('Réessayer')}</button>
                <button onClick={onClose} className="px-4 py-2 rounded-xl bg-white/10 text-white text-sm font-semibold">{t('Fermer')}</button>
              </div>
            </div>
          </div>
        )}

        {/* Alerte format non pris en charge */}
        {unsupportedError && (
          <div className="absolute inset-0 bg-black/90 z-30 flex items-center justify-center p-6 text-center">
            <div className="max-w-md bg-slate-900 border border-amber-500/40 rounded-2xl p-6 text-slate-100 shadow-2xl">
              <AlertTriangle className="w-12 h-12 text-amber-400 mx-auto mb-4" />
              <h3 className="text-lg font-bold text-white mb-2">
                {t("Format non pris en charge")}
              </h3>
              <p className="text-sm text-slate-300 mb-6 leading-relaxed">
                {unsupportedError}
              </p>
              <div className="flex gap-3 justify-center">
                <button
                  onClick={onClose}
                  className="px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-medium text-sm transition-colors"
                >
                  {t("Fermer")}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Proposition d'épisode suivant automatique */}
        {nextEpisodePrompt && (
          <div className="absolute bottom-24 right-8 z-40 bg-slate-900/95 border border-sf-accent rounded-2xl p-5 shadow-2xl max-w-sm animate-in fade-in slide-in-from-bottom-4">
            <span className="text-xs font-semibold text-sf-accent-2 uppercase tracking-wider block mb-1">
              {t("Épisode suivant disponible")}
            </span>
            <h4 className="text-sm font-bold text-white mb-3 truncate">
              {nextEpisodePrompt.title}
            </h4>
            <div className="flex gap-2">
              <button
                onClick={() => {
                  setNextEpisodePrompt(null);
                  onSelectVideo(nextEpisodePrompt);
                }}
                className="flex-1 py-2 rounded-xl bg-sf-accent hover:bg-sf-accent-deep text-white font-medium text-xs flex items-center justify-center gap-1.5 transition-colors"
              >
                <Play className="w-4 h-4 fill-current" />
                {t("Lancer la suite")}
              </button>
              <button
                onClick={() => setNextEpisodePrompt(null)}
                className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-slate-300 text-xs transition-colors"
              >
                {t("Ignorer")}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Barre de contrôle inférieure */}
      {video.source !== 'youtube' && (
        <div
          className={`absolute bottom-0 inset-x-0 z-20 p-4 bg-gradient-to-t from-black/90 via-black/50 to-transparent flex flex-col gap-2 transition-opacity duration-300 ${
            showControls ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          {/* Curseur de progression vidéo */}
          <div className="flex items-center gap-3">
            <span className="text-xs font-mono text-slate-300 w-12 text-right">
              {formatTime(currentTime)}
            </span>
            <input
              type="range"
              min={0}
              max={duration || 100}
              value={currentTime}
              onChange={(e) => handleSeek(parseFloat(e.target.value))}
              className="flex-1 h-1.5 bg-white/20 rounded-lg appearance-none cursor-pointer accent-sf-accent"
              aria-label={t("Position de lecture vidéo")}
            />
            <span className="text-xs font-mono text-slate-400 w-12">
              {formatTime(duration)}
            </span>
          </div>

          {/* Boutons d'action */}
          <div className="flex items-center justify-between gap-4 mt-1">
            <div className="flex items-center gap-2">
              <button
                onClick={togglePlay}
                className="p-2.5 rounded-full bg-white text-slate-900 hover:scale-105 transition-transform"
                title={isPlaying ? t("Pause (Espace)") : t("Lecture (Espace)")}
                aria-label={isPlaying ? t("Pause") : t("Lecture")}
              >
                {isPlaying ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 fill-current" />}
              </button>
              <button
                onClick={() => handleSkip(-10)}
                className="p-2 text-white/80 hover:text-white rounded-lg hover:bg-white/10 transition-colors"
                title={t("Reculer de 10 s")}
                aria-label={t("Reculer de 10 secondes")}
              >
                <RotateCcw className="w-5 h-5" />
              </button>
              <button
                onClick={() => handleSkip(10)}
                className="p-2 text-white/80 hover:text-white rounded-lg hover:bg-white/10 transition-colors"
                title={t("Avancer de 10 s")}
                aria-label={t("Avancer de 10 secondes")}
              >
                <RotateCw className="w-5 h-5" />
              </button>

              <button
                onClick={() => previousVideo && onSelectVideo(previousVideo)}
                disabled={!previousVideo}
                className="p-2 text-white/80 hover:text-white rounded-lg hover:bg-white/10 transition-colors flex items-center gap-1.5 text-xs font-medium disabled:opacity-30 disabled:cursor-not-allowed"
                title={previousVideo ? t("Vidéo précédente : {title}", { title: previousVideo.title }) : t("Aucune vidéo précédente")}
                aria-label={t("Vidéo précédente")}
              >
                <SkipForward className="w-5 h-5 rotate-180" />
                <span className="hidden sm:inline">{t("Précédent")}</span>
              </button>
              <button
                onClick={() => nextVideo && onSelectVideo(nextVideo)}
                disabled={!nextVideo}
                className="p-2 text-white/80 hover:text-white rounded-lg hover:bg-white/10 transition-colors flex items-center gap-1.5 text-xs font-medium disabled:opacity-30 disabled:cursor-not-allowed"
                title={nextVideo ? t("Vidéo suivante : {title}", { title: nextVideo.title }) : t("Aucune vidéo suivante")}
                aria-label={t("Vidéo suivante")}
              >
                <SkipForward className="w-5 h-5" />
                <span className="hidden sm:inline">{t("Suivant")}</span>
              </button>

              {/* Volume */}
              <div className="flex items-center gap-2 ml-2">
                <button
                  onClick={toggleMute}
                  className="p-1.5 text-white/80 hover:text-white"
                  aria-label={t("Couper le son")}
                >
                  {isMuted || volume === 0 ? <VolumeX className="w-5 h-5 text-red-400" /> : <Volume2 className="w-5 h-5" />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={isMuted ? 0 : volume}
                  onChange={(e) => handleVolumeChange(parseFloat(e.target.value))}
                  className="w-20 h-1 bg-white/20 rounded-lg appearance-none cursor-pointer accent-sf-accent"
                  aria-label={t("Volume vidéo")}
                />
              </div>
            </div>

            <div className="flex items-center gap-2">
              {/* Sélecteur de vitesse */}
              <div className="relative group">
                <button
                  className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-white/10 text-white hover:bg-white/20 transition-colors"
                  title={t("Vitesse de lecture")}
                >
                  {playbackRate}x
                </button>
                <div className="absolute bottom-full right-0 mb-2 hidden group-hover:flex flex-col bg-slate-900 border border-slate-700 rounded-xl p-1 shadow-xl">
                  {[0.5, 0.75, 1, 1.25, 1.5, 2].map((r) => (
                    <button
                      key={r}
                      onClick={() => handleRateChange(r)}
                      className={`px-3 py-1 text-xs rounded-lg text-left hover:bg-white/10 ${
                        playbackRate === r ? 'text-sf-accent-2 font-bold' : 'text-slate-300'
                      }`}
                    >
                      {r}x
                    </button>
                  ))}
                </div>
              </div>

              {/* Sous-titres */}
              <button
                onClick={() => setShowSubtitlesMenu((v) => !v)}
                className={`p-2 rounded-lg transition-colors ${
                  showSubtitlesMenu ? 'bg-sf-accent text-white' : 'text-white/80 hover:text-white hover:bg-white/10'
                }`}
                title={t("Réglage des sous-titres")}
                aria-label={t("Sous-titres")}
              >
                <Subtitles className="w-5 h-5" />
              </button>

              {/* PiP */}
              <button
                onClick={togglePiP}
                className="p-2 text-white/80 hover:text-white rounded-lg hover:bg-white/10 transition-colors"
                title={t("Image dans l'image (P)")}
                aria-label={t("Mode Image dans l'image")}
              >
                <PictureInPicture2 className="w-5 h-5" />
              </button>

              {/* Plein écran */}
              <button
                onClick={toggleFullscreen}
                className="p-2 text-white/80 hover:text-white rounded-lg hover:bg-white/10 transition-colors"
                title={t("Plein écran (F)")}
                aria-label={t("Plein écran")}
              >
                {isFullscreen ? <Minimize className="w-5 h-5" /> : <Maximize className="w-5 h-5" />}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Menu Sous-titres */}
      {showSubtitlesMenu && (
        <div className="absolute bottom-20 right-8 z-40 bg-slate-900/95 border border-sf-border rounded-2xl p-4 shadow-2xl w-72 text-slate-100 animate-in fade-in">
          <div className="flex items-center justify-between pb-2 border-b border-slate-800 mb-3">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <Sliders className="w-4 h-4 text-sf-accent-2" />
              {t("Réglage des sous-titres")}
            </div>
            <button onClick={() => setShowSubtitlesMenu(false)} className="text-slate-400 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <label className="block text-slate-400 mb-1">{t("Décalage audio/sous-titres")}</label>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setSubtitlesOffset((o) => o - 0.5)}
                  className="px-2 py-1 bg-white/10 rounded hover:bg-white/20"
                >
                  -0.5s
                </button>
                <span className="flex-1 text-center font-mono font-bold text-white">
                  {subtitlesOffset > 0 ? `+${subtitlesOffset}s` : `${subtitlesOffset}s`}
                </span>
                <button
                  onClick={() => setSubtitlesOffset((o) => o + 0.5)}
                  className="px-2 py-1 bg-white/10 rounded hover:bg-white/20"
                >
                  +0.5s
                </button>
              </div>
            </div>

            <div>
              <label className="block text-slate-400 mb-1">{t("Taille du texte")}</label>
              <div className="grid grid-cols-3 gap-1">
                {(['sm', 'base', 'lg'] as const).map((s) => (
                  <button
                    key={s}
                    onClick={() => setSubtitlesSize(s)}
                    className={`py-1 rounded font-medium ${
                      subtitlesSize === s ? 'bg-sf-accent text-white' : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    {s === 'sm' ? t("Petite") : s === 'base' ? t("Moyenne") : t("Grande")}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-slate-400 mb-1">{t("Couleur")}</label>
              <div className="flex gap-2">
                {(['white', 'yellow', 'cyan'] as const).map((c) => (
                  <button
                    key={c}
                    onClick={() => setSubtitlesColor(c)}
                    className={`flex-1 py-1 rounded text-center border ${
                      subtitlesColor === c ? 'border-sf-accent bg-sf-accent/20 font-bold' : 'border-transparent bg-white/10'
                    }`}
                  >
                    {c === 'white' ? t("Blanc") : c === 'yellow' ? t("Jaune") : t("Cyan")}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  ), document.body);
};
