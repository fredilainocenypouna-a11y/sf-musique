import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeString, findDuplicates } from './duplicates';
import { Track } from '../types';

test('normalizeString retire accents, ponctuation et tags usuels', () => {
  assert.equal(normalizeString('Hôtel California (Remastered)'), 'hotelcalifornia');
  assert.equal(normalizeString('Stromae - Papaoutai (Official Video)'), 'stromaepapaoutai');
  assert.equal(normalizeString('Café & Thé!'), 'cafethe');
});

test('findDuplicates détecte les doublons avec tolérance de durée', () => {
  const t1: Track = { id: '1', title: 'Imagine', artist: 'John Lennon', duration: 183, source: 'local' };
  const t2: Track = { id: '2', title: 'Imagine (Remastered)', artist: 'John Lennon', duration: 185, source: 'youtube' };
  const t3: Track = { id: '3', title: 'Hey Jude', artist: 'The Beatles', duration: 431, source: 'local' };

  const dups = findDuplicates([t1, t2, t3]);
  assert.equal(dups.length, 1);
  assert.equal(dups[0].tracks.length, 2);
  assert.equal(dups[0].tracks[0].id, '1');
  assert.equal(dups[0].tracks[1].id, '2');
});

test('findDuplicates ne groupe pas les morceaux avec une durée très différente', () => {
  const shortSong: Track = { id: '1', title: 'Intro', artist: 'Artist', duration: 30, source: 'local' };
  const longSong: Track = { id: '2', title: 'Intro', artist: 'Artist', duration: 180, source: 'youtube' };

  const dups = findDuplicates([shortSong, longSong]);
  assert.equal(dups.length, 0);
});
