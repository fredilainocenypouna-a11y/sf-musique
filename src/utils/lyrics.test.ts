import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLRC, getActiveLyricIndex, extractYouTubeId, formatTime, formatToLRC } from './lyrics';

test('parseLRC parses standard timestamped lines correctly', () => {
  const sampleLrc = `
[00:04.50] Première ligne de test
[00:10.00] Deuxième ligne de chanson
[01:05.20] Refrain avec émotion
  `;
  const result = parseLRC(sampleLrc);

  assert.equal(result.length, 3);
  assert.equal(result[0].time, 4.5);
  assert.equal(result[0].text, 'Première ligne de test');
  assert.equal(result[1].time, 10.0);
  assert.equal(result[1].text, 'Deuxième ligne de chanson');
  assert.equal(result[2].time, 65.2);
  assert.equal(result[2].text, 'Refrain avec émotion');
});

test('getActiveLyricIndex locates correct active line with offset', () => {
  const lyrics = [
    { time: 5, text: 'Intro' },
    { time: 10, text: 'Couplet 1' },
    { time: 20, text: 'Refrain' },
  ];

  assert.equal(getActiveLyricIndex(lyrics, 4), -1);
  assert.equal(getActiveLyricIndex(lyrics, 5), 0);
  assert.equal(getActiveLyricIndex(lyrics, 9.9), 0);
  assert.equal(getActiveLyricIndex(lyrics, 10), 1);
  assert.equal(getActiveLyricIndex(lyrics, 15), 1);
  assert.equal(getActiveLyricIndex(lyrics, 25), 2);

  // With positive offset (+1.0s, song played 9s behaves as 10s)
  assert.equal(getActiveLyricIndex(lyrics, 9, 1.0), 1);
});

test('extractYouTubeId extracts IDs from various YouTube formats', () => {
  assert.equal(extractYouTubeId('dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeId('https://youtu.be/dQw4w9WgXcQ?t=43'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeId('https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=RDAMVM'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeId('https://www.youtube.com/embed/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeId('https://www.youtube.com/shorts/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeId('invalid_url_with_no_id'), null);
});

test('formatTime formats seconds into human readable duration', () => {
  assert.equal(formatTime(0), '0:00');
  assert.equal(formatTime(45), '0:45');
  assert.equal(formatTime(65), '1:05');
  assert.equal(formatTime(3599), '59:59');
  assert.equal(formatTime(3665), '1:01:05');
});

test('formatToLRC serializes lines back to LRC', () => {
  const lines = [
    { time: 5.5, text: 'Test' },
    { time: 65, text: 'Minute line' }
  ];
  const lrc = formatToLRC(lines);
  assert.match(lrc, /\[00:05\.50\] Test/);
  assert.match(lrc, /\[01:05\.00\] Minute line/);
});
