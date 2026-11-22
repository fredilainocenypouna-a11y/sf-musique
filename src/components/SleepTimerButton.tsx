import { t as tr } from '../i18n';
import React, { useEffect, useRef, useState } from 'react';
import { Moon } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';

const OPTIONS = [15, 30, 45, 60, 90];

/** Minuteur de sommeil : arrête la lecture après un délai (avec une baisse douce du volume). */
export const SleepTimerButton: React.FC<{ className?: string }> = ({ className }) => {
  const { sleepEndsAt, sleepAfterTrack, setSleepTimer, currentTrack } = usePlayer();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const [now, setNow] = useState(Date.now());
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const active = !!sleepEndsAt || sleepAfterTrack;
  const isLive = currentTrack?.source === 'radio' || (currentTrack?.duration || 0) >= 86400;

  useEffect(() => {
    if (!sleepEndsAt) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [sleepEndsAt]);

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
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', key);
    };
  }, [open]);

  const toggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (open) return setOpen(false);
    const r = btnRef.current?.getBoundingClientRect();
    if (r) {
      const W = 208;
      const H = 300;
      setPos({
        left: Math.max(8, Math.min(window.innerWidth - W - 8, r.right - W)),
        top: r.bottom + H + 8 > window.innerHeight ? Math.max(8, r.top - H - 8) : r.bottom + 8,
      });
    }
    setNow(Date.now());
    setOpen(true);
  };

  const pick = (opt: number | 'track' | null) => {
    setSleepTimer(opt);
    setOpen(false);
  };

  const left = sleepEndsAt ? Math.max(0, sleepEndsAt - now) : 0;
  const mins = Math.floor(left / 60000);
  const secs = Math.floor((left % 60000) / 1000);
  const label = sleepEndsAt ? `${mins}:${String(secs).padStart(2, '0')}` : sleepAfterTrack ? tr("Fin du titre") : '';

  return (
    <>
      <button
        ref={btnRef}
        onClick={toggle}
        className={
          className ||
          `p-2 rounded-lg transition-colors cursor-pointer flex items-center gap-1 ${
            active ? 'text-sf-accent-2' : 'text-slate-400 hover:text-slate-700 dark:hover:text-sf-text'
          }`
        }
        title={active ? tr("Minuteur de sommeil : {label}", { label }) : tr("Minuteur de sommeil")}
        aria-label={tr("Minuteur de sommeil")}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <Moon className={`w-4 h-4 ${active ? 'fill-sf-accent-2/30' : ''}`} />
        {sleepEndsAt ? <span className="text-[10px] font-mono">{label}</span> : null}
      </button>

      {open && (
        <div
          ref={menuRef}
          role="menu"
          style={{ top: pos.top, left: pos.left, width: 208 }}
          className="fixed z-[70] rounded-xl border border-slate-200 dark:border-sf-border bg-white dark:bg-sf-surface shadow-2xl p-2 text-left"
        >
          <p className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{tr("Arrêter la lecture dans")}</p>
          {OPTIONS.map((m) => (
            <button
              key={m}
              onClick={() => pick(m)}
              className="w-full text-left px-2 py-2 rounded-lg text-sm text-slate-800 dark:text-sf-text hover:bg-slate-100 dark:hover:bg-sf-border cursor-pointer"
            >
              {m} minutes
            </button>
          ))}
          {!isLive && (
            <button
              onClick={() => pick('track')}
              className="w-full text-left px-2 py-2 rounded-lg text-sm text-slate-800 dark:text-sf-text hover:bg-slate-100 dark:hover:bg-sf-border cursor-pointer"
            >
              {tr("À la fin du titre")}
            </button>
          )}
          {active && (
            <button
              onClick={() => pick(null)}
              className="w-full text-left mt-1 px-2 py-2 rounded-lg text-sm text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10 border-t border-slate-200 dark:border-sf-border cursor-pointer"
            >
              {tr("Annuler le minuteur")}
            </button>
          )}
        </div>
      )}
    </>
  );
};
