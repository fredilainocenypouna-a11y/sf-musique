import { t as tr, tn } from '../i18n';
import React, { useEffect, useState } from 'react';
import { FolderSearch, RefreshCw, X, FolderPlus, Music2 } from 'lucide-react';
import {
  canScan,
  getScanFolders,
  addScanFolder,
  addMusicFolder,
  removeScanFolder,
  scanLibrary,
  isAutoScanEnabled,
  setAutoScanEnabled,
} from '../services/libraryScan';
import {
  isAutoMetadataEnabled,
  setAutoMetadataEnabled,
} from '../services/metadataLookup';

export const LibraryScanPanel: React.FC = () => {
  const [folders, setFolders] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [auto, setAuto] = useState(isAutoScanEnabled());
  const [autoMeta, setAutoMeta] = useState(isAutoMetadataEnabled());

  useEffect(() => {
    if (canScan()) getScanFolders().then(setFolders);
  }, []);

  if (!canScan()) return null; // fonction réservée à l'application Windows

  const runScan = async () => {
    setBusy(true);
    setMessage(null);
    setProgress(tr("Analyse des dossiers…"));
    try {
      const r = await scanLibrary((d, t) => setProgress(tr("Lecture des informations : {d} / {t}", { d, t })));
      setProgress(null);
      setMessage(
        r.folders === 0
          ? tr("Aucun dossier à scanner. Ajoute un dossier ci-dessus.")
          : tr("Scan terminé : {found}, {added}, {removed}.", { found: tn(r.total, "{n} fichier trouvé", "{n} fichiers trouvés"), added: tn(r.added, "{n} ajouté", "{n} ajoutés"), removed: tn(r.removed, "{n} retiré", "{n} retirés") })
      );
    } catch {
      setProgress(null);
      setMessage(tr("Le scan a échoué. Réessaie."));
    } finally {
      setBusy(false);
    }
  };

  const add = async (fn: () => Promise<string[]>) => {
    const f = await fn();
    setFolders(f);
    if (f.length) await runScan();
  };

  const remove = async (p: string) => {
    setFolders(await removeScanFolder(p));
    await runScan(); // retire de la bibliothèque les titres de ce dossier
  };

  return (
    <div className="p-5 rounded-2xl bg-white dark:bg-sf-surface border border-slate-200/80 dark:border-sf-border space-y-3">
      <div className="flex items-center gap-2">
        <FolderSearch className="w-5 h-5 text-sf-accent-2" />
        <h3 className="text-sm font-bold text-slate-900 dark:text-sf-text">{tr("Scan de la bibliothèque")}</h3>
      </div>
      <p className="text-xs text-slate-500 dark:text-slate-400">
        {tr("Choisis tes dossiers de musique : SF Musique les parcourt, lit les titres, artistes, albums et pochettes, et détecte les nouveaux fichiers sans les copier.")}
      </p>

      {folders.length > 0 && (
        <ul className="space-y-1">
          {folders.map((f) => (
            <li key={f} className="flex items-center justify-between gap-2 text-xs px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-sf-sunken text-slate-700 dark:text-sf-text">
              <span className="truncate" title={f}>{f}</span>
              <button onClick={() => remove(f)} disabled={busy} className="p-1 text-slate-400 hover:text-red-500 cursor-pointer" title={tr("Ne plus scanner ce dossier")} aria-label={tr("Retirer le dossier")}>
                <X className="w-3.5 h-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap gap-2">
        <button onClick={() => add(addScanFolder)} disabled={busy} className="px-3 py-2 text-xs font-semibold rounded-xl bg-gradient-to-r from-sf-accent-deep to-sf-accent text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
          <FolderPlus className="w-3.5 h-3.5" /> Ajouter un dossier
        </button>
        <button onClick={() => add(addMusicFolder)} disabled={busy} className="px-3 py-2 text-xs font-semibold rounded-xl bg-slate-100 dark:bg-sf-sunken border border-slate-200 dark:border-sf-border text-slate-700 dark:text-sf-text flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
          <Music2 className="w-3.5 h-3.5" /> Mon dossier Musique
        </button>
        <button onClick={runScan} disabled={busy} className="px-3 py-2 text-xs font-semibold rounded-xl bg-slate-100 dark:bg-sf-sunken border border-slate-200 dark:border-sf-border text-slate-700 dark:text-sf-text flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
          <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} /> Scanner maintenant
        </button>
      </div>

      <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
        <input
          type="checkbox"
          checked={auto}
          onChange={(e) => {
            setAuto(e.target.checked);
            setAutoScanEnabled(e.target.checked);
          }}
        />
        {tr("Scanner automatiquement au démarrage et quand je reviens dans l'application")}
      </label>

      <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
        <input
          type="checkbox"
          checked={autoMeta}
          onChange={(e) => {
            setAutoMeta(e.target.checked);
            setAutoMetadataEnabled(e.target.checked);
          }}
        />
        {tr("Télécharger automatiquement les pochettes et corriger les titres (en ligne)")}
      </label>

      {progress && <p className="text-xs text-sf-accent-2" role="status">{progress}</p>}
      {message && !progress && <p className="text-xs text-slate-600 dark:text-slate-300" role="status">{message}</p>}
    </div>
  );
};
