import React, { useState } from 'react';
import { Languages, Keyboard, SlidersVertical, Compass, Accessibility } from 'lucide-react';
import { LangChoice, getLangChoice, setLangChoice, t, useLang } from '../i18n';
import { TEXT_SCALES, getA11y, setA11y } from '../services/accessibility';
import { EqualizerModal } from './EqualizerButton';

const pill = (on: boolean) =>
  `px-3.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-all ${
    on ? 'border-sf-accent bg-gradient-to-r from-sf-accent-deep to-sf-accent text-white' : 'border-slate-200 dark:border-sf-border bg-slate-50 dark:bg-sf-sunken text-slate-700 dark:text-sf-text hover:border-sf-accent/40'
  }`;

/** Paramètres : langue, accessibilité, raccourcis, guide et égaliseur. */
export const AccessibilitySection: React.FC = () => {
  useLang();
  const [a, setA] = useState(getA11y);
  const [eq, setEq] = useState(false);
  const choice = getLangChoice();
  const upd = (p: Parameters<typeof setA11y>[0]) => setA(setA11y(p));

  return (
    <section className="p-6 bg-white dark:bg-sf-surface rounded-2xl border border-slate-200/80 dark:border-sf-border space-y-5 shadow-xs">
      <div className="flex items-center gap-2">
        <Accessibility className="w-5 h-5 text-sf-accent-2" />
        <h2 className="text-base font-bold text-slate-900 dark:text-sf-text">{t('Langue et accessibilité')}</h2>
      </div>

      <div className="space-y-2">
        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5"><Languages className="w-3.5 h-3.5" /> {t('Langue')}</p>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t('Langue')}>
          {([['auto', t('Automatique')], ['fr', 'Français'], ['en', 'English']] as [LangChoice, string][]).map(([id, label]) => (
            <button key={id} onClick={() => setLangChoice(id)} aria-pressed={choice === id} className={pill(choice === id)}>{label}</button>
          ))}
        </div>
        <p className="text-[11px] text-slate-400">{t("L'anglais couvre l'essentiel de l'application ; certains écrans restent en français.")}</p>
      </div>

      <div className="space-y-2">
        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{t('Taille du texte')}</p>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t('Taille du texte')}>
          {TEXT_SCALES.map((s) => (
            <button key={s} onClick={() => upd({ textScale: s })} aria-pressed={a.textScale === s} className={pill(a.textScale === s)}>{s} %</button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <button onClick={() => upd({ reduceMotion: !a.reduceMotion })} role="switch" aria-checked={a.reduceMotion} className={pill(a.reduceMotion)}>{t('Réduire les animations')}</button>
        <button onClick={() => upd({ highContrast: !a.highContrast })} role="switch" aria-checked={a.highContrast} className={pill(a.highContrast)}>{t('Contraste renforcé')}</button>
      </div>

      <div className="flex flex-wrap gap-2 pt-1 border-t border-slate-200 dark:border-sf-border">
        <button onClick={() => window.dispatchEvent(new CustomEvent('sf_open_help'))} className={`${pill(false)} flex items-center gap-1.5 mt-4`}><Keyboard className="w-3.5 h-3.5" /> {t('Raccourcis clavier')}</button>
        <button onClick={() => setEq(true)} className={`${pill(false)} flex items-center gap-1.5 mt-4`}><SlidersVertical className="w-3.5 h-3.5" /> {t('Égaliseur')}</button>
        <button onClick={() => window.dispatchEvent(new CustomEvent('sf_open_tour'))} className={`${pill(false)} flex items-center gap-1.5 mt-4`}><Compass className="w-3.5 h-3.5" /> {t('Revoir le guide de bienvenue')}</button>
      </div>
      {eq && <EqualizerModal onClose={() => setEq(false)} />}
    </section>
  );
};
