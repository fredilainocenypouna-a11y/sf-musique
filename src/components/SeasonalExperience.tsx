import React, { useEffect, useState } from 'react';
import { getSeasonalEvent, loadSeasonalPrefs, SeasonalEvent, SeasonalPrefs } from '../services/seasonal';

const readEvent = () => getSeasonalEvent(new Date(), loadSeasonalPrefs());

/** Abonnement léger à l'événement saisonnier courant (partagé par plusieurs écrans). */
export function useSeasonalEvent(): SeasonalEvent | null {
  const [event, setEvent] = useState<SeasonalEvent | null>(readEvent);
  useEffect(() => {
    const refresh = () => setEvent(readEvent());
    window.addEventListener('sf_seasonal_prefs_changed', refresh);
    const timer = window.setInterval(refresh, 60_000);
    return () => {
      window.removeEventListener('sf_seasonal_prefs_changed', refresh);
      window.clearInterval(timer);
    };
  }, []);
  return event;
}

/**
 * Applique l'habillage saisonnier à la racine du document.
 *
 * Volontairement minimal : une ligne colorée en haut, un grain presque
 * invisible et une petite vignette. La couleur d'accent choisie par
 * l'utilisateur reste intacte — c'est ce qui distingue un habillage
 * professionnel d'un thème qui repeint toute l'application.
 */
export const SeasonalExperience: React.FC = () => {
  const [prefs, setPrefs] = useState<SeasonalPrefs>(loadSeasonalPrefs);
  const [event, setEvent] = useState<SeasonalEvent | null>(readEvent);
  const [showSplash, setShowSplash] = useState(false);

  useEffect(() => {
    if (!event || !prefs.logo) return;
    setShowSplash(true);
    const timer = window.setTimeout(() => setShowSplash(false), 1100);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event?.id]);

  useEffect(() => {
    const refresh = () => {
      const p = loadSeasonalPrefs();
      setPrefs(p);
      setEvent(getSeasonalEvent(new Date(), p));
    };
    window.addEventListener('sf_seasonal_prefs_changed', refresh);
    const timer = window.setInterval(refresh, 60_000);
    refresh();
    return () => {
      window.removeEventListener('sf_seasonal_prefs_changed', refresh);
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (event) {
      root.dataset.sfSeason = event.theme;
      root.style.setProperty('--season-a', event.tintA);
      root.style.setProperty('--season-b', event.tintB);
    } else {
      delete root.dataset.sfSeason;
      root.style.removeProperty('--season-a');
      root.style.removeProperty('--season-b');
    }
    root.classList.toggle('sf-season-motion', !!event && prefs.animations && !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    return () => {
      root.classList.remove('sf-season-motion');
    };
  }, [event, prefs.animations]);

  return (
    <>
      {showSplash && prefs.logo && event && (
        <div className={`sf-seasonal-splash sf-splash-${event.theme}`} aria-hidden="true">
          <div className="sf-seasonal-splash-logo">
            <img src="/assets/logo.png" alt="" />
          </div>
          <strong>SF Musique</strong>
          <small>{event.name}</small>
        </div>
      )}
      {event && prefs.animations && (
        <div className="sf-seasonal-overlay" data-theme={event.theme} aria-hidden="true">
          <div className="sf-seasonal-topline" />
          <div className="sf-seasonal-grain" />
          <div className="sf-seasonal-emblem" title={event.name}>
            {event.icon}
          </div>
        </div>
      )}
    </>
  );
};

/** Logo de la marque, avec une petite vignette saisonnière quand un événement est actif. */
export const SeasonalLogo: React.FC<{ compact?: boolean }> = ({ compact }) => {
  const [prefs, setPrefs] = useState<SeasonalPrefs>(loadSeasonalPrefs);
  const event = useSeasonalEvent();

  useEffect(() => {
    const refresh = () => setPrefs(loadSeasonalPrefs());
    window.addEventListener('sf_seasonal_prefs_changed', refresh);
    return () => window.removeEventListener('sf_seasonal_prefs_changed', refresh);
  }, []);

  return (
    <span className="sf-seasonal-logo-wrap">
      <img
        src="/assets/logo.png"
        alt=""
        className={compact ? 'w-9 h-9 rounded-xl object-contain shadow-sm' : 'w-10 h-10 object-contain'}
      />
      {prefs.logo && event && (
        <span className="sf-seasonal-logo-badge" title={event.name}>
          {event.icon}
        </span>
      )}
    </span>
  );
};
