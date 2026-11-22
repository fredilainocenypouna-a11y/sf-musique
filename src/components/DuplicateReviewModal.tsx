import React, { useState } from 'react';
import { Track, DuplicateGroup } from '../types';
import { findDuplicates } from '../services/duplicates';
import { usePlayer } from '../context/PlayerContext';
import { useLang, t } from '../i18n';
import { X, Copy, Trash2, CheckCircle, AlertCircle, Music } from 'lucide-react';

interface DuplicateReviewModalProps {
  tracks: Track[];
  onClose: () => void;
  onRemoveTrack: (trackId: string) => void;
}

export const DuplicateReviewModal: React.FC<DuplicateReviewModalProps> = ({
  tracks,
  onClose,
  onRemoveTrack,
}) => {
  const lang = useLang();
  const duplicateGroups = findDuplicates(tracks);
  const [removedIds, setRemovedIds] = useState<Set<string>>(new Set());

  const handleKeepOne = (keepId: string, group: DuplicateGroup) => {
    for (const t of group.tracks) {
      if (t.id !== keepId && !removedIds.has(t.id)) {
        onRemoveTrack(t.id);
        setRemovedIds((prev) => new Set([...prev, t.id]));
      }
    }
  };

  const handleRemoveSingle = (id: string) => {
    onRemoveTrack(id);
    setRemovedIds((prev) => new Set([...prev, id]));
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-sf-sunken border border-slate-200 dark:border-sf-border rounded-3xl p-6 max-w-2xl w-full max-h-[85vh] flex flex-col shadow-2xl text-slate-900 dark:text-sf-text animate-in fade-in">
        {/* En-tête */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-sf-border shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-amber-500/15 text-amber-400">
              <Copy className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {t("Détection des doublons (Module K)")}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t("Rien n'est supprimé automatiquement. Vous décidez pour chaque morceau.")}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-white rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Liste des groupes de doublons */}
        <div className="flex-1 overflow-y-auto py-4 space-y-4">
          {duplicateGroups.length > 0 ? (
            duplicateGroups.map((group) => {
              const activeTracks = group.tracks.filter((t) => !removedIds.has(t.id));
              if (activeTracks.length <= 1) return null;

              return (
                <div
                  key={group.normalizedKey}
                  className="bg-slate-50 dark:bg-sf-bg border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="font-bold text-sm text-slate-900 dark:text-white">
                        {group.title}
                      </h4>
                      <p className="text-xs text-slate-400">{group.artist}</p>
                    </div>
                    <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/30">
                      {t("{count} versions trouvées", { count: activeTracks.length })}
                    </span>
                  </div>

                  <div className="space-y-2">
                    {activeTracks.map((tr) => (
                      <div
                        key={tr.id}
                        className="flex items-center justify-between p-2.5 rounded-xl bg-white dark:bg-sf-sunken border border-slate-200 dark:border-slate-800 text-xs"
                      >
                        <div className="min-w-0 flex-1 flex items-center gap-2">
                          <Music className="w-4 h-4 text-slate-400 shrink-0" />
                          <span className="font-medium truncate text-slate-900 dark:text-white">{tr.title}</span>
                          <span className="text-slate-400 font-mono text-[11px] shrink-0">
                            ({Math.floor(tr.duration / 60)}:{String(Math.floor(tr.duration % 60)).padStart(2, '0')})
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-[10px] text-slate-600 dark:text-slate-400 uppercase">
                            {tr.source}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 ml-3">
                          <button
                            onClick={() => handleKeepOne(tr.id, group)}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600 text-emerald-400 hover:text-white font-medium text-[11px] transition-colors"
                          >
                            {t("Garder uniquement")}
                          </button>
                          <button
                            onClick={() => handleRemoveSingle(tr.id)}
                            className="p-1 text-rose-400 hover:text-rose-300 rounded hover:bg-rose-500/10"
                            title={t("Supprimer ce doublon")}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })
          ) : (
            <div className="p-8 text-center text-sm text-slate-400">
              <CheckCircle className="w-10 h-10 text-emerald-400 mx-auto mb-2" />
              {t("Aucun doublon détecté dans votre bibliothèque actuelle.")}
            </div>
          )}
        </div>

        {/* Pied de modal */}
        <div className="pt-3 border-t border-slate-200 dark:border-sf-border flex justify-end shrink-0">
          <button
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl bg-sf-accent hover:bg-sf-accent-deep text-white font-semibold text-sm transition-colors"
          >
            {t("Fermer")}
          </button>
        </div>
      </div>
    </div>
  );
};
