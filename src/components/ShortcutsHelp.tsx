import React from 'react';
import { Shell } from './ShareCodeModal';
import { SHORTCUTS } from '../services/shortcuts';
import { t } from '../i18n';

/** Écran d'aide : tous les raccourcis clavier (touche ?). */
export const ShortcutsHelp: React.FC<{ onClose: () => void }> = ({ onClose }) => (
  <Shell title={t('Raccourcis clavier')} onClose={onClose}>
    <div className="space-y-5">
      {SHORTCUTS.map((g) => (
        <section key={g.title} aria-label={t(g.title)}>
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">{t(g.title)}</h3>
          <ul className="space-y-1.5">
            {g.items.map((i, n) => (
              <li key={n} className="flex items-center justify-between gap-4 text-sm">
                <span className="text-slate-700 dark:text-sf-text">{t(i.label)}</span>
                <span className="flex items-center gap-1 shrink-0">
                  {i.keys.map((k, j) => (
                    <React.Fragment key={j}>
                      {j > 0 && <span className="text-slate-400 text-xs">+</span>}
                      <kbd className="px-2 py-0.5 rounded-md bg-white dark:bg-sf-bg border border-slate-300 dark:border-sf-border text-xs font-mono text-slate-700 dark:text-sf-text shadow-sm">{k}</kbd>
                    </React.Fragment>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  </Shell>
);
