import { t as tr } from '../i18n';
import React, { useEffect, useState } from 'react';
import { formatTime } from '../utils/lyrics';

/**
 * Suit l'heure de lecture SANS re-rendre le reste de l'application :
 * seuls les petits composants ci-dessous se mettent à jour (4 fois par seconde).
 */
export function usePlaybackTime(trackId: string | undefined, fallbackDuration: number | undefined) {
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(fallbackDuration || 0);

  useEffect(() => {
    setTime(0);
    setDuration(fallbackDuration || 0);
  }, [trackId]);

  useEffect(() => {
    const onTime = (e: Event) => {
      if (document.hidden) return; // fenêtre réduite : inutile de redessiner
      const d = (e as CustomEvent).detail || {};
      setTime(d.currentTime || 0);
      if (d.duration) setDuration(d.duration);
    };
    window.addEventListener('sf_playback_time', onTime);
    return () => window.removeEventListener('sf_playback_time', onTime);
  }, []);

  return { time, duration: duration || fallbackDuration || 1 };
}

interface BarProps {
  trackId?: string;
  trackDuration?: number;
  onSeek: (seconds: number) => void;
}

/** Barre de progression cliquable en haut du lecteur. */
export const PlaybackProgress: React.FC<BarProps> = React.memo(({ trackId, trackDuration, onSeek }) => {
  const { time, duration } = usePlaybackTime(trackId, trackDuration);
  const [scrubbing, setScrubbing] = useState(false);
  const [scrubValue, setScrubValue] = useState(0);

  const shown = scrubbing ? scrubValue : time;
  const percent = Math.min(100, Math.max(0, (shown / duration) * 100));

  const commit = () => {
    setScrubbing(false);
    onSeek(scrubValue);
  };

  return (
    <div className="absolute -top-1.5 left-0 right-0 h-3 group cursor-pointer flex items-center">
      <div className="relative w-full h-1 group-hover:h-2 bg-slate-200 dark:bg-sf-sunken transition-all rounded-full overflow-hidden">
        <div
          className="absolute top-0 bottom-0 left-0 bg-gradient-to-r from-sf-accent-deep via-sf-accent to-sf-accent-2 rounded-full shadow-[0_0_8px_rgba(0,163,255,0.5)]"
          style={{ width: `${percent}%` }}
        />
      </div>
      <input
        type="range"
        min={0}
        max={duration}
        step={0.5}
        value={shown}
        onChange={(e) => setScrubValue(parseFloat(e.target.value))}
        onMouseDown={() => {
          setScrubValue(time);
          setScrubbing(true);
        }}
        onTouchStart={() => {
          setScrubValue(time);
          setScrubbing(true);
        }}
        onMouseUp={commit}
        onTouchEnd={commit}
        className="absolute inset-0 w-full opacity-0 cursor-pointer"
        aria-label={tr("Position de lecture")}
      />
    </div>
  );
});

/** Affiche « 1:23 / 4:05 » sous les boutons de lecture. */
export const PlaybackClock: React.FC<{ trackId?: string; trackDuration?: number }> = React.memo(
  ({ trackId, trackDuration }) => {
    const { time, duration } = usePlaybackTime(trackId, trackDuration);
    return (
      <div className="flex items-center gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
        <span>{formatTime(time)}</span>
        <span aria-hidden="true">/</span>
        <span>{formatTime(duration)}</span>
      </div>
    );
  }
);
