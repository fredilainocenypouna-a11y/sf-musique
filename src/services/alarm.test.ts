import test from 'node:test';
import assert from 'node:assert/strict';
import { shouldAlarmTrigger, calculateFadeInVolume } from './alarm';
import { AlarmItem } from '../types';

test('shouldAlarmTrigger vérifie correctement heure, jour et statut actif', () => {
  const alarm: AlarmItem = {
    id: 'a1',
    label: 'Réveil Semaine',
    time: '07:30',
    days: [1, 2, 3, 4, 5], // Lundi à Vendredi
    enabled: true,
    type: 'radio',
    targetId: 'fip',
    targetName: 'FIP',
    fadeInDurationSeconds: 60,
  };

  // Lundi 07:30 -> Doit sonner
  const mondayMatch = new Date('2026-11-02T07:30:00'); // 2 Nov 2026 = Lundi
  assert.equal(shouldAlarmTrigger(alarm, mondayMatch), true);

  // Lundi 07:31 -> Ne doit pas sonner
  const mondayWrongTime = new Date('2026-11-02T07:31:00');
  assert.equal(shouldAlarmTrigger(alarm, mondayWrongTime), false);

  // Dimanche 07:30 -> Ne doit pas sonner (pas dans les jours)
  const sunday = new Date('2026-11-01T07:30:00');
  assert.equal(shouldAlarmTrigger(alarm, sunday), false);

  // Alarme désactivée -> Ne doit pas sonner
  assert.equal(shouldAlarmTrigger({ ...alarm, enabled: false }, mondayMatch), false);
});

test('calculateFadeInVolume monte progressivement le volume de 0 au volume cible', () => {
  assert.equal(calculateFadeInVolume(0, 60, 0.8), 0);
  assert.equal(calculateFadeInVolume(30, 60, 0.8), 0.4);
  assert.equal(calculateFadeInVolume(60, 60, 0.8), 0.8);
  assert.equal(calculateFadeInVolume(90, 60, 0.8), 0.8);
});
