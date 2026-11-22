import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generatePairingPin,
  generateDeviceToken,
  saveRemoteSettings,
  pairDevice,
  verifyDeviceToken,
  revokeDevice,
  sendRemoteCommand,
  getPairedDevices,
} from './remoteControl';

// Mock localStorage
const memory = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (memory.has(k) ? memory.get(k)! : null),
  setItem: (k: string, v: string) => void memory.set(k, v),
  removeItem: (k: string) => void memory.delete(k),
};

test('generatePairingPin produit un code PIN à 4 chiffres', () => {
  const pin = generatePairingPin();
  assert.equal(pin.length, 4);
  assert.match(pin, /^\d{4}$/);
});

test('generateDeviceToken produit un jeton unique préfixé', () => {
  const token = generateDeviceToken();
  assert.ok(token.startsWith('sf_dev_'));
  assert.ok(token.length >= 20);
});

test('sécurité du jumelage : refus si télécommande désactivée', () => {
  saveRemoteSettings({ enabled: false, pairingPin: '1234', pinExpiresAt: Date.now() + 60000 });
  const res = pairDevice('Mon Téléphone', '1234');
  assert.equal(res.success, false);
  assert.ok(res.error?.includes('désactivée'));
});

test('sécurité du jumelage : refus si mauvais code PIN', () => {
  saveRemoteSettings({ enabled: true, pairingPin: '5678', pinExpiresAt: Date.now() + 60000 });
  const res = pairDevice('Mon Téléphone', '9999');
  assert.equal(res.success, false);
  assert.ok(res.error?.includes('incorrect'));
});

test('jumelage réussi : crée un jeton et autorise les commandes', () => {
  saveRemoteSettings({ enabled: true, pairingPin: '4321', pinExpiresAt: Date.now() + 60000 });
  const res = pairDevice('iPhone de Fred', '4321');
  assert.equal(res.success, true);
  assert.ok(res.token !== undefined);

  // Vérification de jeton
  assert.equal(verifyDeviceToken(res.token!), true);
  assert.equal(verifyDeviceToken('faux_token'), false);

  // Envoi de commande avec jeton valide
  const sent = sendRemoteCommand({ action: 'toggle', token: res.token! });
  assert.equal(sent, true);

  // Envoi avec faux jeton refusé
  const rejected = sendRemoteCommand({ action: 'toggle', token: 'pirate' });
  assert.equal(rejected, false);

  // Révocation de l’appareil
  revokeDevice(res.token!);
  assert.equal(verifyDeviceToken(res.token!), false);
  assert.equal(getPairedDevices().length, 0);
});
