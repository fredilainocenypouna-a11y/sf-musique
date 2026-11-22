import { t as tr } from '../i18n';
import React, { useEffect, useState } from 'react';
import { usePlayer } from '../context/PlayerContext';
import { RATES, getRate, setRate } from '../services/podcasts';

/** Vitesse de lecture des podcasts : un clic passe à la vitesse suivante (0,75× à 2×). */
export const PlaybackRateButton: React.FC<{ className?: string }> = ({ className }) => {
  const { currentTrack } = usePlayer();
  const [rate, setLocal] = useState(getRate());

  useEffect(() => {
    const h = (e: Event) => setLocal(Number((e as CustomEvent).detail) || 1);
    window.addEventListener('sf_podcast_rate', h);
    return () => window.removeEventListener('sf_podcast_rate', h);
  }, []);

  if (currentTrack?.source !== 'podcast') return null;
  const next = () => setRate(RATES[(RATES.indexOf(rate) + 1) % RATES.length]);
  const label = `${String(rate).replace('.', ',')}×`;

  return (
    <button
      onClick={next}
      className={className || 'px-2 py-1.5 rounded-lg text-xs font-bold text-slate-400 hover:text-sf-accent-2 transition-colors cursor-pointer tabular-nums'}
      title={tr("Vitesse de lecture : {label} (cliquer pour changer)", { label })}
      aria-label={tr("Vitesse de lecture {label}, cliquer pour changer", { label })}
    >
      {label}
    </button>
  );
};
