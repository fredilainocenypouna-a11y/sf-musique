import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, CornerDownLeft } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { ActiveView, Track } from '../types';
import { VIEW_ORDER } from '../services/shortcuts';
import { t } from '../i18n';

const VIEW_LABEL: Record<string, string> = {
  home: 'Accueil', search: 'Recherche', library: 'Bibliothèque', playlists: 'Playlists', radio: 'Radios', tv: 'TV', podcasts: 'Podcasts', stats: 'Statistiques', settings: 'Paramètres',
};

interface Item {
  id: string;
  label: string;
  hint: string;
  run: () => void;
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** Recherche rapide (Ctrl+K) : onglets, commandes, titres déjà connus, et recherche sur YouTube. */
export const QuickSearch: React.FC<{ onClose: () => void; onOpenEq: () => void; onOpenHelp: () => void; onOpenTour: () => void }> = ({ onClose, onOpenEq, onOpenHelp, onOpenTour }) => {
  const { setActiveView, togglePlay, nextTrack, prevTrack, toggleShuffle, cycleRepeat, playTrack, favorites, recentTracks, playlists } = usePlayer();
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => inputRef.current?.focus(), []);

  const items = useMemo<Item[]>(() => {
    const go = (fn: () => void) => () => {
      onClose();
      fn();
    };
    const nav: Item[] = VIEW_ORDER.map((v, i) => ({
      id: `v-${v}`,
      label: t(VIEW_LABEL[v] || v),
      hint: `${t('Aller à')} · Ctrl+${i + 1}`,
      run: go(() => setActiveView(v as ActiveView)),
    }));
    const cmds: Item[] = [
      { id: 'c-play', label: t('Lecture / pause'), hint: t('Commande'), run: go(togglePlay) },
      { id: 'c-next', label: t('Titre suivant'), hint: t('Commande'), run: go(nextTrack) },
      { id: 'c-prev', label: t('Titre précédent'), hint: t('Commande'), run: go(prevTrack) },
      { id: 'c-shuffle', label: t('Lecture aléatoire'), hint: t('Commande'), run: go(toggleShuffle) },
      { id: 'c-repeat', label: t('Répétition'), hint: t('Commande'), run: go(cycleRepeat) },
      { id: 'c-eq', label: t('Égaliseur'), hint: t('Commande'), run: go(onOpenEq) },
      { id: 'c-help', label: t('Raccourcis clavier'), hint: '?', run: go(onOpenHelp) },
      { id: 'c-tour', label: t('Guide de bienvenue'), hint: t('Commande'), run: go(onOpenTour) },
    ];
    const needle = norm(q.trim());
    const match = (s: string) => !needle || norm(s).includes(needle);

    const seen = new Set<string>();
    const tracks: Item[] = [];
    const add = (tr: Track, where: string) => {
      if (tracks.length >= 8 || seen.has(tr.id) || !match(`${tr.title} ${tr.artist}`)) return;
      seen.add(tr.id);
      tracks.push({ id: `t-${tr.id}`, label: tr.title, hint: `${tr.artist || ''} · ${where}`, run: go(() => playTrack(tr, [tr], 0)) });
    };
    if (needle) {
      favorites.forEach((tr) => add(tr, t('Favoris')));
      recentTracks.forEach((tr) => add(tr, t('Récent')));
      playlists.forEach((pl) => pl.tracks.forEach((tr) => add(tr, pl.name)));
    }
    const web: Item[] = needle
      ? [
          {
            id: 'web',
            label: t('Chercher « {q} » sur YouTube', { q: q.trim() }),
            hint: t('Recherche'),
            run: go(() => {
              try {
                sessionStorage.setItem('sf_pending_search', q.trim());
              } catch {
                // ignore
              }
              setActiveView('search');
              window.dispatchEvent(new CustomEvent('sf_pending_search'));
            }),
          },
        ]
      : [];
    return [...web, ...nav.filter((i) => match(i.label)), ...cmds.filter((i) => match(i.label)), ...tracks].slice(0, 14);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, favorites, recentTracks, playlists]);

  useEffect(() => setSel(0), [q]);
  useEffect(() => {
    listRef.current?.children[sel]?.scrollIntoView({ block: 'nearest' });
  }, [sel]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSel((s) => Math.min(items.length - 1, s + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSel((s) => Math.max(0, s - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      items[sel]?.run();
    } else if (e.key === 'Escape') {
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-black/60" role="dialog" aria-modal="true" aria-label={t('Recherche rapide')} onClick={onClose}>
      <div className="w-full max-w-xl rounded-2xl bg-slate-50 dark:bg-sf-surface border border-slate-200 dark:border-sf-border shadow-2xl overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-200 dark:border-sf-border">
          <Search className="w-4 h-4 text-slate-400" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKey}
            role="combobox"
            aria-expanded="true"
            aria-controls="sf-quick-list"
            aria-activedescendant={items[sel] ? `sf-q-${items[sel].id}` : undefined}
            placeholder={t('Chercher un titre, un onglet ou une commande…')}
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-sf-text placeholder:text-slate-400 focus:outline-none select-text"
          />
          <kbd className="text-[10px] px-1.5 py-0.5 rounded bg-white dark:bg-sf-bg border border-slate-300 dark:border-sf-border text-slate-500">{t('Échap')}</kbd>
        </div>
        <ul id="sf-quick-list" ref={listRef} role="listbox" className="max-h-[50vh] overflow-y-auto py-1">
          {items.length === 0 && <li className="px-4 py-6 text-sm text-center text-slate-500">{t('Aucun résultat')}</li>}
          {items.map((it, i) => (
            <li
              key={it.id}
              id={`sf-q-${it.id}`}
              role="option"
              aria-selected={i === sel}
              onMouseEnter={() => setSel(i)}
              onClick={it.run}
              className={`flex items-center justify-between gap-3 px-4 py-2.5 cursor-pointer text-sm ${i === sel ? 'bg-sf-accent/15 text-slate-900 dark:text-white' : 'text-slate-700 dark:text-sf-text'}`}
            >
              <span className="truncate">{it.label}</span>
              <span className="flex items-center gap-2 shrink-0 text-xs text-slate-400">
                <span className="truncate max-w-[14rem]">{it.hint}</span>
                {i === sel && <CornerDownLeft className="w-3.5 h-3.5" />}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};
