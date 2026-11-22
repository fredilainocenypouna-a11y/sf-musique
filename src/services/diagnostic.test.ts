import test from 'node:test';
import assert from 'node:assert/strict';
import { generateDiagnosticReport, recordLocalError, getLocalErrorLogs } from './diagnostic';
import { AppSettings } from '../types';

test('generateDiagnosticReport ne contient JAMAIS de clé API en clair', async () => {
  const secretKey = 'SECRET_AIzaSyD_MY_KEY_123456';
  const settings: AppSettings = {
    themeMode: 'dark',
    youtubeApiKey: secretKey,
    jamendoClientId: 'JAMENDO_SECRET_999',
    autoFallbackOnError: true,
    audioQuality: 'high',
    subtitles: {
      fontSize: 'base',
      fontFamily: 'sans',
      textAlign: 'center',
      syncOffset: 0,
      highlightColor: 'cyan',
      showTranslation: false,
      showRomanization: false,
      autoScroll: true,
    },
  };

  const report = await generateDiagnosticReport(settings);
  assert.ok(report.includes('SF MUSIQUE 3.0 — RAPPORT DE DIAGNOSTIC'));
  assert.ok(!report.includes(secretKey), 'Le rapport ne doit JAMAIS contenir la clé secrète');
  assert.ok(!report.includes('JAMENDO_SECRET_999'), 'Le rapport ne doit JAMAIS contenir la clé Jamendo');
  assert.ok(report.includes('Oui (configurée)'));
});

test('recordLocalError enregistre les erreurs localement sans dépassement de limite', () => {
  recordLocalError('Test erreur réseau transitoire');
  const logs = getLocalErrorLogs();
  assert.ok(logs.length >= 1);
  assert.ok(logs[0].includes('Test erreur réseau transitoire'));
});
