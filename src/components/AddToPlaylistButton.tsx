import { t as tr } from '../i18n';
import React, { useEffect, useRef, useState } from 'react';
import { ListPlus, Check, Plus } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { Track } from '../types';

interface Props {
  track: Track;
  className?: string;
}

/**
 * Bouton « Ajouter à une playlist » : ouvre un petit menu avec les playlists existantes
 * (clic = ajouter / retirer le titre) et permet d'en créer une nouvelle.
 */
export const AddToPlaylistButton: React.FC<Props> = ({ track, className }) => {
  const { playlists, createPlaylist, addTrackToPlaylist, removeTrackFromPlaylist } = usePlayer();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const [newName, setNewName] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const MENU_W = 256;
  const MENU_H = 300;

  const toggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (open) return setOpen(false);
    const r = btnRef.current?.getBoundingClientRect();
    if (r) {
      const left = Math.max(8, Math.min(window.innerWidth - MENU_W - 8, r.right - MENU_W));
      // Ouvre vers le haut si le bas de l'écran est trop proche (ex. barre du lecteur)
      const top = r.bottom + MENU_H + 8 > window.innerHeight ? Math.max(8, r.top - MENU_H - 8) : r.bottom + 8;
      setPos({ top, left });
    }
    setMessage(null);
    setNewName('');
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      const t = e.target as Node;
      if (menuRef.current?.contains(t) || btnRef.current?.contains(t)) return;
      setOpen(false);
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', key);
    window.addEventListener('resize', () => setOpen(false));
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', key);
    };
  }, [open]);

  const handlePick = async (plId: string, plName: string, already: boolean) => {
    if (already) {
      await removeTrackFromPlaylist(plId, track.id);
      setMessage(tr("Retiré de « {name} »", { name: plName }));
    } else {
      await addTrackToPlaylist(plId, track);
      setMessage(tr("Ajouté à « {name} »", { name: plName }));
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newName.trim();
    if (!name) return;
    const pl = await createPlaylist(name);
    await addTrackToPlaylist(pl.id, track);
    setNewName('');
    setMessage(tr("Ajouté à « {name} »", { name: pl.name }));
  };

  return (
    <>
      <button
        ref={btnRef}
        onClick={toggle}
        className={
          className ||
          'p-2 text-slate-400 hover:text-sf-accent dark:hover:text-sf-accent-2 rounded-lg transition-colors cursor-pointer'
        }
        title={tr("Ajouter à une playlist")}
        aria-label={tr("Ajouter à une playlist")}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <ListPlus className="w-4 h-4" />
      </button>

      {open && (
        <div
          ref={menuRef}
          role="menu"
          style={{ top: pos.top, left: pos.left, width: MENU_W }}
          className="fixed z-[70] rounded-xl border border-slate-200 dark:border-sf-border bg-white dark:bg-sf-surface shadow-2xl p-2 text-left"
          onClick={(e) => e.stopPropagation()}
        >
          <p className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
            {tr("Ajouter à une playlist")}
          </p>

          <div className="max-h-44 overflow-y-auto">
            {playlists.length === 0 ? (
              <p className="px-2 py-2 text-xs text-slate-400">{tr("Aucune playlist. Crée la première ci-dessous.")}</p>
            ) : (
              playlists.map((pl) => {
                const already = pl.tracks.some((t) => t.id === track.id);
                return (
                  <button
                    key={pl.id}
                    onClick={() => handlePick(pl.id, pl.name, already)}
                    className="w-full flex items-center justify-between gap-2 px-2 py-2 rounded-lg text-sm text-slate-800 dark:text-sf-text hover:bg-slate-100 dark:hover:bg-sf-border cursor-pointer"
                  >
                    <span className="truncate">{pl.name}</span>
                    {already && <Check className="w-4 h-4 text-sf-accent-2 shrink-0" />}
                  </button>
                );
              })
            )}
          </div>

          <form onSubmit={handleCreate} className="mt-2 flex items-center gap-1 border-t border-slate-200 dark:border-sf-border pt-2">
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={tr("Nouvelle playlist…")}
              maxLength={60}
              className="flex-1 min-w-0 px-2 py-1.5 rounded-lg text-sm bg-slate-100 dark:bg-sf-bg text-slate-900 dark:text-sf-text outline-none focus:ring-1 focus:ring-sf-accent"
            />
            <button
              type="submit"
              disabled={!newName.trim()}
              className="p-1.5 rounded-lg bg-sf-accent text-white disabled:opacity-40 cursor-pointer"
              aria-label={tr("Créer la playlist et y ajouter ce titre")}
              title={tr("Créer et ajouter")}
            >
              <Plus className="w-4 h-4" />
            </button>
          </form>

          {message && <p className="px-2 pt-2 text-xs text-sf-accent-2">{message}</p>}
        </div>
      )}
    </>
  );
};
