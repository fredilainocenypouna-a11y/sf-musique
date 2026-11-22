import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateDailyMixes,
  getNextRadioRecommendation,
  adjustPreferences,
  getRadioPreferences,
} from './infiniteRadio';
import { Track } from '../types';

// Mock localStorage
const memory = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (memory.has(k) ? memory.get(k)! : null),
  setItem: (k: string, v: string) => void memory.set(k, v),
  removeItem: (k: string) => void memory.delete(k),
};

const tracks: Track[] = [
  { id: '1', title: 'Song A', artist: 'Artist One', genre: 'Jazz', source: 'local', duration: 180 },
  { id: '2', title: 'Song B', artist: 'Artist One', genre: 'Jazz', source: 'jamendo', duration: 200 },
  { id: '3', title: 'Song C', artist: 'Artist Two', genre: 'Rock', source: 'youtube', duration: 240 },
  { id: '4', title: 'Song D', artist: 'Artist Three', genre: 'Jazz', source: 'archive', duration: 190 },
  { id: '5', title: 'Song E', artist: 'Artist Four', genre: 'Pop', source: 'local', duration: 150 },
];

test('generateDailyMixes génère exactement 3 mixes quotidiens', () => {
  const mixes = generateDailyMixes(tracks);
  assert.equal(mixes.length, 3);
  assert.equal(mixes[0].number, 1);
  assert.equal(mixes[1].number, 2);
  assert.equal(mixes[2].number, 3);
  assert.ok(mixes[0].tracks.length > 0);
});

test('getNextRadioRecommendation favorise le même artiste et explique le motif', () => {
  const seed = tracks[0]; // Artist One (Jazz)
  const reco = getNextRadioRecommendation(seed, tracks, new Set());

  assert.equal(reco.track.artist, 'Artist One');
  assert.ok(reco.reason.includes('Artist One') || reco.reason.includes('Jazz'));
});

test('ajustement des préférences : like et pass modifient les scores', () => {
  adjustPreferences(tracks[2], 'like');
  const prefs = getRadioPreferences();
  assert.equal(prefs.likedArtists['artist two'], 1);

  adjustPreferences(tracks[2], 'pass');
  const prefsAfter = getRadioPreferences();
  assert.equal(prefsAfter.dislikedArtists['artist two'], 1);
});
