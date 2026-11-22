import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const mem = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
};
const { EN } = await import('./en');
const i18n = await import('./index');

const vars = (s: string) => (s.match(/\{\w+\}/g) || []).sort().join(',');

test('chaque traduction garde les mêmes {variables} que le texte français', () => {
  for (const [fr, en] of Object.entries(EN)) {
    assert.equal(vars(en), vars(fr), fr);
    assert.ok(en.trim().length > 0, fr);
  }
});

test('langue : français par défaut, anglais sur demande, texte inconnu inchangé', () => {
  i18n.setLangChoice('fr');
  assert.equal(i18n.t('Accueil'), 'Accueil');
  i18n.setLangChoice('en');
  assert.equal(i18n.t('Accueil'), 'Home');
  assert.equal(i18n.t('Texte jamais traduit'), 'Texte jamais traduit');
  assert.equal(i18n.t('Partager « {name} »', { name: 'Mix' }), 'Share “Mix”');
  assert.equal(i18n.locale(), 'en-US');
  assert.equal(mem.get('sf_lang_v1'), 'en');
  i18n.setLangChoice('fr');
  assert.equal(i18n.locale(), 'fr-FR');
});

test('pluriels : 0 et 1 au singulier en français, seulement 1 en anglais', () => {
  i18n.setLangChoice('fr');
  assert.equal(i18n.tn(0, '{n} titre', '{n} titres'), '0 titre');
  assert.equal(i18n.tn(1, '{n} titre', '{n} titres'), '1 titre');
  assert.equal(i18n.tn(2, '{n} titre', '{n} titres'), '2 titres');
  i18n.setLangChoice('en');
  assert.equal(i18n.tn(0, '{n} titre', '{n} titres'), '0 tracks');
  assert.equal(i18n.tn(1, '{n} titre', '{n} titres'), '1 track');
  assert.equal(i18n.tn(5, '{n} titre', '{n} titres'), '5 tracks');
  i18n.setLangChoice('fr');
});

test('« auto » suit la langue du système', () => {
  assert.equal(i18n.resolveLang('auto', 'fr-CG'), 'fr');
  assert.equal(i18n.resolveLang('auto', 'en-GB'), 'en');
  assert.equal(i18n.resolveLang('auto', 'ko-KR'), 'en');
  assert.equal(i18n.resolveLang('fr', 'en-US'), 'fr');
});

// Chaque texte français passé à t()/tr() dans le code doit avoir sa traduction (sauf mots identiques dans les deux langues)
const SAME = new Set(['Albums', 'Angola', 'Auto', 'Canada', 'Congo', 'Description', 'English', 'France', 'Gabon', 'Genre', 'Ghana', 'Jazz', 'Local', 'Madagascar', 'Mali', 'Mono', 'Navigation', 'Nigeria', 'Podcast', 'Podcasts', 'Pop', 'Radio', 'Religion', 'Rock', 'SF Musique', 'Source', 'Sport', 'TV', 'Togo', 'Volume', 'YouTube', 'Playlists', 'Portugal', 'Commande', 'Ex: 56440c29', 'Ex: AIzaSyD...', 'SFM1.…', 'Cameroun', 'Guinée', 'Burkina Faso', 'Sans']);
function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    return d.isDirectory() ? walk(p) : /\.tsx?$/.test(d.name) && !/\.test\./.test(d.name) && !p.endsWith('en.ts') ? [p] : [];
  });
}
test('aucun texte français du code sans traduction anglaise', () => {
  const root = path.resolve(import.meta.dirname, '..');
  const missing: string[] = [];
  const re = /\btr?\(\s*(?:"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)')/g;
  for (const f of walk(root)) {
    const src = fs.readFileSync(f, 'utf8');
    for (const m of src.matchAll(re)) {
      const k = (m[1] ?? m[2]).replace(/\\"/g, '"').replace(/\\'/g, "'");
      if (!/[A-Za-zÀ-ÿ]/.test(k) || /^[a-z]/.test(k) && !/\s/.test(k) && k.length < 4) continue;
      if (!(k in EN) && !SAME.has(k)) missing.push(`${path.relative(root, f)}: ${k}`);
    }
  }
  assert.deepEqual(missing, []);
});
