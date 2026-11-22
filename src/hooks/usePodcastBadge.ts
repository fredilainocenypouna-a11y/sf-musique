import { useEffect, useState } from 'react';
import { getUnseenTotal } from '../services/podcastWatcher';

/** Nombre d'épisodes de podcasts pas encore vus (se met à jour tout seul). */
export function usePodcastBadge(): number {
  const [n, setN] = useState(() => getUnseenTotal());
  useEffect(() => {
    const update = () => setN(getUnseenTotal());
    window.addEventListener('sf_podcast_news', update);
    window.addEventListener('sf_podcast_seen', update);
    window.addEventListener('storage', update);
    return () => {
      window.removeEventListener('sf_podcast_news', update);
      window.removeEventListener('sf_podcast_seen', update);
      window.removeEventListener('storage', update);
    };
  }, []);
  return n;
}
