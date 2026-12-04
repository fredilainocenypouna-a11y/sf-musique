import React, { useEffect, useState } from 'react';
import { Compass, Film, House, Library, ListMusic, Mic2, Monitor, PanelLeftClose, PanelLeftOpen, Podcast, Radio, Settings, Smartphone, Subtitles, Tv, Activity, X, DownloadCloud } from 'lucide-react';
import type { ActiveView } from '../types';
import { usePlayer } from '../context/PlayerContext';
import { usePodcastBadge } from '../hooks/usePodcastBadge';
import { SeasonalLogo } from './SeasonalExperience';
import { t, useLang } from '../i18n';

const GROUPS: { title: string; items: { id: ActiveView; label: string; icon: React.ElementType }[] }[] = [
  {
    title: 'Musique',
    items: [
      { id: 'home', label: 'Accueil', icon: House },
      { id: 'search', label: 'Explorer', icon: Compass },
      { id: 'library', label: 'Ma Musique', icon: Library },
      { id: 'playlists', label: 'Playlists', icon: ListMusic },
    ],
  },
  {
    title: 'Image',
    items: [
      { id: 'videos', label: 'Vidéos', icon: Film },
      { id: 'tv', label: 'TV', icon: Tv },
    ],
  },
  {
    title: 'Voix et radio',
    items: [
      { id: 'radio', label: 'Radios', icon: Radio },
      { id: 'podcasts', label: 'Podcasts', icon: Podcast },
    ],
  },
  {
    title: 'Découvrir',
    items: [
      { id: 'lyrics', label: 'Paroles', icon: Subtitles },
      { id: 'stats', label: 'Statistiques', icon: Activity },
      { id: 'downloads', label: 'Téléchargements', icon: DownloadCloud },
    ],
  },
];

const KEY = 'sf_sidebar_collapsed_v1';

/** Barre latérale de navigation (menu repliable). Sur petit écran, elle devient un tiroir. */
export const Sidebar: React.FC = () => {
  useLang();
  const { activeView, setActiveView } = usePlayer();
  const podcastNew = usePodcastBadge();
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(KEY) === '1';
    } catch {
      return false;
    }
  });
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.matchMedia('(min-width: 768px)').matches);
  const [drawer, setDrawer] = useState(false);

  // La largeur de la barre est partagée avec le reste de l'application (contenu, lecteur, fenêtres)
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const onChange = () => setWide(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  useEffect(() => {
    document.documentElement.style.setProperty('--sf-sidebar-w', wide ? (collapsed ? '76px' : '264px') : '0px');
    try {
      localStorage.setItem(KEY, collapsed ? '1' : '0');
    } catch {
      // ignore
    }
  }, [collapsed, wide]);
  useEffect(() => {
    const toggle = () => setDrawer((v) => !v);
    window.addEventListener('sf_toggle_nav', toggle);
    return () => window.removeEventListener('sf_toggle_nav', toggle);
  }, []);
  useEffect(() => setDrawer(false), [activeView]);
  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawer(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawer]);

  const go = (id: ActiveView) => setActiveView(id);
  const compact = wide && collapsed;

  const Item: React.FC<{ id: ActiveView; label: string; icon: React.ElementType; badge?: number }> = ({ id, label, icon: Icon, badge }) => {
    const active = activeView === id;
    return (
      <button
        onClick={() => go(id)}
        aria-current={active ? 'page' : undefined}
        title={compact ? t(label) : undefined}
        className={`group relative w-full flex items-center gap-3 rounded-xl text-sm font-semibold transition-all ${compact ? 'justify-center h-9' : 'px-3 h-9'} ${
          active
            ? 'text-white sf-grad shadow-[0_8px_22px_-8px_rgba(47,107,255,0.7)]'
            : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-sf-raised hover:text-slate-900 dark:hover:text-white'
        }`}
      >
        {active && !compact && <span className="absolute left-0 top-1/2 -translate-y-1/2 h-5 w-[3px] rounded-r-full bg-white/85" aria-hidden="true" />}
        <Icon className="w-[18px] h-[18px] shrink-0" />
        {!compact && <span className="truncate">{t(label)}</span>}
        {badge ? (
          <span className={`${compact ? 'absolute top-1 right-2' : 'ml-auto'} min-w-5 h-5 px-1.5 rounded-full bg-rose-500 text-white text-[11px] font-bold flex items-center justify-center`} aria-label={t('{n} nouveaux', { n: badge })}>
            {badge > 99 ? '99+' : badge}
          </span>
        ) : null}
      </button>
    );
  };

  const nav = (
    <>
      <button onClick={() => go('home')} className={`flex items-center gap-3 mb-4 ${compact ? 'justify-center' : 'px-2'}`} aria-label={t('Accueil SF Musique')}>
        <SeasonalLogo compact />
        {!compact && (
          <span className="text-left leading-tight">
            <span className="block text-[15px] font-extrabold tracking-tight text-slate-900 dark:text-white">SF Musique</span>
            <span className="block text-[11px] font-semibold sf-grad-text">3.0</span>
          </span>
        )}
      </button>

      <div className="flex-1 min-h-0 overflow-y-auto -mx-1 px-1 space-y-3">
        {GROUPS.map((g) => (
          <div key={g.title}>
            {!compact && <p className="px-3 mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">{t(g.title)}</p>}
            {compact && <div className="mx-3 mb-2 h-px bg-slate-200 dark:bg-sf-border" aria-hidden="true" />}
            <div className="space-y-0.5">
              {g.items.map((it) => (
                <Item key={it.id} {...it} badge={it.id === 'podcasts' ? podcastNew : undefined} />
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="pt-3 mt-3 border-t border-slate-200 dark:border-sf-border space-y-0.5">
        <div className={`grid gap-1 ${compact ? 'grid-cols-1' : (typeof window !== 'undefined' && (window as any).sf?.remote ? 'grid-cols-3' : 'grid-cols-2')}`}>
          {[
            { ev: 'sf_open_karaoke', icon: Mic2, label: 'Karaoké' },
            // La télécommande n'est proposée que si l'application sait vraiment communiquer avec un téléphone (pont Windows « remote »)
            ...(typeof window !== 'undefined' && (window as any).sf?.remote ? [{ ev: 'sf_open_remote_modal', icon: Smartphone, label: 'Télécommande' }] : []),
            { ev: 'sf_open_salon', icon: Monitor, label: 'Salon' },
          ].map(({ ev, icon: Icon, label }) => (
            <button
              key={ev}
              onClick={() => window.dispatchEvent(new CustomEvent(ev))}
              title={t(label)}
              aria-label={t(label)}
              className="h-9 rounded-xl flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-sf-raised hover:text-sf-accent dark:hover:text-sf-accent-2 transition-colors"
            >
              <Icon className="w-[18px] h-[18px]" />
            </button>
          ))}
        </div>
        <Item id="settings" label="Paramètres" icon={Settings} />
        {wide && (
          <button
            onClick={() => setCollapsed((v) => !v)}
            className={`w-full h-8 rounded-xl flex items-center gap-3 text-xs font-semibold text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-sf-raised ${compact ? 'justify-center' : 'px-3'}`}
            aria-label={collapsed ? t('Déplier le menu') : t('Replier le menu')}
            aria-expanded={!collapsed}
          >
            {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
            {!compact && <span>{t('Replier le menu')}</span>}
          </button>
        )}
      </div>
    </>
  );

  return (
    <>
      {/* Grand écran : barre fixe à gauche */}
      <aside
        className="hidden md:flex fixed inset-y-0 left-0 z-40 flex-col px-3 py-3 border-r border-slate-200/80 dark:border-sf-border bg-white/80 dark:bg-sf-sunken/90 backdrop-blur-xl select-none transition-[width] duration-300"
        style={{ width: 'var(--sf-sidebar-w)' }}
        aria-label={t('Navigation principale')}
      >
        {nav}
      </aside>

      {/* Petit écran : tiroir */}
      {drawer && !wide && (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label={t('Navigation principale')}>
          <div className="absolute inset-0 bg-black/60" onClick={() => setDrawer(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[85%] flex flex-col p-4 bg-white dark:bg-sf-sunken border-r border-slate-200 dark:border-sf-border shadow-2xl sf-fade">
            <button onClick={() => setDrawer(false)} className="absolute top-3 right-3 p-2 text-slate-400 hover:text-slate-900 dark:hover:text-white" aria-label={t('Fermer')}>
              <X className="w-4 h-4" />
            </button>
            {nav}
          </aside>
        </div>
      )}
    </>
  );
};
