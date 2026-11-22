import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseVideoFilename,
  groupVideos,
  findNextEpisode,
  checkVideoFormatSupport,
  saveVideoProgress,
  getVideoProgress,
} from './videos';
import { VideoItem } from '../types';

// Mock localStorage for test environment
const memory = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (memory.has(k) ? memory.get(k)! : null),
  setItem: (k: string, v: string) => void memory.set(k, v),
  removeItem: (k: string) => void memory.delete(k),
};

test('parseVideoFilename extrait correctement S01E02', () => {
  const p = parseVideoFilename('Breaking.Bad.S01E02.Cat.in.the.Bag.1080p.mp4');
  assert.equal(p.type, 'episode');
  assert.equal(p.seriesTitle, 'Breaking Bad');
  assert.equal(p.season, 1);
  assert.equal(p.episode, 2);
  assert.ok(p.title.includes('Breaking Bad'));
});

test('parseVideoFilename extrait le format 2x04', () => {
  const p = parseVideoFilename('The.Wire.2x04.Hard.Cases.mkv');
  assert.equal(p.type, 'episode');
  assert.equal(p.seriesTitle, 'The Wire');
  assert.equal(p.season, 2);
  assert.equal(p.episode, 4);
});

test('parseVideoFilename extrait le format Episode 5', () => {
  const p = parseVideoFilename('Friends - Episode 5.mp4');
  assert.equal(p.type, 'episode');
  assert.equal(p.seriesTitle, 'Friends');
  assert.equal(p.episode, 5);
});

test('parseVideoFilename extrait un film avec son année', () => {
  const p = parseVideoFilename('Inception.2010.BluRay.mp4');
  assert.equal(p.type, 'movie');
  assert.equal(p.title, 'Inception');
  assert.equal(p.year, '2010');
});

test('groupVideos regroupe les épisodes par série et par saison', () => {
  const v1: VideoItem = {
    id: '1',
    title: 'Show S01E01',
    type: 'episode',
    source: 'local',
    duration: 1200,
    seriesTitle: 'Super Show',
    season: 1,
    episode: 1,
    addedAt: 1,
  };
  const v2: VideoItem = {
    id: '2',
    title: 'Show S01E02',
    type: 'episode',
    source: 'local',
    duration: 1200,
    seriesTitle: 'Super Show',
    season: 1,
    episode: 2,
    addedAt: 2,
  };
  const m1: VideoItem = {
    id: '3',
    title: 'Super Movie',
    type: 'movie',
    source: 'local',
    duration: 5400,
    addedAt: 3,
  };

  const grouped = groupVideos([v1, v2, m1]);
  assert.equal(grouped.series.length, 1);
  assert.equal(grouped.series[0].seriesTitle, 'Super Show');
  assert.equal(grouped.series[0].seasons[0].episodes.length, 2);
  assert.equal(grouped.movies.length, 1);
  assert.equal(grouped.movies[0].title, 'Super Movie');
});

test('findNextEpisode identifie le bon épisode suivant', () => {
  const ep1: VideoItem = {
    id: '1',
    title: 'S01E01',
    type: 'episode',
    source: 'local',
    duration: 1200,
    seriesTitle: 'Series A',
    season: 1,
    episode: 1,
    addedAt: 1,
  };
  const ep2: VideoItem = {
    id: '2',
    title: 'S01E02',
    type: 'episode',
    source: 'local',
    duration: 1200,
    seriesTitle: 'Series A',
    season: 1,
    episode: 2,
    addedAt: 2,
  };
  const ep3: VideoItem = {
    id: '3',
    title: 'S02E01',
    type: 'episode',
    source: 'local',
    duration: 1200,
    seriesTitle: 'Series A',
    season: 2,
    episode: 1,
    addedAt: 3,
  };

  const all = [ep1, ep2, ep3];
  const nextFrom1 = findNextEpisode(ep1, all);
  assert.equal(nextFrom1?.id, '2');

  const nextFrom2 = findNextEpisode(ep2, all);
  assert.equal(nextFrom2?.id, '3');
});

test('checkVideoFormatSupport détecte les formats incompatibles', () => {
  assert.equal(checkVideoFormatSupport('video.mp4').supported, true);
  assert.equal(checkVideoFormatSupport('video.webm').supported, true);
  const avi = checkVideoFormatSupport('film.avi');
  assert.equal(avi.supported, false);
  assert.ok(avi.message?.includes('AVI'));
});

test('progression de lecture : sauvegarde et récupération', () => {
  saveVideoProgress('vid_123', 450, 1800);
  const prog = getVideoProgress('vid_123');
  assert.ok(prog !== null);
  assert.equal(prog?.position, 450);
  assert.equal(prog?.completed, false);

  // Marquer presque fini -> completed = true
  saveVideoProgress('vid_123', 1750, 1800);
  const progCompleted = getVideoProgress('vid_123');
  assert.equal(progCompleted?.completed, true);
});

test('un fichier dont le nom ne donne aucune information apparaît dans la vidéothèque (il était compté mais jamais affiché)', () => {
  const g = groupVideos([
    { id: 'a', title: 'IMG_2041', type: 'video', source: 'local', duration: 0, addedAt: 1 } as any,
    { id: 'b', title: 'Mon film', type: 'movie', source: 'local', duration: 0, addedAt: 2 } as any,
    { id: 'c', title: 'Épisode seul', type: 'episode', source: 'local', duration: 0, addedAt: 3 } as any, // épisode sans nom de série
  ]);
  assert.equal(g.movies.length, 3);
  assert.equal(g.series.length, 0);
});
