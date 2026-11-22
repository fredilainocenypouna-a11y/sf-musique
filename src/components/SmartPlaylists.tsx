import React, { useMemo, useState } from 'react';
import { Sparkles, Play, Plus, Check } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { getStats } from '../services/stats';
import { smartLists } from '../services/smart';
import { t } from '../i18n';

/** Playlists intelligentes : créées automatiquement à partir de ce que tu écoutes. */
export const SmartPlaylists: React.FC = () => {
  const { playTrack, importPlaylists } = usePlayer();
  const lists = useMemo(() => smartLists(getStats()), []);
  const [saved, setSaved] = useState<Record<string, boolean>>({});
  if (lists.length === 0) return null;

  return (
    <section className="space-y-3" aria-label={t('Playlists intelligentes')}>
      <div className="flex items-center gap-2">
        <Sparkles className="w-4 h-4 text-sf-accent-2" />
        <h2 className="text-lg font-bold text-slate-900 dark:text-sf-text">{t('Playlists intelligentes')}</h2>
      </div>
      <p className="text-xs text-slate-500 dark:text-slate-400 -mt-1">{t("Créées automatiquement d'après ce que tu écoutes. Elles se mettent à jour toutes seules.")}</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {lists.map((l, i) => (
          <div key={l.id} style={{ ['--i' as any]: i }} className="sf-rise rounded-2xl p-4 bg-gradient-to-br from-sf-surface to-sf-raised border border-sf-border text-white space-y-3">
            <div>
              <h3 className="text-sm font-bold">{t(l.title)}</h3>
              <p className="text-[11px] text-white/60 mt-0.5">{t(l.desc)}</p>
              <p className="text-[11px] text-sf-accent-soft mt-1">{l.tracks.length} {t('titres')}</p>
            </div>
            <div className="flex gap-2">
              <button onClick={() => playTrack(l.tracks[0], l.tracks, 0)} className="flex-1 px-3 py-2 rounded-xl bg-gradient-to-r from-sf-accent-deep to-sf-accent-2 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer">
                <Play className="w-3.5 h-3.5 fill-current" /> {t('Lire')}
              </button>
              <button
                onClick={async () => {
                  await importPlaylists([{ name: t(l.title), tracks: l.tracks }]);
                  setSaved((s) => ({ ...s, [l.id]: true }));
                }}
                disabled={saved[l.id]}
                className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-70"
                title={t('Enregistrer comme playlist')}
              >
                {saved[l.id] ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />} {saved[l.id] ? t('Enregistrée') : t('Enregistrer')}
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};
