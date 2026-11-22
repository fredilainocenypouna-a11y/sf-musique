import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Search, ShieldCheck } from 'lucide-react';
import { VideoItem } from '../types';
import { t, tn, useLang } from '../i18n';
import { ARCHIVE_CATEGORIES, ArchiveError, ArchiveItem, ArchiveMedia, searchArchive } from '../services/internetArchive';
import { ArchiveDetailModal } from './ArchiveDetailModal';

/** Parcourt Internet Archive : uniquement du contenu libre, avec la licence toujours affichée. */
export const ArchiveBrowser: React.FC<{ media: ArchiveMedia; onPlayVideo?: (v: VideoItem) => void }> = ({ media, onPlayVideo }) => {
  useLang();
  const categories = ARCHIVE_CATEGORIES.filter((c) => c.media === media);
  const [catId, setCatId] = useState(categories[0].id);
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [items, setItems] = useState<ArchiveItem[]>([]);
  const [hidden, setHidden] = useState(0);
  const [loading, setLoading] = useState(false);
  const [more, setMore] = useState<{ page: number; exhausted: boolean }>({ page: 1, exhausted: true });
  const [error, setError] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const ctlRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(query), 450);
    return () => window.clearTimeout(id);
  }, [query]);

  const cat = categories.find((c) => c.id === catId) || categories[0];

  const load = async (page: number, append: boolean) => {
    ctlRef.current?.abort();
    const ctl = new AbortController();
    ctlRef.current = ctl;
    setLoading(true);
    setError('');
    try {
      const r = await searchArchive({ query: debounced, media, collection: cat.collection, page, signal: ctl.signal });
      setItems((prev) => (append ? [...prev, ...r.items.filter((n) => !prev.some((p) => p.identifier === n.identifier))] : r.items));
      setHidden((h) => (append ? h + r.hidden : r.hidden));
      setMore({ page: r.nextPage, exhausted: r.exhausted });
    } catch (e: any) {
      if (e?.name === 'AbortError') return;
      if (!append) setItems([]);
      setError(e instanceof ArchiveError ? t(e.message) : t("La recherche a échoué."));
    } finally {
      if (!ctl.signal.aborted) setLoading(false);
    }
  };

  useEffect(() => {
    void load(1, false);
    return () => ctlRef.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced, catId, attempt]);

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3 p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 text-sm text-slate-700 dark:text-emerald-100">
        <ShieldCheck className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
        <p>{t("Seuls les contenus du domaine public ou sous licence libre sont affichés, avec leur licence. Les enregistrements protégés par le droit d'auteur sont écartés automatiquement.")}</p>
      </div>

      <div className="flex flex-col md:flex-row gap-3 md:items-center justify-between">
        <div className="relative w-full md:max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={media === 'audio' ? t('Chercher de la musique ou un livre audio libre…') : t('Chercher un film ou une archive libre…')}
            aria-label={t('Rechercher sur Internet Archive')}
            className="w-full pl-9 pr-4 py-2 rounded-xl bg-white dark:bg-sf-sunken border border-slate-200 dark:border-sf-border text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-amber-500 select-text"
          />
        </div>
        <div className="flex gap-1.5 overflow-x-auto" role="tablist" aria-label={t('Catégories')}>
          {categories.map((c) => (
            <button key={c.id} role="tab" aria-selected={catId === c.id} onClick={() => setCatId(c.id)} className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap ${catId === c.id ? 'bg-amber-500 text-slate-950' : 'bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300 hover:text-amber-500'}`}>
              {t(c.label)}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-sm text-rose-600 dark:text-rose-300 flex items-center justify-between gap-3" role="alert">
          <span>{error}</span>
          <button onClick={() => setAttempt((a) => a + 1)} className="px-3 py-1.5 rounded-lg bg-rose-500 text-white text-xs font-semibold shrink-0">{t('Réessayer')}</button>
        </div>
      )}

      {loading && items.length === 0 ? (
        <p className="py-14 flex items-center justify-center gap-2 text-sm text-slate-500"><Loader2 className="w-5 h-5 animate-spin text-amber-500" /> {t('Recherche sur Internet Archive…')}</p>
      ) : (
        <>
          {!error && items.length === 0 && (
            <div className="py-14 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t('Aucun contenu libre trouvé.')}</p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">{t("Essaie d'autres mots, ou la catégorie « Tout ». Les enregistrements commerciaux n'apparaissent pas ici.")}</p>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {items.map((it) => (
              <button key={it.identifier} onClick={() => setOpen(it.identifier)} className="group text-left rounded-2xl bg-white dark:bg-sf-sunken border border-slate-200 dark:border-sf-border hover:border-amber-500/60 overflow-hidden transition-colors">
                <div className="aspect-video bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <img src={it.thumbnailUrl} alt="" loading="lazy" referrerPolicy="no-referrer" className="w-full h-full object-cover group-hover:scale-105 transition-transform" onError={(e) => ((e.currentTarget.style.visibility = 'hidden'))} />
                </div>
                <div className="p-3 space-y-1">
                  <span className="inline-block text-[10px] font-semibold text-emerald-600 dark:text-emerald-300 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/30">{t(it.license.name)}</span>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white line-clamp-2 group-hover:text-amber-500">{it.title}</h3>
                  {it.creator && <p className="text-xs text-slate-500 truncate">{it.creator}{it.year ? ` · ${it.year}` : ''}</p>}
                </div>
              </button>
            ))}
          </div>
          {hidden > 0 && <p className="text-[11px] text-slate-400 text-center">{tn(hidden, "{n} résultat sans licence libre a été écarté.", "{n} résultats sans licence libre ont été écartés.")}</p>}
          {!more.exhausted && items.length > 0 && (
            <div className="flex justify-center">
              <button onClick={() => load(more.page, true)} disabled={loading} className="px-5 py-2 rounded-xl bg-slate-100 dark:bg-white/10 text-sm font-semibold text-slate-700 dark:text-white disabled:opacity-60 flex items-center gap-2">
                {loading && <Loader2 className="w-4 h-4 animate-spin" />} {t('Charger plus')}
              </button>
            </div>
          )}
        </>
      )}

      {open && <ArchiveDetailModal identifier={open} onClose={() => setOpen(null)} onPlayVideo={onPlayVideo} />}
    </div>
  );
};
