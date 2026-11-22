import React, { useEffect, useMemo, useState } from 'react';
import { Film } from 'lucide-react';
import type { VideoItem } from '../types';

/** Génère une petite image d'aperçu locale à partir d'une image décodée de la vidéo. */
export const VideoThumbnail: React.FC<{ video: VideoItem; className?: string }> = ({ video, className = '' }) => {
  const [thumbnail, setThumbnail] = useState<string>(video.thumbnail || '');
  const src = useMemo(() => {
    if (video.videoUrl) return video.videoUrl;
    if (video.fileBlob) return URL.createObjectURL(video.fileBlob);
    return '';
  }, [video.videoUrl, video.fileBlob]);

  useEffect(() => {
    if (!src.startsWith('blob:')) return;
    return () => URL.revokeObjectURL(src);
  }, [src]);

  useEffect(() => {
    let active = true;
    const key = `sf_video_thumbnail_v1_${video.id}`;
    if (video.thumbnail) {
      setThumbnail(video.thumbnail);
      return;
    }
    try {
      const cached = localStorage.getItem(key);
      if (cached) {
        setThumbnail(cached);
        return;
      }
    } catch { /* stockage indisponible */ }
    if (!src) return;

    const probe = document.createElement('video');
    probe.preload = 'auto';
    probe.muted = true;
    probe.playsInline = true;
    probe.src = src;
    const capture = () => {
      if (!active || !probe.videoWidth || !probe.videoHeight) return;
      try {
        const canvas = document.createElement('canvas');
        const width = 320;
        const height = Math.max(1, Math.round(width * probe.videoHeight / probe.videoWidth));
        canvas.width = width;
        canvas.height = Math.min(height, 240);
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(probe, 0, 0, canvas.width, canvas.height);
        const data = canvas.toDataURL('image/jpeg', 0.58);
        if (data.length < 90000 && active) {
          setThumbnail(data);
          try { localStorage.setItem(key, data); } catch { /* quota atteinte */ }
        }
      } catch { /* codec ou capture non pris en charge */ }
    };
    probe.addEventListener('loadedmetadata', () => {
      try { probe.currentTime = Math.min(1, Math.max(0, (probe.duration || 1) * 0.08)); }
      catch { /* la première image sera utilisée si possible */ }
    }, { once: true });
    probe.addEventListener('seeked', capture, { once: true });
    probe.addEventListener('loadeddata', capture, { once: true });
    probe.addEventListener('error', () => { /* icône de remplacement */ }, { once: true });
    probe.load();
    return () => {
      active = false;
      probe.pause();
      probe.removeAttribute('src');
      probe.load();
    };
  }, [src, video.id, video.thumbnail]);

  return thumbnail
    ? <img src={thumbnail} alt={`Aperçu : ${video.title}`} className={`w-full h-full object-cover ${className}`} loading="lazy" />
    : <Film className="w-10 h-10 text-slate-500" />;
};
