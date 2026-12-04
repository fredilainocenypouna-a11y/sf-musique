import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Award, Mic2, Pause, Play, RotateCcw, SkipBack, SkipForward, SlidersHorizontal, Trash2, Trophy, X, Check, AlertTriangle, Maximize, Minimize } from 'lucide-react';
import { activeWordIndex, wordTimings } from '../utils/karaokeWords';
import { usePlayer } from '../context/PlayerContext';
import { fetchOnlineLyrics } from '../services/lyricsOnline';
import { saveCustomLyrics } from '../services/db';
import { parseLRC } from '../utils/lyrics';
import { t, tn, useLang } from '../i18n';
import {
  ContestScoreEntry,
  clearContestLeaderboard,
  getContestLeaderboard,
  getKaraokeRating,
  playApplauseSynthesis,
  saveContestScore,
} from '../services/karaokeScoring';
import { NoiseCalibration, ScoreSession, ScoreSnapshot, VoiceGate } from '../services/karaokeEngine';
import { MicDevice, MicError, MicMeter, describeMicError, listMicrophones } from '../services/karaokeMic';

interface KaraokeModalProps {
  onClose: () => void;
  onOpenNowPlaying: () => void;
}

type Theme = 'night' | 'neon' | 'sunset' | 'acoustic';
type Phase = 'off' | 'setup' | 'singing' | 'result';

const THEMES: Record<Theme, { bg: string; active: string; glow: string; accent: string }> = {
  night: { bg: '#050b1c', active: '#ffffff', glow: 'rgba(0,163,255,0.55)', accent: '#00A3FF' },
  neon: { bg: '#0b0314', active: '#f5d0fe', glow: 'rgba(217,70,239,0.6)', accent: '#e879f9' },
  sunset: { bg: '#170a05', active: '#fde68a', glow: 'rgba(251,146,60,0.55)', accent: '#fb923c' },
  acoustic: { bg: '#0b1512', active: '#d1fae5', glow: 'rgba(52,211,153,0.5)', accent: '#34d399' },
};
const THEME_LABEL: Record<Theme, string> = { night: 'Nuit', neon: 'Néon', sunset: 'Coucher', acoustic: 'Acoustique' };
const TEXT_SCALES = [0.85, 1, 1.25, 1.5];
const CAPTURE_LATENCY = 0.12; // le micro entend la voix un peu après ce qui est affiché

const fmt = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;

/** Petite fenêtre sombre (Échap pour fermer). */
const Dialog: React.FC<{ title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }> = ({ title, onClose, children, wide }) => {
  const ref = useRef<HTMLDivElement>(null);
  // `onClose` change à chaque affichage : on le garde dans une référence pour ne pas relancer l'effet
  // (sinon le focus était repris à chaque lettre tapée dans le champ du nom).
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const first = ref.current?.querySelector<HTMLElement>('input, select, textarea');
    (first || ref.current)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeRef.current();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, []);
  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div
        ref={ref}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className={`w-full ${wide ? 'max-w-xl' : 'max-w-md'} max-h-[88vh] overflow-y-auto rounded-3xl bg-[#0a1226] border border-white/10 shadow-2xl p-6 space-y-5 focus:outline-none`}
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-bold text-white">{title}</h2>
          <button onClick={onClose} className="p-1.5 rounded-full text-slate-400 hover:text-white hover:bg-white/10" aria-label={t('Fermer')}>
            <X className="w-4 h-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
};

/** Jauge du micro : se met à jour seule (sans redessiner tout le karaoké). */
const LiveMeter: React.FC<{ read: () => { level: number; voiced: boolean }; threshold?: boolean; className?: string }> = ({ read, className = '' }) => {
  const [v, setV] = useState({ level: 0, voiced: false });
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      setV(read());
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [read]);
  return (
    <div className={`h-2.5 rounded-full bg-white/10 overflow-hidden ${className}`} role="meter" aria-label={t('Niveau du micro')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v.level * 100)}>
      <div
        className={`h-full rounded-full transition-[background-color] duration-150 ${v.voiced ? 'bg-emerald-400' : v.level > 0.15 ? 'bg-amber-400' : 'bg-slate-500'}`}
        style={{ width: `${Math.max(2, v.level * 100)}%`, transition: 'width 60ms linear' }}
      />
    </div>
  );
};

const Bar: React.FC<{ label: string; value: number | null; hint: string }> = ({ label, value, hint }) => (
  <div>
    <div className="flex justify-between text-xs text-slate-300 mb-1">
      <span>{label}</span>
      <span className="tabular-nums">{value === null ? '—' : `${Math.round(value * 100)} %`}</span>
    </div>
    <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
      <div className="h-full rounded-full bg-gradient-to-r from-sky-500 to-emerald-400" style={{ width: `${(value ?? 0) * 100}%` }} />
    </div>
    <p className="text-[11px] text-slate-500 mt-1">{hint}</p>
  </div>
);

export const KaraokeModal: React.FC<KaraokeModalProps> = ({ onClose, onOpenNowPlaying }) => {
  useLang();
  const { currentTrack, isPlaying, togglePlay, nextTrack, prevTrack, seek, settings } = usePlayer();
  const [, forceRender] = useState(0);
  const [lyricsState, setLyricsState] = useState<'idle' | 'loading' | 'notfound'>('idle');

  const [mode, setMode] = useState<'free' | 'contest'>('free');
  const [phase, setPhase] = useState<Phase>('off');
  const [theme, setTheme] = useState<Theme>('night');
  const [textScale, setTextScale] = useState(1);
  const [syncOffset, setSyncOffset] = useState(0);
  const [showSettings, setShowSettings] = useState(false);
  const [showBoard, setShowBoard] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [board, setBoard] = useState<ContestScoreEntry[]>(() => getContestLeaderboard());

  // ----- temps de lecture -----
  const [now, setNow] = useState(0);
  const timeRef = useRef({ t: 0, at: 0 });
  const playingRef = useRef(isPlaying);
  playingRef.current = isPlaying;
  const durationRef = useRef(currentTrack?.duration || 0);
  durationRef.current = currentTrack?.duration || 0;
  const syncRef = useRef(syncOffset);
  syncRef.current = syncOffset;

  // ----- concours -----
  const [name, setName] = useState('');
  const [devices, setDevices] = useState<MicDevice[]>([]);
  const [deviceId, setDeviceId] = useState('');
  const [calib, setCalib] = useState<'idle' | 'running' | 'done'>('idle');
  const [micError, setMicError] = useState('');
  const [live, setLive] = useState<ScoreSnapshot | null>(null);
  const [result, setResult] = useState<ScoreSnapshot | null>(null);
  const meterRef = useRef<MicMeter | null>(null);
  const levelRef = useRef({ level: 0, voiced: false });
  const phaseRef = useRef<Phase>('off');
  phaseRef.current = phase;
  const calibRef = useRef<{ cal: NoiseCalibration; until: number } | null>(null);
  const thresholdRef = useRef(-45);
  const gateRef = useRef(new VoiceGate());
  const sessionRef = useRef<ScoreSession | null>(null);
  const resumeAfterCalib = useRef(false);

  const lyrics = currentTrack?.lyrics || [];

  // Pas de paroles synchronisées pour ce titre : on les cherche en ligne (comme l'écran Paroles), puis on les garde
  useEffect(() => {
    const track = currentTrack;
    if (!track || (track.lyrics && track.lyrics.length >= 2)) return;
    if (!settings.onlineLyrics || track.source === 'radio' || track.source === 'podcast') {
      setLyricsState('notfound');
      return;
    }
    let cancelled = false;
    setLyricsState('loading');
    fetchOnlineLyrics(track).then(async (lrc) => {
      if (cancelled) return;
      if (!lrc) return setLyricsState('notfound');
      const tagged = `[by:LRCLIB]\n${lrc}`;
      track.lyrics = parseLRC(tagged);
      track.rawLyrics = tagged;
      track.lyricsSource = 'lrclib';
      try {
        await saveCustomLyrics(track.id, tagged);
      } catch {
        // ignore
      }
      setLyricsState('idle');
      forceRender((n) => n + 1);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTrack?.id, settings.onlineLyrics]);
  const synced = lyrics.length >= 2;
  const effective = now + syncOffset;
  const activeIndex = useMemo(() => {
    let a = -1;
    for (let i = lyrics.length - 1; i >= 0; i--) {
      if (lyrics[i].time <= effective) {
        a = i;
        break;
      }
    }
    return a;
  }, [lyrics, effective]);

  const songTime = useCallback(() => {
    const { t: base, at } = timeRef.current;
    const extra = playingRef.current ? Math.min(0.6, (performance.now() - at) / 1000) : 0;
    return base + extra;
  }, []);

  // Position de lecture venant du lecteur
  useEffect(() => {
    const onTime = (e: Event) => {
      const d = (e as CustomEvent).detail || {};
      if (typeof d.currentTime !== 'number') return;
      const prev = timeRef.current.t;
      timeRef.current = { t: d.currentTime, at: performance.now() };
      setNow(d.currentTime);
      // Retour brutal au début (fin du titre en répétition) : la prestation est terminée
      if (phaseRef.current === 'singing' && prev > 20 && d.currentTime < prev - 8) finishRef.current();
    };
    window.addEventListener('sf_playback_time', onTime);
    return () => window.removeEventListener('sf_playback_time', onTime);
  }, []);

  // ----- micro -----
  const onFrame = useCallback((f: { level: number; voicedRaw: boolean; freq: number; db: number }, dtMs: number) => {
    const lv = levelRef.current;
    lv.level = lv.level * 0.55 + f.level * 0.45;
    const cal = calibRef.current;
    if (cal) {
      cal.cal.add(f.db);
      if (performance.now() >= cal.until) {
        thresholdRef.current = cal.cal.threshold();
        meterRef.current?.setThreshold(thresholdRef.current);
        calibRef.current = null;
        setCalib('done');
        if (resumeAfterCalib.current && !playingRef.current) togglePlayRef.current();
        resumeAfterCalib.current = false;
      }
      lv.voiced = false;
      return;
    }
    const voiced = gateRef.current.update(f.voicedRaw, dtMs);
    lv.voiced = voiced;
    if (phaseRef.current === 'singing' && playingRef.current && sessionRef.current) {
      sessionRef.current.addFrame(songTime() + syncRef.current - CAPTURE_LATENCY, voiced, f.freq, dtMs / 1000);
    }
  }, [songTime]);

  const togglePlayRef = useRef(togglePlay);
  togglePlayRef.current = togglePlay;

  const stopMic = useCallback(() => {
    meterRef.current?.stop();
    meterRef.current = null;
    calibRef.current = null;
    levelRef.current = { level: 0, voiced: false };
    gateRef.current.reset();
  }, []);

  useEffect(() => () => stopMic(), [stopMic]);

  // Plein écran natif : la fenêtre garde ses contrôles, la scène prend tout l'espace.
  useEffect(() => {
    const onChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onChange);
    onChange();
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  const toggleFullscreen = useCallback(() => {
    try {
      if (document.fullscreenElement) void document.exitFullscreen();
      else void document.documentElement.requestFullscreen?.();
    } catch {
      // navigateur sans API plein écran : sans conséquence
    }
  }, []);

  const refreshDevices = useCallback(async () => {
    const list = await listMicrophones();
    setDevices(list);
  }, []);

  /** Ouvre le micro et mesure le bruit de fond pendant 2 secondes (la musique est mise en pause). */
  const startCalibration = useCallback(async () => {
    setMicError('');
    setCalib('running');
    stopMic();
    resumeAfterCalib.current = playingRef.current;
    if (playingRef.current) togglePlayRef.current();
    const meter = new MicMeter(onFrame);
    meterRef.current = meter;
    calibRef.current = { cal: new NoiseCalibration(), until: performance.now() + 2000 };
    try {
      await meter.start(deviceId || undefined);
      void refreshDevices();
    } catch (e) {
      stopMic();
      setCalib('idle');
      setMicError(describeMicError(e instanceof MicError ? e.kind : 'other'));
      if (resumeAfterCalib.current) togglePlayRef.current();
      resumeAfterCalib.current = false;
    }
  }, [deviceId, onFrame, refreshDevices, stopMic]);

  const openContest = () => {
    setMode('contest');
    setPhase('setup');
    setResult(null);
    setCalib('idle');
    setMicError('');
    void refreshDevices();
  };
  const openFree = () => {
    stopMic();
    setMode('free');
    setPhase('off');
  };

  // Quitter la fenêtre de préparation arrête le micro
  const closeSetup = () => {
    stopMic();
    setCalib('idle');
    setMode('free');
    setPhase('off');
  };

  const startSinging = () => {
    sessionRef.current = new ScoreSession(lyrics.map((l) => ({ time: l.time })));
    gateRef.current.reset();
    setLive(null);
    setPhase('singing');
    seek(0);
    timeRef.current = { t: 0, at: performance.now() };
    if (!playingRef.current) window.setTimeout(() => togglePlayRef.current(), 150);
  };

  const finish = useCallback(() => {
    const session = sessionRef.current;
    if (!session || phaseRef.current !== 'singing') return;
    const r = session.finish();
    sessionRef.current = null;
    stopMic();
    setCalib('idle');
    setResult(r);
    setPhase('result');
    if (!r.noVoice && r.score !== null) {
      setBoard(saveContestScore(name || t('Chanteur anonyme'), currentTrack?.title || '', r.score, { presence: r.presence, timing: r.timing, stability: r.stability }));
      if (r.score >= 45) {
        try {
          playApplauseSynthesis(new (window.AudioContext || (window as any).webkitAudioContext)());
        } catch {
          // ignore
        }
      }
    }
    if (playingRef.current) togglePlayRef.current();
  }, [currentTrack?.title, name, stopMic]);
  const finishRef = useRef(finish);
  finishRef.current = finish;

  // Score en direct, 2 fois par seconde
  useEffect(() => {
    if (phase !== 'singing') return;
    const iv = window.setInterval(() => {
      if (sessionRef.current) setLive(sessionRef.current.snapshot());
    }, 500);
    return () => window.clearInterval(iv);
  }, [phase]);

  // Le titre change pendant la prestation : elle est terminée
  const trackId = currentTrack?.id;
  const trackAtStart = useRef(trackId);
  useEffect(() => {
    if (phase === 'singing') {
      if (trackAtStart.current !== trackId) finishRef.current();
    } else trackAtStart.current = trackId;
  }, [trackId, phase]);
  useEffect(() => {
    if (phase === 'singing') trackAtStart.current = trackId;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // ----- affichage des paroles -----
  const stageRef = useRef<HTMLDivElement>(null);
  const lineRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [offsetY, setOffsetY] = useState(0);
  const [stageW, setStageW] = useState(0);
  useLayoutEffect(() => {
    const el = lineRefs.current[Math.max(0, activeIndex)];
    const stage = stageRef.current;
    if (!el || !stage) return;
    setOffsetY(stage.clientHeight * 0.4 - (el.offsetTop + el.offsetHeight / 2));
  }, [activeIndex, textScale, stageW, lyrics.length, phase]);
  useEffect(() => {
    const onResize = () => setStageW(window.innerWidth + window.innerHeight);
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Échap : ferme d'abord les fenêtres, puis le karaoké
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (showBoard) setShowBoard(false);
      else if (showSettings) setShowSettings(false);
      else if (phase === 'setup') closeSetup();
      else if (phase === 'result') setPhase('off');
      else if (phase === 'singing') finish();
      else {
        stopMic();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showBoard, showSettings, phase, finish]);

  const th = THEMES[theme];
  const rating = result && result.score !== null && !result.noVoice ? getKaraokeRating(result.score) : null;
  const progress = durationRef.current > 0 && durationRef.current < 86400 ? Math.min(100, (now / durationRef.current) * 100) : 0;
  const readLevel = useCallback(() => levelRef.current, []);

  return (
    <div className="fixed inset-0 z-50 flex flex-col text-white select-none overflow-hidden" style={{ background: th.bg }} role="dialog" aria-label={t('Mode Karaoké')}>
      {/* Fond illustré : la pochette du titre, très floutée, pour une ambiance propre au morceau */}
      <div className="sf-karaoke-backdrop" aria-hidden="true">
        {currentTrack?.thumbnail && <img src={currentTrack.thumbnail} alt="" referrerPolicy="no-referrer" />}
        <div className="sf-karaoke-shade" />
      </div>
      <div className="relative flex flex-col flex-1 min-h-0">
      {/* Barre du haut : fine pour laisser la place aux paroles */}
      <header className="h-14 shrink-0 flex items-center gap-3 px-4 border-b border-white/10">
        <button
          onClick={() => {
            stopMic();
            onClose();
            onOpenNowPlaying();
          }}
          className="p-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/10"
          aria-label={t('En lecture')}
          title={t('En lecture')}
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold truncate leading-tight">{currentTrack?.title || t('Morceau de chant')}</p>
          <p className="text-xs text-slate-400 truncate leading-tight">{currentTrack?.artist || '—'}</p>
        </div>

        {phase === 'singing' && live && (
          <div className="hidden md:flex items-center gap-3 px-3 py-1.5 rounded-2xl bg-white/5 border border-white/10" aria-live="polite">
            <LiveMeter read={readLevel} className="w-24" />
            <span className="text-xs text-slate-400">{t('Note')}</span>
            <span className="text-lg font-black tabular-nums" style={{ color: th.accent }}>{live.score === null ? '—' : live.score}</span>
          </div>
        )}

        <div className="flex items-center gap-1 p-1 rounded-xl bg-white/10" role="tablist" aria-label={t('Mode')}>
          <button role="tab" aria-selected={mode === 'free'} onClick={openFree} className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${mode === 'free' ? 'bg-white text-slate-900' : 'text-slate-300 hover:text-white'}`}>
            {t('Paroles')}
          </button>
          <button role="tab" aria-selected={mode === 'contest'} onClick={openContest} className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${mode === 'contest' ? 'bg-amber-400 text-slate-900' : 'text-slate-300 hover:text-white'}`}>
            <Trophy className="w-3.5 h-3.5" /> {t('Concours')}
          </button>
        </div>
        <div className="relative">
          <button onClick={() => setShowSettings((v) => !v)} className="p-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/10" aria-label={t('Réglages du karaoké')} aria-expanded={showSettings}>
            <SlidersHorizontal className="w-5 h-5" />
          </button>
          {showSettings && (
            <div className="absolute right-0 top-11 z-20 w-72 rounded-2xl bg-sf-sunken border border-white/10 shadow-2xl p-4 space-y-4">
              <div>
                <p className="text-xs font-semibold text-slate-400 mb-2">{t('Taille du texte')}</p>
                <div className="flex gap-1.5">
                  {TEXT_SCALES.map((s) => (
                    <button key={s} onClick={() => setTextScale(s)} aria-pressed={textScale === s} className={`flex-1 py-1.5 rounded-lg text-xs font-semibold ${textScale === s ? 'bg-white text-slate-900' : 'bg-white/10 text-slate-300'}`}>
                      {Math.round(s * 100)} %
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-400 mb-2">{t('Ambiance')}</p>
                <div className="grid grid-cols-4 gap-1.5">
                  {(Object.keys(THEMES) as Theme[]).map((k) => (
                    <button key={k} onClick={() => setTheme(k)} aria-pressed={theme === k} className={`py-1.5 rounded-lg text-[11px] font-semibold ${theme === k ? 'bg-white text-slate-900' : 'bg-white/10 text-slate-300'}`}>
                      {t(THEME_LABEL[k])}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-400 mb-2">{t('Décalage des paroles')}</p>
                <div className="flex items-center gap-2">
                  <button onClick={() => setSyncOffset((s) => Math.round((s - 0.1) * 10) / 10)} className="px-3 py-1.5 rounded-lg bg-white/10 text-xs font-semibold">−0,1 s</button>
                  <span className="flex-1 text-center text-sm font-mono tabular-nums" style={{ color: th.accent }}>{syncOffset > 0 ? '+' : ''}{syncOffset.toFixed(1)} s</span>
                  <button onClick={() => setSyncOffset((s) => Math.round((s + 0.1) * 10) / 10)} className="px-3 py-1.5 rounded-lg bg-white/10 text-xs font-semibold">+0,1 s</button>
                </div>
                <p className="text-[11px] text-slate-500 mt-1.5">{t("Si les paroles sont en avance ou en retard sur la voix, corrige ici.")}</p>
              </div>
            </div>
          )}
        </div>
        <button
          onClick={toggleFullscreen}
          className="p-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/10"
          aria-label={isFullscreen ? t('Quitter le plein écran') : t('Plein écran')}
          title={isFullscreen ? t('Quitter le plein écran') : t('Plein écran')}
        >
          {isFullscreen ? <Minimize className="w-5 h-5" /> : <Maximize className="w-5 h-5" />}
        </button>
        <button onClick={() => { stopMic(); onClose(); }} className="p-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/10" aria-label={t('Fermer le karaoké')}>
          <X className="w-5 h-5" />
        </button>
      </header>

      {/* Scène : les paroles occupent tout l'espace disponible */}
      <main ref={stageRef} className="relative flex-1 min-h-0 overflow-hidden" aria-live="off">
        {lyrics.length > 0 ? (
          <div
            className="absolute inset-x-0 top-0 mx-auto w-full max-w-5xl px-6 text-center"
            style={{
              transform: `translateY(${offsetY}px)`,
              transition: 'transform 650ms cubic-bezier(0.22, 1, 0.36, 1)',
              WebkitMaskImage: 'none',
            }}
          >
            {lyrics.map((line, i) => {
              const d = i - activeIndex;
              const dist = Math.abs(activeIndex < 0 ? i : d);
              const isActive = i === activeIndex;
              const opacity = isActive ? 1 : dist === 1 ? 0.5 : dist === 2 ? 0.28 : dist === 3 ? 0.16 : 0.08;
              return (
                <div
                  key={i}
                  ref={(el) => { lineRefs.current[i] = el; }}
                  onClick={() => seek(Math.max(0, line.time - syncOffset))}
                  className="cursor-pointer py-[0.45em]"
                  style={{
                    fontSize: `calc(clamp(1.35rem, 3.4vw, 3rem) * ${textScale})`,
                    lineHeight: 1.22,
                    fontWeight: isActive ? 800 : 600,
                    color: isActive ? th.active : '#cbd5e1',
                    opacity,
                    transform: isActive ? 'scale(1)' : 'scale(0.9)',
                    transformOrigin: 'center',
                    textShadow: isActive ? `0 0 28px ${th.glow}` : 'none',
                    transition: 'opacity 450ms, transform 450ms, color 450ms',
                    textWrap: 'balance' as any,
                  }}
                  aria-current={isActive ? 'true' : undefined}
                >
                  {isActive && line.text ? (
                    (() => {
                      const end = lyrics[i + 1]?.time ?? Math.max(line.time + 4, durationRef.current || 0);
                      const words = wordTimings(line.text, line.time, Math.max(line.time + 0.6, end));
                      const wi = activeWordIndex(words, effective);
                      return (
                        <span className="inline-flex flex-wrap justify-center gap-x-[0.3em] gap-y-1">
                          {words.length > 0
                            ? words.map((w, k) => {
                                const sung = k <= wi;
                                const current = k === wi;
                                return (
                                  <span
                                    key={`${k}-${w.text}`}
                                    className="sf-kword"
                                    style={{
                                      color: current ? th.active : sung ? '#e2e8f0' : 'rgba(203,213,225,0.42)',
                                      textShadow: current ? `0 0 26px ${th.glow}` : 'none',
                                      transform: current ? 'scale(1.05)' : 'scale(1)',
                                      fontWeight: current ? 900 : 700,
                                    }}
                                  >
                                    {w.text}
                                  </span>
                                );
                              })
                            : line.text}
                        </span>
                      );
                    })()
                  ) : (
                    line.text || '♪'
                  )}
                  {line.translation && <div className="mt-1 text-[0.45em] font-normal italic text-slate-400">{line.translation}</div>}
                </div>
              );
            })}
            <div style={{ height: '60vh' }} aria-hidden="true" />
          </div>
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6 gap-2">
            <Mic2 className="w-10 h-10 text-slate-500" />
            <p className="text-lg font-semibold text-slate-200">{lyricsState === 'loading' ? t('Recherche des paroles en ligne…') : t('Paroles non synchronisées')}</p>
            {lyricsState !== 'loading' && <p className="text-sm text-slate-400 max-w-md">{t("Ce titre n'a pas encore de paroles avec repères de temps. Ouvre l'écran Paroles pour les chercher ou les saisir.")}</p>}
          </div>
        )}
        {/* Voiles haut et bas pour fondre les lignes qui s'éloignent */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-24" style={{ background: `linear-gradient(${th.bg}, transparent)` }} />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28" style={{ background: `linear-gradient(transparent, ${th.bg})` }} />

        {/* Indicateur discret en prestation (petit écran) */}
        {phase === 'singing' && (
          <div className="md:hidden absolute top-3 right-3 flex items-center gap-2 px-3 py-1.5 rounded-2xl bg-black/50 border border-white/10">
            <LiveMeter read={readLevel} className="w-16" />
            <span className="text-sm font-black tabular-nums" style={{ color: th.accent }}>{live?.score ?? '—'}</span>
          </div>
        )}

        {/* ----- Préparation du concours ----- */}
        {phase === 'setup' && (
          <Dialog title={t('Concours de karaoké')} onClose={closeSetup} wide>
            <p className="text-sm text-slate-300">
              {t("La note mesure ta présence sur les paroles, le moment où tu démarres chaque ligne et la stabilité de ta voix. Elle ne compare pas ta voix à la mélodie d'origine. Utilise un casque pour une mesure plus fiable.")}
            </p>
            {!synced && (
              <p className="flex gap-2 text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-xl p-3">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" /> {t("Ce titre n'a pas de paroles synchronisées : seule ta présence et la stabilité de ta voix seront notées, pas le timing.")}
              </p>
            )}
            <label className="block text-xs text-slate-400">
              {t('Nom du chanteur')}
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={30} placeholder={t('Ton prénom ou pseudo')} className="mt-1 w-full px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-sm text-white focus:outline-none focus:border-amber-400 select-text" />
            </label>
            {devices.length > 1 && (
              <label className="block text-xs text-slate-400">
                {t('Micro')}
                <select value={deviceId} onChange={(e) => { setDeviceId(e.target.value); setCalib('idle'); stopMic(); }} className="mt-1 w-full px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-sm text-white">
                  <option value="">{t('Micro par défaut')}</option>
                  {devices.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                </select>
              </label>
            )}
            <div className="rounded-2xl bg-white/5 border border-white/10 p-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold">{t('Test du micro')}</p>
                  <p className="text-xs text-slate-400">
                    {calib === 'idle' && t('Reste silencieux 2 secondes pour que le micro mesure le bruit ambiant.')}
                    {calib === 'running' && t('Silence, s’il te plaît… mesure en cours.')}
                    {calib === 'done' && t('Parle ou chante : la jauge doit monter et devenir verte.')}
                  </p>
                </div>
                <button onClick={startCalibration} disabled={calib === 'running'} className="shrink-0 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold disabled:opacity-50 flex items-center gap-1.5">
                  <Mic2 className="w-3.5 h-3.5" /> {calib === 'done' ? t('Refaire le test') : t('Tester le micro')}
                </button>
              </div>
              {(calib === 'running' || calib === 'done') && <LiveMeter read={readLevel} />}
              {calib === 'done' && (
                <p className="text-xs text-emerald-300 flex items-center gap-1.5"><Check className="w-3.5 h-3.5" /> {t('Micro prêt.')}</p>
              )}
              {micError && <p className="text-xs text-rose-300" role="alert">{micError}</p>}
            </div>
            <div className="flex items-center justify-between gap-3">
              <button onClick={() => setShowBoard(true)} className="text-xs font-semibold text-amber-300 hover:text-amber-200 flex items-center gap-1.5"><Award className="w-4 h-4" /> {t('Palmarès')}</button>
              <button onClick={startSinging} disabled={calib !== 'done'} className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-extrabold text-sm disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-2">
                <Mic2 className="w-4 h-4" /> {t('Chanter depuis le début')}
              </button>
            </div>
            {calib !== 'done' && <p className="text-[11px] text-slate-500 -mt-2 text-right">{t('Fais d’abord le test du micro.')}</p>}
          </Dialog>
        )}

        {/* ----- Résultat ----- */}
        {phase === 'result' && result && (
          <Dialog title={t('Résultat')} onClose={() => setPhase('off')}>
            {result.noVoice ? (
              <div className="text-center space-y-3 py-2">
                <Mic2 className="w-10 h-10 mx-auto text-slate-500" />
                <p className="text-base font-bold">{t('Aucune voix détectée')}</p>
                <p className="text-sm text-slate-400">{t("Aucune note n'est donnée sans voix. Vérifie que le bon micro est choisi, rapproche-le de ta bouche et refais le test du micro.")}</p>
              </div>
            ) : (
              <>
                <div className="text-center">
                  <p className="text-xs uppercase tracking-widest text-slate-400">{name || t('Chanteur anonyme')}</p>
                  <p className="text-7xl font-black tabular-nums mt-1" style={{ color: th.accent }}>{result.score}<span className="text-2xl text-slate-500"> / 100</span></p>
                  {rating && <p className="mt-2 text-sm font-bold text-amber-300">{rating.badge} · {t(rating.rating)}</p>}
                </div>
                <div className="space-y-3">
                  <Bar label={t('Présence')} value={result.presence} hint={t('Ta voix était là pendant les paroles.')} />
                  <Bar label={t('Timing')} value={result.timing} hint={result.synced ? t('Tu démarres les lignes au bon moment.') : t('Non évalué : paroles sans repères de temps.')} />
                  <Bar label={t('Stabilité')} value={result.stability} hint={t('Tes notes tenues restent stables.')} />
                </div>
                <p className="text-xs text-slate-400 text-center">
                  {tn(result.linesSung, '{n} ligne chantée sur {total}', '{n} lignes chantées sur {total}', { total: result.linesTotal })} · {Math.round(result.voicedSeconds)} s {t('de voix')}
                </p>
                {rating && <p className="text-sm text-slate-300 bg-white/5 rounded-xl p-3">« {t(rating.advice)} »</p>}
              </>
            )}
            <div className="flex flex-wrap gap-2 justify-end">
              <button onClick={() => setShowBoard(true)} className="px-3.5 py-2 rounded-xl bg-white/10 text-xs font-semibold flex items-center gap-1.5"><Award className="w-3.5 h-3.5" /> {t('Palmarès')}</button>
              <button onClick={() => { setName(''); openContest(); }} className="px-3.5 py-2 rounded-xl bg-white/10 text-xs font-semibold">{t('Chanteur suivant')}</button>
              <button onClick={openContest} className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 text-xs font-extrabold flex items-center gap-1.5"><RotateCcw className="w-3.5 h-3.5" /> {t('Rechanter')}</button>
            </div>
          </Dialog>
        )}

        {/* ----- Palmarès ----- */}
        {showBoard && (
          <Dialog title={t('Palmarès')} onClose={() => setShowBoard(false)} wide>
            {board.length === 0 ? (
              <p className="text-sm text-slate-400 text-center py-6">{t("Aucun score pour l'instant. Lance un concours pour inscrire le premier.")}</p>
            ) : (
              <ol className="space-y-2">
                {board.slice(0, 20).map((e, i) => (
                  <li key={e.id} className="flex items-center gap-3 p-3 rounded-2xl bg-white/5 border border-white/10">
                    <span className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-black ${i === 0 ? 'bg-amber-400 text-slate-950' : i === 1 ? 'bg-slate-300 text-slate-950' : i === 2 ? 'bg-amber-700' : 'bg-white/10 text-slate-300'}`}>{i + 1}</span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold truncate">{e.participantName}</p>
                      <p className="text-[11px] text-slate-400 truncate">{e.songTitle}</p>
                    </div>
                    <span className="text-lg font-black tabular-nums text-amber-300">{e.score}</span>
                  </li>
                ))}
              </ol>
            )}
            {board.length > 0 && (
              <button onClick={() => { clearContestLeaderboard(); setBoard([]); }} className="text-xs font-semibold text-slate-400 hover:text-rose-400 flex items-center gap-1.5">
                <Trash2 className="w-3.5 h-3.5" /> {t('Effacer le palmarès')}
              </button>
            )}
          </Dialog>
        )}
      </main>

      {/* Barre de lecture : compacte */}
      <footer className="shrink-0 border-t border-white/10 bg-black/30">
        <div className="h-1 bg-white/10" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)} aria-label={t('Position de lecture')}>
          <div className="h-full" style={{ width: `${progress}%`, background: th.accent }} />
        </div>
        <div className="h-16 flex items-center justify-between px-4">
          <span className="w-24 text-xs tabular-nums text-slate-400">{fmt(now)}{durationRef.current > 0 && durationRef.current < 86400 ? ` / ${fmt(durationRef.current)}` : ''}</span>
          <div className="flex items-center gap-3">
            <button onClick={prevTrack} className="p-2 text-slate-300 hover:text-white" aria-label={t('Titre précédent')}><SkipBack className="w-5 h-5" /></button>
            <button onClick={togglePlay} className="w-11 h-11 rounded-full bg-white text-slate-900 flex items-center justify-center hover:scale-105 transition-transform" aria-label={isPlaying ? t('Pause') : t('Lecture')}>
              {isPlaying ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 fill-current ml-0.5" />}
            </button>
            <button onClick={nextTrack} className="p-2 text-slate-300 hover:text-white" aria-label={t('Titre suivant')}><SkipForward className="w-5 h-5" /></button>
          </div>
          <div className="w-24 flex justify-end">
            {phase === 'singing' && (
              <button onClick={finish} className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-bold flex items-center gap-1.5">
                <Trophy className="w-3.5 h-3.5" /> {t('Terminer')}
              </button>
            )}
          </div>
        </div>
      </footer>
      </div>
    </div>
  );
};
