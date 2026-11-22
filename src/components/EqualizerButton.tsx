import React, { useEffect, useState } from 'react';
import { SlidersVertical } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { Shell } from './ShareCodeModal';
import { EQ_LABELS, EQ_MAX, EQ_PRESETS, attachNow, fxSupported, getFx, presetFor, subscribeFx, updateFx } from '../services/audioFx';
import { t } from '../i18n';

const fmt = (v: number) => `${v > 0 ? '+' : ''}${v} dB`;

const Switch: React.FC<{ on: boolean; onChange: (v: boolean) => void; label: string }> = ({ on, onChange, label }) => (
  <button
    role="switch"
    aria-checked={on}
    aria-label={label}
    onClick={() => onChange(!on)}
    className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer shrink-0 ${on ? 'bg-sf-accent' : 'bg-slate-300 dark:bg-sf-border'}`}
  >
    <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white transition-transform ${on ? 'translate-x-5' : ''}`} />
  </button>
);

/** Fenêtre de l'égaliseur : 10 bandes, préréglages, volume global et fondu entre les titres. */
export const EqualizerModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { currentTrack } = usePlayer();
  const [fx, setFx] = useState(getFx);
  const [warn, setWarn] = useState('');
  useEffect(() => subscribeFx(() => setFx(getFx())), []);
  const supported = fxSupported();
  const isYt = currentTrack?.source === 'youtube' && !currentTrack.localBlob;

  const turn = (on: boolean) => {
    setWarn('');
    updateFx({ eq: { on } });
    if (on) {
      const el = document.querySelector('audio');
      // Un son est déjà en cours : on le rebranche sans perdre la position
      if (el && el.getAttribute('src') && !attachNow(el)) setWarn(t("L'égaliseur n'a pas pu démarrer sur cet appareil."));
    }
  };

  return (
    <Shell title={t('Égaliseur')} onClose={onClose}>
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-slate-900 dark:text-sf-text">{t("Activer l'égaliseur")}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">{t('Pour tes fichiers, la musique libre, les podcasts et les radios.')}</p>
          </div>
          <Switch on={fx.eq.on} onChange={turn} label={t("Activer l'égaliseur")} />
        </div>

        {!supported && <p className="text-xs text-amber-600 dark:text-amber-400" role="status">{t("L'égaliseur n'est pas disponible sur cet appareil.")}</p>}
        {isYt && fx.eq.on && (
          <p className="text-xs text-amber-600 dark:text-amber-400" role="status">
            {t("Le titre en cours vient de YouTube : l'égaliseur ne peut pas s'y appliquer, mais il agira sur tout le reste.")}
          </p>
        )}
        {warn && <p className="text-xs text-rose-500" role="alert">{warn}</p>}

        <label className="block text-xs text-slate-500 dark:text-slate-400">
          {t('Préréglage')}
          <select
            value={fx.eq.preset}
            onChange={(e) => {
              const p = EQ_PRESETS.find((x) => x.id === e.target.value);
              if (p) updateFx({ eq: { preset: p.id, gains: p.gains.slice() } });
            }}
            className="mt-1 w-full px-3 py-2 bg-white dark:bg-sf-bg border border-slate-200 dark:border-sf-border rounded-xl text-sm text-slate-800 dark:text-sf-text cursor-pointer"
          >
            {fx.eq.preset === 'custom' && <option value="custom">{t('Personnalisé')}</option>}
            {EQ_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>{t(p.label)}</option>
            ))}
          </select>
        </label>

        <div className={`flex justify-between gap-1 ${fx.eq.on ? '' : 'opacity-50'}`} role="group" aria-label={t('Bandes de fréquences')}>
          {fx.eq.gains.map((g, i) => (
            <div key={i} className="flex flex-col items-center gap-1 flex-1">
              <span className="text-[10px] tabular-nums text-slate-500 dark:text-slate-400 h-3">{g > 0 ? `+${g}` : g}</span>
              <input
                type="range"
                min={-EQ_MAX}
                max={EQ_MAX}
                step={1}
                value={g}
                onChange={(e) => {
                  const gains = fx.eq.gains.slice();
                  gains[i] = Number(e.target.value);
                  updateFx({ eq: { gains, preset: presetFor(gains) } });
                }}
                aria-label={`${EQ_LABELS[i]} Hz`}
                aria-valuetext={fmt(g)}
                className="accent-sf-accent-2 cursor-pointer"
                style={{ writingMode: 'vertical-lr', direction: 'rtl', height: 120, width: 22 } as React.CSSProperties}
              />
              <span className="text-[10px] text-slate-500 dark:text-slate-400">{EQ_LABELS[i]}</span>
            </div>
          ))}
        </div>

        <label className="block text-xs text-slate-500 dark:text-slate-400">
          {t('Volume global')} ({fmt(fx.eq.preamp)})
          <input
            type="range"
            min={-EQ_MAX}
            max={EQ_MAX}
            step={1}
            value={fx.eq.preamp}
            onChange={(e) => updateFx({ eq: { preamp: Number(e.target.value) } })}
            className="w-full accent-sf-accent-2 cursor-pointer"
          />
        </label>

        <div className="border-t border-slate-200 dark:border-sf-border pt-4 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-sf-text">{t('Fondu entre les titres')}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t('Le volume monte au début et descend à la fin de chaque titre (musique uniquement).')}</p>
            </div>
            <Switch on={fx.fade.on} onChange={(on) => updateFx({ fade: { on } })} label={t('Fondu entre les titres')} />
          </div>
          {fx.fade.on && (
            <label className="block text-xs text-slate-500 dark:text-slate-400">
              {t('Durée du fondu')} : {fx.fade.secs} s
              <input type="range" min={1} max={12} step={1} value={fx.fade.secs} onChange={(e) => updateFx({ fade: { secs: Number(e.target.value) } })} className="w-full accent-sf-accent-2 cursor-pointer" />
            </label>
          )}
        </div>

        <div className="flex justify-end">
          <button
            onClick={() => updateFx({ eq: { preset: 'flat', gains: EQ_PRESETS[0].gains.slice(), preamp: 0 } })}
            className="px-3.5 py-2 text-xs font-semibold rounded-xl bg-slate-100 dark:bg-sf-sunken text-slate-700 dark:text-sf-text cursor-pointer"
          >
            {t('Tout remettre à zéro')}
          </button>
        </div>
      </div>
    </Shell>
  );
};

/** Bouton qui ouvre l'égaliseur (barre du lecteur et écran « En lecture »). */
export const EqualizerButton: React.FC<{ className?: string }> = ({ className = 'p-2 text-slate-500 hover:text-sf-accent dark:text-slate-400 dark:hover:text-sf-accent-2 transition-colors cursor-pointer' }) => {
  const [open, setOpen] = useState(false);
  const [on, setOn] = useState(() => getFx().eq.on);
  useEffect(() => subscribeFx(() => setOn(getFx().eq.on)), []);
  return (
    <>
      <button onClick={() => setOpen(true)} className={`${className} ${on ? 'text-sf-accent-2' : ''}`} title={t('Égaliseur')} aria-label={t('Égaliseur')}>
        <SlidersVertical className="w-4 h-4" />
      </button>
      {open && <EqualizerModal onClose={() => setOpen(false)} />}
    </>
  );
};
