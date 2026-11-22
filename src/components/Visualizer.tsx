import { t as tr } from '../i18n';
import React, { useEffect, useRef } from 'react';
import { getAnalyser, isGraphAttached } from '../services/audioFx';

type Style = 'bars' | 'wave' | 'circle';

/**
 * Visualiseur : barres, onde ou cercle.
 * Réagit au son réel quand il passe par Web Audio ; sinon (YouTube) il affiche une animation décorative qui ne suit pas la musique.
 */
export const Visualizer: React.FC<{ playing: boolean; style: Style; decorative: boolean; className?: string }> = ({ playing, style, decorative, className = '' }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  const level = useRef(0); // 0 à 1 : l'animation monte quand on joue et retombe à la pause

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    let t0 = performance.now();
    const BINS = 48;
    const freq = new Uint8Array(256);
    const wave = new Uint8Array(512);

    const draw = (now: number) => {
      const dpr = window.devicePixelRatio || 1;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      level.current += ((playing && !reduce ? 1 : 0) - level.current) * 0.08;
      const lv = level.current;
      const time = (now - t0) / 1000;

      const analyser = !decorative && isGraphAttached() ? getAnalyser() : null;
      let bins: number[];
      if (analyser) {
        analyser.getByteFrequencyData(freq);
        bins = Array.from({ length: BINS }, (_, i) => {
          const from = Math.floor(Math.pow(i / BINS, 1.7) * 160) + 1;
          const to = Math.max(from + 1, Math.floor(Math.pow((i + 1) / BINS, 1.7) * 160) + 1);
          let sum = 0;
          for (let k = from; k < to; k++) sum += freq[k];
          return sum / (to - from) / 255;
        });
        analyser.getByteTimeDomainData(wave);
      } else {
        // Animation décorative : plusieurs vagues lentes qui se croisent
        bins = Array.from({ length: BINS }, (_, i) => {
          const x = i / BINS;
          const v = 0.5 + 0.28 * Math.sin(time * 1.7 + x * 9) + 0.22 * Math.sin(time * 2.9 - x * 14) + 0.1 * Math.sin(time * 5.3 + x * 31);
          return Math.max(0.04, v * (1 - 0.5 * x));
        });
        for (let i = 0; i < wave.length; i++) wave[i] = 128 + Math.sin(time * 3 + i / 18) * 40 * Math.sin(time * 0.8 + i / 90);
      }

      const grad = ctx.createLinearGradient(0, h, 0, 0);
      grad.addColorStop(0, '#0055D4');
      grad.addColorStop(1, '#00D1FF');
      ctx.fillStyle = grad;
      ctx.strokeStyle = grad;

      if (style === 'bars') {
        const bw = w / BINS;
        bins.forEach((v, i) => {
          const bh = Math.max(2, v * lv * h * 0.95);
          const r = Math.min(bw * 0.3, 4);
          const x = i * bw + bw * 0.15;
          const y = h - bh;
          ctx.beginPath();
          ctx.roundRect ? ctx.roundRect(x, y, bw * 0.7, bh, [r, r, 0, 0]) : ctx.rect(x, y, bw * 0.7, bh);
          ctx.fill();
        });
      } else if (style === 'wave') {
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (let i = 0; i < wave.length; i += 4) {
          const x = (i / (wave.length - 1)) * w;
          const y = h / 2 + ((wave[i] - 128) / 128) * (h / 2) * 0.9 * lv;
          i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        }
        ctx.stroke();
      } else {
        const cx = w / 2;
        const cy = h / 2;
        const r0 = Math.min(w, h) * 0.22;
        const maxLen = Math.min(w, h) * 0.26;
        ctx.lineWidth = Math.max(2, (r0 * 2 * Math.PI) / BINS / 2.2);
        ctx.lineCap = 'round';
        bins.forEach((v, i) => {
          const a = (i / BINS) * Math.PI * 2 - Math.PI / 2 + time * 0.05;
          const len = 3 + v * lv * maxLen;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
          ctx.lineTo(cx + Math.cos(a) * (r0 + len), cy + Math.sin(a) * (r0 + len));
          ctx.stroke();
        });
      }
      // On ne redessine que si ça bouge (économie de batterie)
      if (lv > 0.01 || playing) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [playing, style, decorative]);

  return <canvas ref={ref} className={className} role="img" aria-label={tr("Visualiseur")} />;
};
