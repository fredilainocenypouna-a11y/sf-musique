import { test } from 'node:test';
import assert from 'node:assert';
import { processScannedFiles, isVideoFile } from '../services/videoScanner';
import { VideoItem } from '../types';

test('isVideoFile detects supported video extensions correctly', () => {
  assert.strictEqual(isVideoFile('movie.mp4'), true);
  assert.strictEqual(isVideoFile('series.s01e02.mkv'), true);
  assert.strictEqual(isVideoFile('video.WEBM'), true);
  assert.strictEqual(isVideoFile('clip.avi'), true);
  assert.strictEqual(isVideoFile('clip.mov'), true);
  assert.strictEqual(isVideoFile('track.mp3'), false);
  assert.strictEqual(isVideoFile('document.pdf'), false);
  assert.strictEqual(isVideoFile('image.jpg'), false);
});

test('processScannedFiles identifies new videos and avoids duplicates', () => {
  const existingVideos: VideoItem[] = [
    {
      id: 'v1',
      title: 'Vikings S01E01',
      type: 'episode',
      source: 'local',
      duration: 2700,
      filePath: 'Vikings.S01E01.mp4',
      addedAt: 0,
    },
  ];

  const files = [
    { name: 'Vikings.S01E01.mp4' }, // Duplicate
    { name: 'Vikings.S01E02.1080p.mkv' }, // New episode
    { name: 'Interstellar.2014.mp4' }, // New movie
    { name: 'lyrics.lrc' }, // Non-video file, should be ignored
  ];

  const result = processScannedFiles(files, existingVideos, 'SeriesFolder');

  assert.strictEqual(result.totalScanned, 3);
  assert.strictEqual(result.newCount, 2);
  assert.strictEqual(result.newVideos.length, 2);

  const ep2 = result.newVideos.find((v) => v.season === 1 && v.episode === 2);
  assert.ok(ep2, 'Episode 2 should be recognized');
  assert.strictEqual(ep2.type, 'episode');

  const movie = result.newVideos.find((v) => v.year === '2014');
  assert.ok(movie, 'Movie should be recognized with year 2014');
  assert.strictEqual(movie.type, 'movie');
});
