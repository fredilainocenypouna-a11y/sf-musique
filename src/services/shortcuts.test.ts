import test from 'node:test';
import assert from 'node:assert/strict';
import { SHORTCUTS, VIEW_ORDER, viewForDigit, appendDigit } from './shortcuts';

test('aide : groupes non vides, pas de doublon exact touche + action dans un groupe', () => {
  for (const g of SHORTCUTS) {
    assert.ok(g.items.length > 0, g.title);
    const seen = new Set<string>();
    for (const i of g.items) {
      const id = `${i.keys.join('+')}|${i.label}`;
      assert.ok(!seen.has(id), id);
      seen.add(id);
    }
  }
});

test('Ctrl+chiffre mène au bon onglet', () => {
  assert.equal(viewForDigit('1'), 'home');
  assert.equal(viewForDigit('6'), 'tv');
  assert.equal(viewForDigit(String(VIEW_ORDER.length)), 'settings');
  assert.equal(viewForDigit('0'), null);
  assert.equal(viewForDigit('9'), VIEW_ORDER[8]);
  assert.equal(new Set(VIEW_ORDER).size, VIEW_ORDER.length);
});

test('numéro de chaîne : les chiffres s\'enchaînent vite, repartent de zéro sinon', () => {
  assert.equal(appendDigit('', '1', 0, 100), '1');
  assert.equal(appendDigit('1', '2', 100, 600), '12');
  assert.equal(appendDigit('12', '3', 600, 5000), '3');
  assert.equal(appendDigit('1234', '5', 1000, 1100), '2345');
});
