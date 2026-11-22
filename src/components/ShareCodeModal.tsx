import { t, t as tr, tn } from '../i18n';
import React, { useEffect, useState } from 'react';
import { X, Copy, Check, Loader2, ClipboardPaste } from 'lucide-react';
import { Playlist } from '../types';
import { encodePlaylist, decodePlaylist, canShareByCode, EncodeResult } from '../services/shareCode';
import { usePlayer } from '../context/PlayerContext';

const box = 'w-full h-32 p-3 bg-white dark:bg-sf-bg border border-slate-200 dark:border-sf-border rounded-xl text-xs font-mono text-slate-700 dark:text-sf-text focus:outline-none focus:border-sf-accent resize-none select-text';

export const Shell: React.FC<{ title: string; onClose: () => void; children: React.ReactNode }> = ({ title, onClose, children }) => {
  const boxRef = React.useRef<HTMLDivElement>(null);
  const closeRef = React.useRef(onClose);
  closeRef.current = onClose;
  // Accessibilité : Échap ferme, le focus entre dans la fenêtre et revient où il était, Tab reste dans la fenêtre
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const box = boxRef.current;
    const focusables = () => Array.from(box?.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])') || []).filter((el) => !el.hasAttribute('disabled'));
    (focusables().find((el) => el.tagName !== 'BUTTON') || focusables()[0] || box)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeRef.current();
      } else if (e.key === 'Tab') {
        const f = focusables();
        if (f.length === 0) return;
        const first = f[0];
        const last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      before?.focus?.();
    };
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div ref={boxRef} tabIndex={-1} className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-slate-50 dark:bg-sf-surface border border-slate-200 dark:border-sf-border p-5 space-y-4 shadow-2xl focus:outline-none" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900 dark:text-sf-text">{title}</h2>
          <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer" aria-label={t('Fermer')}>
            <X className="w-4 h-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
};

/** Affiche le code de partage d'une playlist, avec un bouton « Copier ». */
export const ShareCodeModal: React.FC<{ playlist: Playlist; onClose: () => void }> = ({ playlist, onClose }) => {
  const [res, setRes] = useState<EncodeResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!canShareByCode()) {
      setError(tr("Cette version de l'application ne permet pas de créer un code."));
      return;
    }
    encodePlaylist(playlist)
      .then((r) => (r.count === 0 ? setError(tr("Cette playlist ne contient aucun titre partageable (les fichiers locaux restent sur ton appareil).")) : setRes(r)))
      .catch(() => setError(tr("Impossible de créer le code.")));
  }, [playlist]);

  const copy = async () => {
    if (!res) return;
    try {
      await navigator.clipboard.writeText(res.code);
    } catch {
      const ta = document.getElementById('sf-share-code') as HTMLTextAreaElement | null;
      ta?.select();
      document.execCommand('copy');
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <Shell title={tr("Partager « {name} »", { name: playlist.name })} onClose={onClose}>
      {error ? (
        <p className="text-sm text-slate-500">{error}</p>
      ) : !res ? (
        <div className="py-6 flex items-center justify-center gap-2 text-sm text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin" /> Création du code…
        </div>
      ) : (
        <>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {tr("Copie ce code et envoie-le à un ami (WhatsApp, SMS, e-mail). Il le colle dans « Importer un code » et retrouve la playlist. Aucun serveur n'est utilisé.")}
          </p>
          <textarea id="sf-share-code" readOnly value={res.code} onFocus={(e) => e.currentTarget.select()} className={box} aria-label={tr("Code de partage")} />
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-slate-400">
              {res.count} titre{res.count > 1 ? 's' : ''}
              {res.skipped > 0 && ' · ' + tn(res.skipped, "{n} non partageable (fichier local ou épisode téléchargé)", "{n} non partageables (fichier local ou épisode téléchargé)")}
            </span>
            <button onClick={copy} className="px-4 py-2 bg-sf-accent text-white text-xs font-semibold rounded-xl flex items-center gap-1.5 cursor-pointer shrink-0">
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? tr("Copié !") : tr("Copier le code")}
            </button>
          </div>
        </>
      )}
    </Shell>
  );
};

/** Colle un code reçu pour ajouter la playlist. */
export const ImportCodeModal: React.FC<{ onClose: () => void; onDone: (msg: string) => void }> = ({ onClose, onDone }) => {
  const { importPlaylists } = usePlayer();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const paste = async () => {
    try {
      setText(await navigator.clipboard.readText());
      setError(null);
    } catch {
      setError(tr("Colle le code avec Ctrl+V dans le cadre."));
    }
  };

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const d = await decodePlaylist(text);
      const r = await importPlaylists([{ name: d.name, description: d.description, tracks: d.tracks }]);
      onDone(tr("Playlist « {name} » ajoutée ({count}).", { name: d.name, count: tn(r.tracks, "{n} titre", "{n} titres") }) + (d.invalid ? ' ' + tr("{n} élément(s) ignoré(s).", { n: d.invalid }) : ''));
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("Code non valide."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Shell title={tr("Importer un code")} onClose={onClose}>
      <p className="text-xs text-slate-500 dark:text-slate-400">{tr("Colle le code reçu d'un ami (il commence par « SFM1. »).")}</p>
      <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={tr("SFM1.…")} className={box} aria-label={tr("Code à importer")} autoFocus />
      {error && <p className="text-xs text-rose-500">{error}</p>}
      <div className="flex items-center justify-between gap-3">
        <button onClick={paste} className="px-3 py-2 text-xs font-semibold text-slate-500 hover:text-sf-accent-2 flex items-center gap-1.5 cursor-pointer">
          <ClipboardPaste className="w-3.5 h-3.5" /> Coller
        </button>
        <button
          onClick={run}
          disabled={busy || !text.trim()}
          className="px-4 py-2 bg-sf-accent text-white text-xs font-semibold rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Ajouter la playlist
        </button>
      </div>
    </Shell>
  );
};
