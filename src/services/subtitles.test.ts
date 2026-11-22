import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTimestamp, formatVttTimestamp, convertSrtToVtt } from './subtitles';

test('parseTimestamp parse correctement les formats SRT et VTT', () => {
  assert.equal(parseTimestamp('00:00:05,250'), 5.25);
  assert.equal(parseTimestamp('01:10:15.500'), 4215.5);
  assert.equal(parseTimestamp('02:30.100'), 150.1);
  assert.equal(parseTimestamp('0'), 0);
});

test('formatVttTimestamp formate correctement en HH:MM:SS.mmm', () => {
  assert.equal(formatVttTimestamp(5.25), '00:00:05.250');
  assert.equal(formatVttTimestamp(3665.5), '01:01:05.500');
});

test('convertSrtToVtt convertit un fichier SRT standard en WebVTT', () => {
  const srt = `1
00:00:01,000 --> 00:00:04,000
Bonjour à tous

2
00:00:05,500 --> 00:00:08,200
Bienvenue sur SF Musique 3.0
Deuxième ligne`;

  const vtt = convertSrtToVtt(srt);
  assert.ok(vtt.startsWith('WEBVTT\n\n'));
  assert.ok(vtt.includes('00:00:01.000 --> 00:00:04.000'));
  assert.ok(vtt.includes('Bonjour à tous'));
  assert.ok(vtt.includes('00:00:05.500 --> 00:00:08.200'));
  assert.ok(vtt.includes('Bienvenue sur SF Musique 3.0\nDeuxième ligne'));
});

test('convertSrtToVtt applique le décalage temporel correctement', () => {
  const srt = `1
00:00:10,000 --> 00:00:12,000
Test décalage`;

  const vttPositiveOffset = convertSrtToVtt(srt, 1.5);
  assert.ok(vttPositiveOffset.includes('00:00:11.500 --> 00:00:13.500'));

  const vttNegativeOffset = convertSrtToVtt(srt, -2.0);
  assert.ok(vttNegativeOffset.includes('00:00:08.000 --> 00:00:10.000'));
});
