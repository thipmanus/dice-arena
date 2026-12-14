import assert from 'node:assert/strict';
import test from 'node:test';
import balance from '../data/dice_arena_v20_0_balance.json' with { type: 'json' };
import { ITEMS, refundConditionLabel, ROLES, RP_PER_CHARGE, STARTER_ITEMS } from '../js/catalog.js';
import { restoreGame, starterItemFor, startGame, updateGame } from '../js/game.js';
import { DRAFT_KEY, GAME_KEY, loadActiveGame, loadDraft, saveActiveGame, saveDraft } from '../js/storage.js';

const at = '2026-12-14T00:00:00.000Z';
const create = (role = 'berserker') => startGame(role, 'test-game', at, 0);
const setItem = (slot, itemId) => ({ type: 'item', slot, itemId });
const adjust = (field, delta) => ({ type: 'counter', field, delta });
const undo = current => updateGame(current, { type: 'undo' }, at);

function memoryStorage() {
  const data = new Map();
  return {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: key => data.delete(key),
  };
}

test('roster order, display data and numeric values agree with the frozen JSON', () => {
  assert.equal(ROLES.length, 16);
  assert.equal(new Set(ROLES.map(role => role.id)).size, 16);
  assert.equal(ROLES[0].id, 'berserker');
  assert.equal(ROLES[15].id, 'fortune-knight');
  assert.equal(RP_PER_CHARGE, 5);
  for (const [index, role] of ROLES.entries()) {
    const source = balance.roles[index];
    assert.deepEqual(
      [role.name, role.hp, role.skillCostCharges, role.rageRefund, role.refundCondition],
      [source.role, source.hp, source.skillCostCharges, source.rageRefund, source.refundCondition],
    );
    assert.ok(role.skillSummary && role.skillName && role.strength && role.weakness);
    assert.match(role.accent, /^#[A-F0-9]{6}$/);
  }
});

test('Berserker, Gladiator and conditional refunds render canonical values', () => {
  const byId = Object.fromEntries(ROLES.map(role => [role.id, role]));
  assert.deepEqual([byId.berserker.hp, byId.berserker.skillCostCharges, byId.berserker.rageRefund], [28, 1, 2]);
  assert.equal(byId.gladiator.skillCostCharges, 2);
  assert.equal(refundConditionLabel(byId['dark-knight'].refundCondition), 'เมื่อสังเวย Item');
  assert.equal(refundConditionLabel(byId.engineer.refundCondition), 'เมื่อใช้สกิลโจมตีร่วมกับ Item');
  assert.equal(refundConditionLabel(byId.vampire.refundCondition), '');
});

test('all five equal Starter Item ranges are reachable and exclude Mirror Shield', () => {
  assert.equal(ITEMS.length, 6);
  assert.deepEqual([0, 0.2, 0.4, 0.6, 0.8].map(starterItemFor), STARTER_ITEMS.map(item => item.id));
  assert.deepEqual([0.1999, 0.3999, 0.5999, 0.7999, 0.9999].map(starterItemFor), STARTER_ITEMS.map(item => item.id));
  assert.ok(!STARTER_ITEMS.some(item => item.id === 'mirror-shield'));
  assert.throws(() => starterItemFor(1));
});

test('confirm sets the selected Role, role-specific HP, zero Rage and a single Starter Item', () => {
  const current = create('gladiator');
  assert.equal(current.record.roleId, 'gladiator');
  assert.deepEqual(current.state, { hp: 28, rage: 0, inventory: ['healing-potion', null, null, null, null, null] });
  assert.deepEqual(current.record.events, []);
});

test('HP stays between zero and the selected Role maximum; Rage stops at zero', () => {
  let current = create('duelist');
  assert.equal(updateGame(current, adjust('hp', 1), at), current);
  assert.equal(updateGame(current, adjust('rage', -1), at), current);
  for (let i = 0; i < 26; i++) current = updateGame(current, adjust('hp', -1), at);
  assert.equal(current.state.hp, 0);
  assert.equal(updateGame(current, adjust('hp', -1), at), current);
  assert.equal(updateGame(current, adjust('hp', 1), at).state.hp, 1);
});

test('inventory holds six items including duplicates and rejects a seventh slot', () => {
  let current = updateGame(create(), setItem(1, 'mirror-shield'), at);
  current = updateGame(current, setItem(2, 'mirror-shield'), at);
  current = updateGame(current, setItem(3, 'lucky-dice'), at);
  current = updateGame(current, setItem(4, 'power-blade'), at);
  current = updateGame(current, setItem(5, 'iron-shield'), at);
  assert.deepEqual(current.state.inventory, ['healing-potion', 'mirror-shield', 'mirror-shield', 'lucky-dice', 'power-blade', 'iron-shield']);
  assert.throws(() => updateGame(current, setItem(6, 'healing-potion'), at));
  assert.throws(() => updateGame(current, setItem(0, 'unknown'), at));
  assert.equal(updateGame(current, setItem(1, null), at).state.inventory[1], null);
});

test('reloading reconstructs status and Undo restores each change without losing History', () => {
  const base = create('vampire');
  let current = updateGame(base, adjust('hp', -1), at);
  current = updateGame(current, adjust('rage', 1), at);
  current = updateGame(current, setItem(1, 'power-blade'), at);
  current = restoreGame(JSON.parse(JSON.stringify(current.record)));
  assert.deepEqual(current.state, { hp: 29, rage: 1, inventory: ['healing-potion', 'power-blade', null, null, null, null] });
  current = undo(undo(undo(current)));
  assert.deepEqual(current.state, base.state);
  assert.equal(current.record.events.length, 6);
  assert.deepEqual(current.undoStack, []);
  assert.deepEqual(restoreGame(current.record).state, base.state);
  assert.equal(undo(current), current);
});

test('restore rejects malformed records and Undo targeting anything except the latest change', () => {
  const current = updateGame(create(), adjust('rage', 1), at);
  assert.throws(() => restoreGame({ ...current.record, schemaVersion: 2 }));
  assert.throws(() => restoreGame({ ...current.record, roleId: 'invalid' }));
  assert.throws(() => restoreGame({ ...current.record, starterItemId: 'mirror-shield' }));
  assert.throws(() => restoreGame({ ...current.record, events: [...current.record.events, { at, action: { type: 'undo', target: 5 } }] }));
});

test('draft persistence and invalid draft fallback never create an active game', () => {
  const storage = memoryStorage();
  assert.equal(loadDraft(storage), 'berserker');
  saveDraft(storage, 'engineer');
  assert.equal(loadDraft(storage), 'engineer');
  assert.equal(loadActiveGame(storage).game, null);
  storage.setItem(DRAFT_KEY, 'unknown');
  assert.equal(loadDraft(storage), 'berserker');
  assert.equal(storage.getItem(GAME_KEY), null);
});

test('a saved active game survives changing a draft and blocks a duplicate start', () => {
  const storage = memoryStorage();
  const current = updateGame(create('nomad'), adjust('hp', -1), at);
  const raw = saveActiveGame(storage, null, current);
  saveDraft(storage, 'vampire');
  assert.equal(loadActiveGame(storage).raw, raw);
  assert.equal(loadActiveGame(storage).game.record.roleId, 'nomad');
  assert.equal(loadActiveGame(storage).game.state.hp, 28);
  assert.throws(() => saveActiveGame(storage, null, create('vampire')), /another tab/);
});

test('stale writes and resets leave the latest save intact and successful reset preserves the draft', () => {
  const storage = memoryStorage();
  const current = create();
  saveDraft(storage, 'gambler');
  const raw = saveActiveGame(storage, null, current);
  const changed = updateGame(current, adjust('rage', 1), at);
  const updated = saveActiveGame(storage, raw, changed);
  assert.throws(() => saveActiveGame(storage, raw, null), /another tab/);
  assert.equal(loadActiveGame(storage).game.state.rage, 1);
  saveActiveGame(storage, updated, null);
  assert.equal(loadActiveGame(storage).game, null);
  assert.equal(loadDraft(storage), 'gambler');
});

test('a failed write and corrupt data are never treated as a successful save', () => {
  const storage = memoryStorage();
  const current = create();
  const raw = saveActiveGame(storage, null, current);
  const failing = { ...storage, setItem() { throw new Error('Quota exceeded'); } };
  const changed = updateGame(current, adjust('rage', 1), at);
  assert.throws(() => saveActiveGame(failing, raw, changed), /quota/i);
  assert.equal(loadActiveGame(storage).game.state.rage, 0);
  storage.setItem(GAME_KEY, '{');
  assert.throws(() => loadActiveGame(storage));
  assert.equal(storage.getItem(GAME_KEY), '{');
});

test('an access code is hashed as text and a leading zero matters', async () => {
  const { createHash, webcrypto } = await import('node:crypto');
  const { verifyCode } = await import('../js/auth.js');
  const testCode = '0demo-code-for-tests';
  const digest = createHash('sha256').update(testCode).digest('hex');
  assert.equal(await verifyCode(testCode, webcrypto.subtle, digest), true);
  assert.equal(await verifyCode(testCode.slice(1), webcrypto.subtle, digest), false);
});

test('locking clears the local access grant without touching the draft or save', async () => {
  const { isUnlocked, lockApp, rememberUnlock } = await import('../js/auth.js');
  const storage = memoryStorage();
  const current = create('witch');
  assert.equal(isUnlocked(storage), false);
  rememberUnlock(storage);
  assert.equal(isUnlocked(storage), true);
  saveDraft(storage, 'nomad');
  saveActiveGame(storage, null, current);
  lockApp(storage);
  assert.equal(isUnlocked(storage), false);
  assert.equal(loadDraft(storage), 'nomad');
  assert.equal(loadActiveGame(storage).game.record.roleId, 'witch');
});

test('theme preferences restore independently and fall back when the saved theme is invalid', async () => {
  const { loadTheme, saveTheme, THEME_KEY } = await import('../js/storage.js');
  const storage = memoryStorage();
  const current = create();
  const record = saveActiveGame(storage, null, current);
  assert.equal(loadTheme(storage), 'arena');
  for (const theme of ['dnd', 'dark', 'pastel', 'arena']) {
    saveTheme(storage, theme);
    assert.equal(loadTheme(storage), theme);
  }
  assert.throws(() => saveTheme(storage, 'invalid'));
  storage.setItem(THEME_KEY, 'invalid');
  assert.equal(loadTheme(storage), 'arena');
  assert.equal(loadActiveGame(storage).raw, record);
});
