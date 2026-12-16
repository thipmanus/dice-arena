import assert from 'node:assert/strict';
import test from 'node:test';
import { ATTACK_POINTS, DEFENSE_POINTS, applyBattle, battleResult, dicePoints, fortuneFaces, isPreRollSkill, powerFace, revealRoll, rolledDrop, targetOptions } from '../js/battle.js';
import { battleHTML, defaultChoice } from '../js/battle-screen.js';
import { getRole, ROLES } from '../js/catalog.js';
import { announceBattle, finishBattle, restoreGame, rollBattle, startGame, updateGame } from '../js/game.js';

const at = '2026-12-14T00:00:00Z';
const attack = (seed = 1, overrides = {}) => ({ mode: 'attack', seed, alive: 2, incoming: 0, preSkill: false, counterSlot: -1, ...overrides });
const defense = (seed = 1, overrides = {}) => ({ ...attack(seed), mode: 'defense', incoming: 8, ...overrides });
const state = (overrides = {}) => ({ hp: 14, rage: 20, inventory: [null, null, null], ...overrides });
const choice = (overrides = {}) => ({ ...defaultChoice(), ...overrides });
const perform = (id, roll, options = {}, snapshot = state(), returned = 0) =>
  applyBattle(snapshot, getRole(id), { roll, choice: choice(options), returned });

function seedWhere(rollFactory, role, predicate) {
  for (let seed = 0; seed < 500; seed++) if (predicate(revealRoll(rollFactory(seed), role))) return seed;
  throw new Error('Missing deterministic dice fixture');
}

test('V20 dice tables, weights and cap match the frozen simulator', () => {
  assert.deepEqual(ATTACK_POINTS, [0, 2, 3, 4, 4, 5, 5, 6, 6, 7, 8]);
  assert.deepEqual(DEFENSE_POINTS, [0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 6]);
  const distribution = Array(6).fill(0);
  for (let value = 0; value < 100; value++) distribution[powerFace(value) - 1]++;
  assert.deepEqual(distribution, [24, 21, 18, 15, 12, 10]);
  assert.equal(dicePoints([6, 6]), 8);
  assert.equal(dicePoints([6, 6], DEFENSE_POINTS), 6);
});

test('all 16 skills resolve under the V20 charge and refund rules', () => {
  for (const role of ROLES) {
    const preSkill = isPreRollSkill(role.id);
    for (let seed = 0; seed < 24; seed++) {
      const roll = attack(seed, { alive: 8, preSkill });
      const target = targetOptions(roll, role, true, choice());
      const result = battleResult(state(), role, roll, choice({
        skill: !preSkill, highest: target.needsHighest ? [2] : [], seat: target.choose[0] ?? 0,
      }));
      assert.equal(result.spent, role.skillCostCharges * 5, role.id);
      assert.equal(result.cost, result.spent - (role.refundCondition === 'on_skill_use' ? role.rageRefund : 0), role.id);
      assert.ok(result.total <= (role.id === 'sniper' ? 13 : 14), role.id);
      assert.equal(result.perTarget, Math.ceil(result.total / result.targets.length), role.id);
    }
  }
});

test('Dragon and Duelist constrain both dice, while Sniper fixes Base ATK and offers up to four seats', () => {
  for (let seed = 0; seed < 60; seed++) {
    const roll = attack(seed, { alive: 7, preSkill: true });
    const dragon = revealRoll(roll, getRole('dragon')).effective;
    const duelist = revealRoll(roll, getRole('duelist')).effective;
    assert.equal(dragon[0], 5);
    assert.ok(dragon[1] >= 3 && dragon[1] <= 6);
    assert.equal(duelist[0], 6);
    assert.ok([5, 6].includes(duelist[1]));
    const sniper = getRole('sniper');
    assert.equal(revealRoll(roll, sniper).points, 8);
    assert.equal(targetOptions(roll, sniper, true, choice()).choose.length, 4);
  }
});

test('Assassin flips power only, Mage keeps the best power face, and Illusionist can change the rule without changing Base ATK', () => {
  const roll = attack(4);
  const assassin = getRole('assassin');
  const natural = revealRoll(roll, assassin).effective;
  const flipped = battleResult(state(), assassin, roll, choice({ skill: true }));
  assert.deepEqual(flipped.effective, [natural[0], 7 - natural[1]]);
  assert.equal(flipped.total - flipped.base, flipped.base < dicePoints(natural) ? 4 : 3);
  const mage = battleResult(state(), getRole('mage'), roll, choice({ skill: true }));
  assert.ok(mage.effective[1] >= natural[1]);
  const illusionist = getRole('illusionist');
  const options = targetOptions(attack(4, { alive: 7 }), illusionist, true, choice());
  const opposite = targetOptions(attack(4, { alive: 7 }), illusionist, true, choice({ alternate: true }));
  assert.equal(options.face + opposite.face, 7);
  assert.equal(battleResult(state(), illusionist, roll, choice({ skill: true, alternate: true })).base, dicePoints(natural));
});

test('target choices use surviving seat order, support ties, and split rounded-up ATK', () => {
  const role = getRole('berserker');
  const rollWithFace = face => attack(seedWhere(s => attack(s, { alive: 6 }), role, r => r.effective[0] === face), { alive: 6 });
  assert.deepEqual(targetOptions(rollWithFace(1), role, false, choice()).fixed, [6]);
  assert.deepEqual(targetOptions(rollWithFace(2), role, false, choice()).fixed, [2]);
  const highest = battleResult(state(), role, rollWithFace(3), choice({ highest: [4, 6] })).targets;
  assert.ok([4, 6].includes(highest[0]));
  assert.throws(() => battleResult(state(), role, rollWithFace(3), choice()), /highest/);
  assert.equal(new Set(targetOptions(rollWithFace(5), role, false, choice()).fixed).size, 2);
  const split = battleResult(state(), role, rollWithFace(5), choice({ skill: true }));
  assert.equal(split.perTarget, Math.ceil(split.total / 2));
  assert.deepEqual(targetOptions(rollWithFace(6), role, false, choice()).choose, [2, 3, 4, 5, 6]);
});

test('Dark Knight and Engineer refund only for the matching Item use, while Witch chooses its conversion', () => {
  const inventory = ['power-blade', 'healing-potion', 'mirror-shield'];
  const snapshot = state({ inventory });
  assert.equal(perform('dark-knight', attack(), { skill: true }, snapshot).result.cost, 5);
  assert.equal(perform('dark-knight', attack(), { skill: true, slot: 0 }, snapshot).result.cost, 3);
  assert.throws(() => perform('dark-knight', attack(), { skill: true, slot: 2 }, snapshot));
  assert.equal(perform('engineer', attack(), { skill: true }, snapshot).result.cost, 5);
  const engineer = perform('engineer', attack(), { skill: true, slot: 0 }, snapshot).result;
  assert.equal(engineer.cost, 3);
  assert.equal(engineer.total - engineer.base, 6);
  assert.equal(perform('witch', attack(), { skill: true, slot: 1 }, snapshot).state.hp, 17);
  assert.equal(perform('witch', attack(), { skill: true, slot: 1, witchHeal: false }, snapshot).result.heal, 0);
});

test('Gladiator pays two Charges and its passive evaluates the Charges remaining', () => {
  const low = perform('gladiator', attack(), { skill: true }, state({ rage: 10 }));
  const high = perform('gladiator', attack(), { skill: true }, state({ rage: 20 }));
  assert.equal(low.state.hp, 16);
  assert.equal(low.result.spent, 10);
  assert.equal(low.result.total - low.result.base, 1);
  assert.equal(high.result.total - high.result.base, 2);
});

test('Fortune Knight drops the chosen double, and its drop needs a surviving player and a free slot', () => {
  const roll = attack(18, { preSkill: true });
  const expected = ['iron-shield', 'counter-blade', 'lucky-dice', 'power-blade'];
  for (const index of [0, 1]) {
    const item = expected[fortuneFaces(roll)[index] - 2];
    assert.ok(perform('fortune-knight', roll, { fortune: index }).state.inventory.includes(item));
  }
  const snapshot = state({ hp: 2, inventory: ['power-blade', 'lucky-dice', 'mirror-shield'] });
  assert.deepEqual(perform('fortune-knight', roll, {}, snapshot).state.inventory, snapshot.inventory);
  assert.deepEqual(perform('fortune-knight', roll, {}, state({ hp: 2 }), 2).state.inventory, [null, null, null]);
});

test('Defense Shield, Mirror and Counter use separate V20 paths and apply Engineer Upgrade when selected', () => {
  const snapshot = state({ inventory: ['iron-shield', 'mirror-shield', 'counter-blade'] });
  const basic = perform('engineer', defense(), {}, snapshot);
  const shield = perform('engineer', defense(), { skill: true, slot: 0 }, snapshot);
  assert.equal(shield.result.total, basic.result.total + 3);
  assert.equal(shield.result.cost, 5);
  const mirror = perform('engineer', defense(), { skill: true, slot: 1 }, snapshot);
  assert.equal(mirror.state.hp, snapshot.hp);
  assert.equal(mirror.result.reflected, 8 - basic.result.total + 1);
  const counter = perform('engineer', defense(1, { counterSlot: 2 }), { skill: true }, snapshot);
  assert.equal(counter.state.hp, snapshot.hp - 8);
  assert.equal(counter.result.reflected, dicePoints(counter.result.effective) + 1);
  assert.equal(counter.result.drop, null);
});

test('fatal damage does not grant Rage or healing; surviving Vampire heals only without a normal potion', () => {
  const snapshot = state({ hp: 4, rage: 5, inventory: ['healing-potion', null, null] });
  const dead = perform('vampire', attack(), { skill: true }, snapshot, 4);
  assert.equal(dead.state.hp, 0);
  assert.equal(dead.state.rage, 0);
  assert.equal(perform('vampire', attack(), { skill: true }, snapshot, 3).state.hp, 2);
  assert.equal(perform('vampire', attack(), { skill: true, slot: 0 }, snapshot).state.hp, 7);
});

test('normal Lucky Dice keeps the original target and natural double reward', () => {
  const role = getRole('berserker');
  const seed = seedWhere(attack, role, r => r.natural[0] === r.natural[1]);
  const roll = attack(seed, { alive: 2 });
  const snapshot = state({ inventory: ['lucky-dice', null, null] });
  const initial = perform('berserker', roll, {}, snapshot);
  const rerolled = perform('berserker', roll, { slot: 0 }, snapshot);
  assert.ok(rerolled.result.itemDice);
  assert.deepEqual(rerolled.result.targets, initial.result.targets);
  assert.equal(rerolled.result.drop, initial.result.drop);
});

test('a rolled action and locked result restore across reload and commit once with an atomic Undo', () => {
  let game = startGame('berserker', 'battle-test', at, 0.01);
  const original = structuredClone(game.state);
  game = rollBattle(game, attack(4));
  const viaReload = restoreGame(JSON.parse(JSON.stringify(game.record)));
  assert.equal(rollBattle(viaReload, attack(9)), viaReload);
  assert.equal(updateGame(viaReload, { type: 'counter', field: 'hp', delta: -1 }, at), viaReload);
  game = announceBattle(viaReload, choice());
  game = restoreGame(JSON.parse(JSON.stringify(game.record)));
  const finished = finishBattle(game, 3, at);
  assert.equal(finished.state.hp, original.hp - 3);
  assert.equal(finished.state.rage, 3);
  assert.equal(finishBattle(finished, 3, at), finished);
  const undone = updateGame(finished, { type: 'undo' }, at);
  assert.deepEqual(undone.state, original);
  assert.deepEqual(restoreGame(undone.record).state, original);
});

test('the double preview agrees with the reward and resolves full, consumed-slot and KO outcomes', () => {
  const role = getRole('berserker');
  const seed = seedWhere(attack, role, r => r.natural[0] === 2 && r.natural[1] === 2);
  const roll = attack(seed);
  assert.deepEqual(rolledDrop(roll, role, 0), { itemId: 'iron-shield', face: 2, blessed: false });
  assert.equal(perform('berserker', roll).loot, 'received');

  const inventory = ['power-blade', 'counter-blade', 'mirror-shield'];
  assert.equal(perform('berserker', roll, {}, state({ inventory })).loot, 'full');
  const spent = perform('berserker', roll, { slot: 0 }, state({ inventory }));
  assert.equal(spent.loot, 'received');
  assert.deepEqual(spent.state.inventory, ['iron-shield', 'counter-blade', 'mirror-shield']);
  assert.equal(perform('berserker', roll, {}, state({ hp: 1 }), 1).loot, 'knocked-out');
  assert.equal(rolledDrop(defense(seed, { counterSlot: 0 }), role, 0), null);

  const fortune = attack(8, { preSkill: true });
  assert.equal(rolledDrop(fortune, getRole('fortune-knight'), 1)?.face, fortuneFaces(fortune)[1]);
  assert.equal(rolledDrop(fortune, getRole('fortune-knight'), 1)?.blessed, true);
});

test('old rewards stay discarded and new doubles fill the expanded inventory', () => {
  const role = getRole('berserker');
  const roll = attack(seedWhere(attack, role, r => r.natural[0] === 2 && r.natural[1] === 2));
  const record = {
    ...startGame(role.id, 'legacy-full-inventory', at, 0).record,
    inventoryExpandedAt: undefined,
    events: [
      { at, action: { type: 'item', slot: 1, itemId: 'power-blade' } },
      { at, action: { type: 'item', slot: 2, itemId: 'counter-blade' } },
      { at, action: { type: 'battle', battle: { roll, choice: choice(), returned: 0 } } },
    ],
  };
  let game = restoreGame(record);
  const originalItems = ['healing-potion', 'power-blade', 'counter-blade', null, null, null];
  assert.deepEqual(game.state.inventory, originalItems);
  assert.equal(perform(role.id, roll, {}, game.transitions[2].before).loot, 'full');
  for (let i = 0; i < 4; i++) game = finishBattle(announceBattle(rollBattle(game, roll), choice()), 0, at);
  game = restoreGame(JSON.parse(JSON.stringify(game.record)));
  assert.deepEqual(game.state.inventory, [...originalItems.slice(0, 3), 'iron-shield', 'iron-shield', 'iron-shield']);
  assert.equal(perform(role.id, roll, {}, game.transitions[6].before).loot, 'full');
  for (let i = 0; i < 5; i++) game = updateGame(game, { type: 'undo' }, at);
  assert.deepEqual(game.state.inventory, originalItems);
});

test('Defense uses the Counter Blade selected in Inventory without a response dropdown', () => {
  const started = startGame('berserker', 'counter-card', at, 0);
  const withBlade = updateGame(started, { type: 'item', slot: 2, itemId: 'counter-blade' }, at);
  const guarding = battleHTML(withBlade, 'defense', choice());
  const countering = battleHTML(withBlade, 'defense', choice({ slot: 2 }));

  assert.ok(!guarding.includes('name="counter-slot"'), 'Defense still renders the response dropdown');
  assert.match(guarding, /ทอยเต๋า/);
  assert.match(countering, /ทอยตีสวน/);
  assert.match(countering, /จะใช้รอบนี้ · Counter Blade/);
  assert.doesNotMatch(battleHTML(withBlade, 'attack', choice({ slot: 2 })), /ทอยตีสวน/);
  assert.doesNotMatch(battleHTML(started, 'defense', choice({ slot: 2 })), /ทอยตีสวน/);
});

test('the attack form names the item selected for this turn', () => {
  const started = startGame('berserker', 'selected-item', at, 0.8);
  const rolled = rollBattle(started, attack());
  assert.doesNotMatch(battleHTML(rolled, 'attack', choice()), /จะใช้รอบนี้/);
  assert.match(battleHTML(rolled, 'attack', choice({ slot: 0 })), /จะใช้รอบนี้ · Power Blade/);
});

test('the previous battle remains available in a collapsed summary after a counter edit', () => {
  const started = startGame('berserker', 'previous-battle', at, 0);
  const finished = finishBattle(announceBattle(rollBattle(started, attack()), choice()), 0, at);
  const current = updateGame(finished, { type: 'counter', field: 'rage', delta: 1 }, at);
  assert.match(battleHTML(current, 'attack', choice()), /<details class="last-roll"><summary>รอบก่อน · \d+ ATK/);
});

test('a fixed adjacent attack tells the player which side to hit before and after confirming', () => {
  const role = getRole('berserker');
  const started = startGame(role.id, 'adjacent-target', at, 0);
  for (const [face, direction] of [[1, 'ซ้าย'], [2, 'ขวา']]) {
    const seed = seedWhere(attack, role, result => result.effective[0] === face);
    const current = rollBattle(started, attack(seed, { alive: 6 }));
    const preview = battleHTML(current, 'attack', choice());
    const confirmed = battleHTML(announceBattle(current, choice()), 'attack', choice());
    assert.ok(preview.includes('ตีคนข้าง' + direction), 'The fixed-target preview must name the side directly');
    assert.ok(confirmed.includes('คนข้าง' + direction));
    assert.doesNotMatch(preview, /name="seat"|คุณอยู่ตำแหน่ง/);
  }
});

test('Nomad shows the attack range and only offers seats inside it', () => {
  const role = getRole('nomad');
  let started = startGame(role.id, 'nomad-range', at, 0);
  for (let point = 0; point < 5; point++) {
    started = updateGame(started, { type: 'counter', field: 'rage', delta: 1 }, at);
  }
  const seed = seedWhere(attack, role, result => result.effective[0] === 2);
  const roll = attack(seed, { alive: 8 });
  const picked = choice({ skill: true });
  const html = battleHTML(rollBattle(started, roll), 'attack', picked);
  assert.match(html, /ระยะตีสูงสุด 3 ตำแหน่ง/);
  assert.deepEqual(targetOptions(roll, role, true, picked).choose, [2, 3, 4, 6, 7, 8]);
});

test('Attack can use a tabletop target without requiring a seat or losing its ATK', () => {
  const role = getRole('berserker');
  const started = startGame(role.id, 'table-target', at, 0);
  for (const face of [3, 6]) {
    const seed = seedWhere(attack, role, result => result.effective[0] === face);
    const roll = attack(seed, { alive: 6 });
    const current = rollBattle(started, roll);
    const preview = battleHTML(current, 'attack', choice());
    assert.doesNotMatch(preview, /name="seat"|name="highest"/);
    assert.match(preview, face === 3 ? /HP สูงสุด.*เลือกคนใดก็ได้ในกลุ่มที่เสมอ/ : /เลือกตีคู่ต่อสู้ 1 คนที่โต๊ะ/);

    const tabletopChoice = choice({ targetAtTable: true });
    const result = battleResult(current.state, role, roll, tabletopChoice);
    assert.deepEqual(result.targets, []);
    assert.equal(result.perTarget, result.total);
    const announced = announceBattle(current, tabletopChoice);
    const restored = restoreGame(JSON.parse(JSON.stringify(announced.record)));
    const finished = finishBattle(restored, 0, at);
    assert.equal(finished.record.events.length, 1);
    assert.equal(finished.record.pending, undefined);
  }
});

test('a Dragon double created by Cataclysm explains why it grants no item', () => {
  const role = getRole('dragon');
  const makeRoll = seed => attack(seed, { preSkill: true });
  const forcedSeed = seedWhere(makeRoll, role, ({ effective, natural }) =>
    effective[0] === 5 && effective[1] === 5 && natural[0] !== natural[1]);
  const naturalSeed = seedWhere(makeRoll, role, ({ natural }) => natural[0] === 5 && natural[1] === 5);
  let started = startGame(role.id, 'dragon-double', at, 0);
  for (let point = 0; point < 5; point++) {
    started = updateGame(started, { type: 'counter', field: 'rage', delta: 1 }, at);
  }

  const forced = makeRoll(forcedSeed);
  const preview = battleHTML(rollBattle(started, forced), 'attack', choice());
  assert.equal(rolledDrop(forced, role, 0), null);
  assert.ok(preview.includes('ผลทอยจริง ' + revealRoll(forced, role).natural.join('–')), 'Show the original dice when the skill changes the displayed pair');
  assert.match(preview, /ไม่ได้ไอเทม.*Cataclysm/);
  assert.doesNotMatch(preview, /data-loot="preview"/);

  const natural = makeRoll(naturalSeed);
  assert.equal(rolledDrop(natural, role, 0)?.itemId, 'power-blade');
  assert.match(battleHTML(rollBattle(started, natural), 'attack', choice()), /data-loot="preview"[^]*Power Blade/);
});
