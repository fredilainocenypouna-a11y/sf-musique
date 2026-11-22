import { test } from 'node:test';
import assert from 'node:assert';
import { getKaraokeRating } from '../services/karaokeScoring';

test('getKaraokeRating maps scores to appropriate badges and praise', () => {
  const top = getKaraokeRating(95);
  assert.strictEqual(top.rating, 'Légende Vocale');
  assert.ok(top.badge.includes('Star Absolue'));

  const mid = getKaraokeRating(72);
  assert.strictEqual(mid.rating, 'Belle Performance');

  const beginner = getKaraokeRating(30);
  assert.strictEqual(beginner.rating, 'Bel Échauffement');
});

test('les appréciations ne promettent pas une « justesse » que l’on ne mesure pas', () => {
  for (const s of [10, 50, 70, 85, 99]) assert.ok(!/justesse/i.test(getKaraokeRating(s).advice), String(s));
});
