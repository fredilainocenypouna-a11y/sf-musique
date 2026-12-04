import React, { useEffect } from 'react';
import { applyAccent, loadAccentPref } from '../services/theme';

/**
 * Applique la palette d'accent choisie sur `<html>`.
 * Aucun rendu : les classes Tailwind (`sf-accent`, `sf-accent-2`…) suivent
 * les variables CSS, donc toute l'application change de teinte d'un coup.
 */
export const ThemeSync: React.FC = () => {
  useEffect(() => {
    const apply = () => applyAccent(loadAccentPref());
    apply();
    window.addEventListener('sf_accent_changed', apply);
    window.addEventListener('storage', apply);
    return () => {
      window.removeEventListener('sf_accent_changed', apply);
      window.removeEventListener('storage', apply);
    };
  }, []);
  return null;
};
