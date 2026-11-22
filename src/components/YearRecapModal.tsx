import React, { useMemo, useState } from 'react';
import { Copy, Check, Download } from 'lucide-react';
import { Shell } from './ShareCodeModal';
import { getStats, formatDuration } from '../services/stats';
import { currentYear, recapText, yearRecap, yearsWithData, YearRecap } from '../services/recap';
import { getLang, t } from '../i18n';

const monthNames = () => Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleDateString(getLang(), { month: 'long' }));

function fit(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
  if (ctx.measureText(text).width <= maxW) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxW) s = s.slice(0, -1);
  return `${s}…`;
}

/** Dessine la carte de l'année (1080×1350) pour l'enregistrer en image. */
function drawCard(r: YearRecap): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 1080;
  c.height = 1350;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 1080, 1350);
  g.addColorStop(0, '#040D21');
  g.addColorStop(1, '#0B3A8C');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1080, 1350);
  ctx.fillStyle = 'rgba(0,163,255,0.18)';
  ctx.beginPath();
  ctx.arc(900, 220, 340, 0, Math.PI * 2);
  ctx.fill();

  const font = (px: number, w = 400) => (ctx.font = `${w} ${px}px "Segoe UI", system-ui, sans-serif`);
  ctx.fillStyle = '#7FD0FF';
  font(36, 600);
  ctx.fillText('SF MUSIQUE', 80, 120);
  ctx.fillStyle = '#FFFFFF';
  font(64, 800);
  ctx.fillText(`${t('Ton année')} ${r.year}`, 80, 215);

  ctx.fillStyle = '#00D1FF';
  font(150, 800);
  ctx.fillText(formatDuration(r.totalSecs), 80, 400);
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  font(34);
  const months = monthNames();
  const sub = [`${r.activeDays} ${t("jours d'écoute")}`, `${t('série max')} ${r.longestStreak}`];
  if (r.busiestMonth) sub.push(months[r.busiestMonth.month - 1]);
  ctx.fillText(sub.join('  ·  '), 80, 460);

  const list = (title: string, rows: string[], y: number, x: number) => {
    ctx.fillStyle = '#7FD0FF';
    font(30, 700);
    ctx.fillText(title.toUpperCase(), x, y);
    ctx.fillStyle = '#FFFFFF';
    font(38, 600);
    rows.slice(0, 5).forEach((row, i) => ctx.fillText(fit(ctx, `${i + 1}. ${row}`, 440), x, y + 64 + i * 62));
  };
  list(t('Artistes'), r.topArtists.map((a) => a.name), 600, 80);
  list(t('Titres'), r.topTracks.map((x) => x.title), 600, 560);
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  font(28);
  ctx.fillText(t('Calculé sur mon appareil, rien n\'est envoyé sur Internet.'), 80, 1260);
  return c;
}

export const YearRecapModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const years = useMemo(() => {
    const y = yearsWithData(getStats());
    return y.length ? y : [currentYear()];
  }, []);
  const [year, setYear] = useState(years[0]);
  const [copied, setCopied] = useState(false);
  const r = useMemo(() => yearRecap(getStats(), year), [year]);
  const months = monthNames();
  const empty = r.totalSecs === 0;

  const text = () =>
    recapText(r, {
      title: t('Ton année'),
      total: t('Temps écouté'),
      days: t("Jours d'écoute"),
      streak: t('Plus longue série (jours)'),
      tracks: t('Titres les plus écoutés'),
      artists: t('Artistes les plus écoutés'),
      month: t('Mois le plus actif'),
      months,
    });

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };
  const save = () => {
    const canvas = drawCard(r);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `sf-musique-${r.year}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    }, 'image/png');
  };

  return (
    <Shell title={t('Ton année')} onClose={onClose}>
      <div className="space-y-4">
        {years.length > 1 && (
          <div className="flex gap-2" role="group" aria-label={t('Année')}>
            {years.map((y) => (
              <button key={y} onClick={() => setYear(y)} aria-pressed={y === year} className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${y === year ? 'bg-sf-accent text-white' : 'bg-slate-100 dark:bg-sf-sunken text-slate-600 dark:text-slate-300'}`}>{y}</button>
            ))}
          </div>
        )}
        {empty ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">{t("Aucune écoute enregistrée pour cette année.")}</p>
        ) : (
          <>
            <div className="rounded-2xl p-5 text-white bg-gradient-to-br from-sf-bg to-sf-accent-deep space-y-4">
              <div>
                <p className="text-xs text-sf-accent-soft font-semibold">{t('Temps écouté')} · {r.year}</p>
                <p className="text-4xl font-extrabold text-sf-accent-2 tabular-nums">{formatDuration(r.totalSecs)}</p>
                <p className="text-xs text-white/70 mt-1">
                  {r.activeDays} {t("jours d'écoute")} · {t('série max')} {r.longestStreak}
                  {r.busiestMonth ? ` · ${months[r.busiestMonth.month - 1]}` : ''}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-4 text-xs">
                <div>
                  <p className="font-bold text-sf-accent-soft uppercase tracking-wide mb-1">{t('Artistes')}</p>
                  <ol className="space-y-0.5">{r.topArtists.map((a, i) => <li key={a.name} className="truncate">{i + 1}. {a.name}</li>)}</ol>
                </div>
                <div>
                  <p className="font-bold text-sf-accent-soft uppercase tracking-wide mb-1">{t('Titres')}</p>
                  <ol className="space-y-0.5">{r.topTracks.map((x, i) => <li key={x.id} className="truncate">{i + 1}. {x.title}</li>)}</ol>
                </div>
              </div>
            </div>
            <div className="flex gap-2 justify-end">
              <button onClick={copy} className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-sf-sunken text-slate-700 dark:text-sf-text text-xs font-semibold flex items-center gap-1.5 cursor-pointer">
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />} {copied ? t('Copié') : t('Copier le résumé')}
              </button>
              <button onClick={save} className="px-3.5 py-2 rounded-xl bg-sf-accent text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer">
                <Download className="w-3.5 h-3.5" /> {t("Enregistrer l'image")}
              </button>
            </div>
          </>
        )}
      </div>
    </Shell>
  );
};
