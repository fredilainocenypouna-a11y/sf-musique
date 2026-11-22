import { t as tr } from '../i18n';
import React from 'react';
import { usePlayer } from '../context/PlayerContext';
import { formatTime } from '../utils/lyrics';
import { X, Play, Trash2, ListMusic } from 'lucide-react';
import { MediaImage } from './MediaImage';

export const QueueDrawer: React.FC = () => {
  const {
    queue,
    queueIndex,
    currentTrack,
    playTrack,
    removeFromQueue,
    clearQueue,
    isQueueOpen,
    setIsQueueOpen,
  } = usePlayer();

  if (!isQueueOpen) return null;

  return (
    <div className="fixed inset-y-0 right-0 w-full sm:w-96 bg-white dark:bg-sf-sunken shadow-2xl border-l border-slate-200 dark:border-sf-border z-50 flex flex-col transition-transform select-none">
      {/* Header */}
      <div className="p-4 border-b border-slate-200 dark:border-sf-border flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ListMusic className="w-5 h-5 text-sf-accent-2" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-sf-text">
            File d'attente ({queue.length})
          </h2>
        </div>
        <div className="flex items-center gap-2">
          {queue.length > 0 && (
            <button
              onClick={clearQueue}
              className="text-xs text-rose-500 hover:text-rose-600 font-medium px-2 py-1 rounded hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer"
            >
              {tr("Vider")}
            </button>
          )}
          <button
            onClick={() => setIsQueueOpen(false)}
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-white rounded-lg cursor-pointer"
            aria-label={tr("Fermer la file")}
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Track List */}
      <div className="flex-1 overflow-y-auto p-3 space-y-1">
        {queue.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center p-6 text-slate-400">
            <ListMusic className="w-10 h-10 mb-2 stroke-[1.5] text-sf-accent-2" />
            <p className="text-sm">{tr("La file d'attente est vide.")}</p>
            <p className="text-xs mt-1 text-slate-500">{tr("Ajoutez des morceaux depuis l'accueil ou la recherche.")}</p>
          </div>
        ) : (
          queue.map((track, idx) => {
            const isCurrent = idx === queueIndex;
            return (
              <div
                key={`${track.id}-${idx}`}
                className={`group flex items-center justify-between gap-3 p-2 rounded-xl transition-colors ${
                  isCurrent
                    ? 'bg-blue-50/70 dark:bg-sf-surface border border-sf-accent/30 font-medium'
                    : 'hover:bg-slate-50 dark:hover:bg-sf-surface/50 border border-transparent'
                }`}
              >
                <div
                  className="flex items-center gap-3 flex-1 min-w-0 cursor-pointer"
                  onClick={() => playTrack(track, queue, idx)}
                >
                  <div className="relative w-10 h-10 rounded-lg overflow-hidden bg-slate-100 dark:bg-sf-sunken border border-transparent dark:border-sf-border shrink-0 flex items-center justify-center">
                    <MediaImage
                      src={track.thumbnail}
                      alt={track.title}
                      className="w-full h-full object-cover"
                      iconSize="sm"
                    />
                    {isCurrent && (
                      <div className="absolute inset-0 bg-sf-sunken/60 flex items-center justify-center">
                        <span className="w-2 h-2 bg-sf-accent-2 rounded-full animate-ping" />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <p
                      className={`text-sm truncate ${
                        isCurrent
                          ? 'text-sf-accent-deep dark:text-sf-accent-2 font-semibold'
                          : 'text-slate-800 dark:text-sf-text'
                      }`}
                    >
                      {track.title}
                    </p>
                    <p className="text-xs text-slate-400 truncate">{track.artist}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-[11px] font-mono text-slate-400">
                    {formatTime(track.duration)}
                  </span>
                  <button
                    onClick={() => removeFromQueue(idx)}
                    className="p-1.5 text-slate-400 hover:text-rose-500 rounded opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                    title={tr("Retirer de la file")}
                    aria-label={tr("Retirer de la file")}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
