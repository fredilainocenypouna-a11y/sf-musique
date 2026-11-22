import React from 'react';
import { Command, Menu, Moon, Search, Sun, Monitor } from 'lucide-react';
import type { ActiveView, ThemeMode } from '../types';
import { usePlayer } from '../context/PlayerContext';
import { t, useLang } from '../i18n';

const TITLES: Record<string, string> = {
  home: 'Accueil', search: 'Explorer', library: 'Ma Musique', playlists: 'Playlists', videos: 'Vidéos', tv: 'TV', radio: 'Radios',
  podcasts: 'Podcasts', lyrics: 'Paroles', stats: 'Statistiques', settings: 'Paramètres', remote: 'Télécommande',
};

/** Barre du haut : titre de la section, recherche rapide, thème. */
export const TopBar: React.FC<{ onOpenPalette: () => void }> = ({ onOpenPalette }) => {
  useLang();
  const { activeView, settings, updateSettings } = usePlayer();

  const cycleTheme = () => {
    const next: ThemeMode = settings.themeMode === 'auto' ? 'dark' : settings.themeMode === 'dark' ? 'light' : 'auto';
    updateSettings({ themeMode: next });
  };
  const themeName = settings.themeMode === 'auto' ? t('Automatique (système)') : settings.themeMode === 'dark' ? t('Sombre') : t('Clair');

  return (
    <header className="h-16 shrink-0 px-4 md:px-8 flex items-center gap-3 border-b border-slate-200/70 dark:border-sf-border/70 sf-glass z-30 select-none">
      <button
        onClick={() => window.dispatchEvent(new CustomEvent('sf_toggle_nav'))}
        className="md:hidden p-2 -ml-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-sf-raised"
        aria-label={t('Ouvrir le menu')}
      >
        <Menu className="w-5 h-5" />
      </button>

      <h1 className="text-[17px] font-extrabold tracking-tight text-slate-900 dark:text-white truncate">{t(TITLES[activeView as ActiveView] || 'SF Musique')}</h1>

      <div className="flex-1" />

      <button
        onClick={onOpenPalette}
        className="hidden sm:flex items-center gap-2.5 w-72 lg:w-96 h-10 px-3.5 rounded-xl bg-slate-100 dark:bg-sf-surface border border-transparent dark:border-sf-border text-sm text-slate-500 dark:text-slate-400 hover:border-sf-accent/50 transition-colors text-left"
        aria-label={t('Recherche rapide')}
      >
        <Search className="w-4 h-4 shrink-0" />
        <span className="flex-1 truncate">{t('Chercher un titre, un onglet ou une commande…')}</span>
        <kbd className="hidden lg:flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-white dark:bg-sf-bg border border-slate-200 dark:border-sf-border text-[10px] font-mono text-slate-500"><Command className="w-3 h-3" />K</kbd>
      </button>
      <button onClick={onOpenPalette} className="sm:hidden p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-sf-raised" aria-label={t('Recherche rapide')}>
        <Search className="w-5 h-5" />
      </button>

      <button
        onClick={cycleTheme}
        className="p-2.5 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-sf-raised transition-colors"
        title={t('Thème actuel : {mode}', { mode: themeName })}
        aria-label={t('Basculer le thème')}
      >
        {settings.themeMode === 'auto' ? <Monitor className="w-[18px] h-[18px]" /> : settings.themeMode === 'dark' ? <Moon className="w-[18px] h-[18px] text-sf-accent-2" /> : <Sun className="w-[18px] h-[18px] text-amber-500" />}
      </button>
    </header>
  );
};
