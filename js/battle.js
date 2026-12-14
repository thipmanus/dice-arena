import balance from '../data/dice_arena_v20_0_balance.json' with { type: 'json' };
import { ITEMS, RP_PER_CHARGE } from './catalog.js';

// Dice tables and conditional weights from the frozen Python Simulator, Config 0.
export const ATTACK_POINTS = [0, 2, 3, 4, 4, 5, 5, 6, 6, 7, 8];
export const DEFENSE_POINTS = [0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 6];
const POWER_CUMULATIVE = [24, 45, 63, 78, 90, 100];
const PRE_ROLL = new Set(['dragon', 'duelist', 'sniper', 'puppeteer', 'fortune-knight']);
const LOCKED_REROLL = new Set([...PRE_ROLL, 'assassin', 'mage']);
export const MAX_ATTACK = balance.maxAttack;
export const MAX_PLAYERS = 16;
export const TARGET_LABELS = [
  '', 'ผู้เล่นทางซ้าย', 'ผู้เล่นทางขวา', 'ผู้เล่นที่ HP สูงสุด', 'สุ่มผู้เล่น 1 คน', 'สุ่มผู้เล่นสูงสุด 2 คน', 'เลือกเป้าหมาย',
];

/** @typedef {[number, number]} Dice */
/** @typedef {{ mode: 'attack'|'defense', seed: number, alive: number, incoming: number, preSkill: boolean, counterSlot: number }} Roll */
/** @typedef {{ skill: boolean, slot: number, witchHeal: boolean, fortune: number, alternate: boolean, highest: number[], seat: number, targetAtTable?: true }} Choice */
/** @typedef {{ roll: Roll, choice: Choice, returned: number }} Battle */
/** @typedef {import('./game.js').Snapshot} Snapshot */
/** @typedef {ReturnType<typeof import('./catalog.js').getRole>} Role */

/** @param {number} seed @param {number} stream */
function randomFor(seed, stream) {
  let state = (seed ^ Math.imul(stream + 1, 0x9e3779b9)) >>> 0;
  return /** @param {number} range */ range => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return Math.floor(((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296 * range);
  };
}

/** @param {number} sample */
export function powerFace(sample) {
  if (!Number.isInteger(sample) || sample < 0 || sample > 99) throw new Error('Invalid weighted die sample');
  return POWER_CUMULATIVE.findIndex(limit => sample < limit) + 1;
}

/** @param {(range: number) => number} random @returns {Dice} */
function dice(random) {
  return [random(6) + 1, powerFace(random(100))];
}

/** @param {Dice} roll @param {number[]} [table] */
export function dicePoints(roll, table = ATTACK_POINTS) {
  if (roll.some(face => !Number.isInteger(face) || face < 1 || face > 6)) throw new Error('Invalid dice');
  return table[roll[0] + roll[1] - 2];
}

/** @param {Snapshot} state @param {Role} role */
export function canUseSkill(state, role) {
  return state.hp > 0 && state.rage >= role.skillCostCharges * RP_PER_CHARGE;
}

/** @param {string} roleId */
export function isPreRollSkill(roleId) {
  return PRE_ROLL.has(roleId);
}

/** @param {Snapshot} state @param {Role} role @param {Roll} roll */
export function validateRoll(state, role, roll) {
  if (!roll || state.hp <= 0 || !Number.isInteger(roll.seed) || roll.seed < 0 || roll.seed > 0xffffffff ||
    !Number.isInteger(roll.alive) || roll.alive < 2 || roll.alive > MAX_PLAYERS ||
    !Number.isInteger(roll.incoming) || roll.incoming < 0 || roll.incoming > MAX_ATTACK ||
    typeof roll.preSkill !== 'boolean' || !Number.isInteger(roll.counterSlot) ||
    (roll.mode !== 'attack' && roll.mode !== 'defense')) {
    throw new Error('Invalid battle roll');
  }
  if (roll.preSkill && (roll.mode !== 'attack' || !PRE_ROLL.has(role.id) || !canUseSkill(state, role))) {
    throw new Error('Skill cannot be activated before this roll');
  }
  if (roll.counterSlot !== -1 && (roll.mode !== 'defense' || state.inventory[roll.counterSlot] !== 'counter-blade')) {
    throw new Error('Invalid Counter Blade');
  }
}

/** @param {Roll} roll @param {Role} role @param {number} [fortune] */
export function revealRoll(roll, role, fortune = 0) {
  const natural = dice(randomFor(roll.seed, 0));
  /** @type {Dice} */
  let effective = [...natural];
  const fortuneOptions = fortuneFaces(roll);
  if (roll.preSkill) {
    const random = randomFor(roll.seed, 1);
    switch (role.id) {
      case 'dragon': {
        const sample = random(55);
        effective = [5, natural[1] >= 3 ? natural[1] : sample < 18 ? 3 : sample < 33 ? 4 : sample < 45 ? 5 : 6];
        break;
      }
      case 'duelist': effective = [6, random(22) < 12 ? 5 : 6]; break;
      case 'puppeteer': effective = [3, natural[1]]; break;
      case 'fortune-knight': effective = [fortuneOptions[fortune], fortuneOptions[fortune]]; break;
    }
  }
  const defense = roll.mode === 'defense' && roll.counterSlot < 0;
  const points = roll.preSkill && role.id === 'sniper' ? 8 : dicePoints(effective, defense ? DEFENSE_POINTS : ATTACK_POINTS);
  return { natural, effective, points };
}

/** @param {Roll} roll @param {Role} role @param {number} fortune */
export function rolledDrop(roll, role, fortune) {
  if (roll.mode === 'defense' && roll.counterSlot >= 0) return null;
  const { natural, effective } = revealRoll(roll, role, fortune);
  const blessed = roll.preSkill && role.id === 'fortune-knight';
  const [first, second] = blessed ? effective : natural;
  return first === second ? { itemId: ITEMS[first - 1].id, face: first, blessed } : null;
}

/** @param {Roll} roll */
export function fortuneFaces(roll) {
  const random = randomFor(roll.seed, 1);
  return [random(4) + 2, random(4) + 2];
}

/** @param {number[]} pool @param {number} size @param {(range:number)=>number} random */
function sampleSeats(pool, size, random) {
  const available = [...pool];
  return Array.from({ length: Math.min(size, pool.length) }, () => available.splice(random(available.length), 1)[0]);
}

/** @param {Roll} roll @param {Role} role @param {boolean} skill @param {Choice} choice @returns {{face: number, label: string, fixed: number[], choose: number[], needsHighest: boolean}} */
export function targetOptions(roll, role, skill, choice) {
  const pool = Array.from({ length: roll.alive - 1 }, (_, index) => index + 2);
  let face = revealRoll(roll, role, choice.fortune).effective[0];
  if (role.id === 'illusionist' && skill && choice.alternate) face = 7 - face;
  const random = randomFor(roll.seed, 10 + face);
  if (pool.length === 1) return { face, label: 'คู่ต่อสู้คนสุดท้าย', fixed: pool, choose: [], needsHighest: false };
  if (role.id === 'sniper' && skill) {
    return { face, label: 'เลือกจากเป้าหมายที่สุ่มได้', fixed: [], choose: sampleSeats(pool, 4, random), needsHighest: false };
  }
  if (role.id === 'nomad' && skill) {
    const distance = face + 1;
    return { face, label: `ระยะตีสูงสุด ${distance} ตำแหน่งทางซ้ายหรือขวา`, fixed: [],
      choose: pool.filter(seat => Math.min(seat - 1, roll.alive - seat + 1) <= distance), needsHighest: false };
  }
  const label = TARGET_LABELS[face];
  if (face === 3) return { face, label, fixed: [], choose: pool, needsHighest: true };
  if (face === 6) return { face, label, fixed: [], choose: pool, needsHighest: false };
  const fixed = face === 1 ? [pool.at(-1) ?? 2] : face === 2 ? [pool[0]] : sampleSeats(pool, face === 5 ? 2 : 1, random);
  return { face, label, fixed, choose: [], needsHighest: false };
}

/** @param {Snapshot} state @param {Role} role @param {Roll} roll @param {boolean} skill */
export function availableItems(state, role, roll, skill) {
  const { points } = revealRoll(roll, role);
  return state.inventory.flatMap((item, slot) => {
    if (!item) return [];
    if (roll.mode === 'defense') {
      if (roll.counterSlot >= 0) return [];
      if (item === 'iron-shield' || item === 'lucky-dice' || (item === 'mirror-shield' && roll.incoming > points)) return [slot];
      return [];
    }
    if (skill && (role.id === 'witch' || role.id === 'dark-knight')) return item !== 'mirror-shield' ? [slot] : [];
    if (item === 'healing-potion') return state.hp < role.hp && !(skill && role.id === 'gladiator') ? [slot] : [];
    if (item === 'power-blade') return [slot];
    if (item === 'lucky-dice' && !(skill && LOCKED_REROLL.has(role.id))) return [slot];
    return [];
  });
}

/** @param {Snapshot} state @param {Role} role @param {Roll} roll @param {Choice} choice */
export function battleResult(state, role, roll, choice) {
  validateRoll(state, role, roll);
  if (!choice || typeof choice.skill !== 'boolean' || typeof choice.witchHeal !== 'boolean' ||
      typeof choice.alternate !== 'boolean' || !Array.isArray(choice.highest) ||
      !Number.isInteger(choice.seat) || !Number.isInteger(choice.slot) || ![0, 1].includes(choice.fortune) ||
      (choice.targetAtTable !== undefined && choice.targetAtTable !== true)) {
    throw new Error('Invalid battle choice');
  }
  const skill = roll.preSkill || choice.skill;
  const counter = roll.mode === 'defense' && roll.counterSlot >= 0;
  const selected = counter ? roll.counterSlot : choice.slot;
  if (choice.slot !== -1 && (counter || !availableItems(state, role, roll, skill).includes(choice.slot))) {
    throw new Error('Item cannot be used for this action');
  }
  const item = selected === -1 ? null : state.inventory[selected];
  if (skill && (!canUseSkill(state, role) || (roll.mode === 'attack' && PRE_ROLL.has(role.id) && !roll.preSkill) ||
      (roll.mode === 'defense' && (role.id !== 'engineer' || !item)))) throw new Error('Skill unavailable');
  const spent = skill ? role.skillCostCharges * RP_PER_CHARGE : 0;
  const up = skill && role.id === 'engineer';
  const { effective, points } = revealRoll(roll, role, choice.fortune);
  const random = randomFor(roll.seed, 2);
  let finalDice = effective;
  let itemDice = /** @type {Dice|null} */ (null);
  let base = points;
  let bonus = 0;
  let heal = 0;
  let cost = spent;

  /** @type {number[]} */
  let targets = [];
  let targetCount = 0;
  let damage = 0;
  let reflected = 0;
  if (roll.mode === 'attack') {
    const options = targetOptions(roll, role, skill, choice);
    if (options.fixed.length) {
      targets = options.fixed;
    } else if (!choice.targetAtTable) {
      // Match confirmations saved before tabletop targeting was introduced.
      if (options.needsHighest) {
        const highest = [...new Set(choice.highest)];
        if (!highest.length || highest.some(seat => !options.choose.includes(seat))) throw new Error('Choose the highest-HP seats');
        targets = sampleSeats(highest, 1, randomFor(roll.seed, 43));
      } else {
        if (!options.choose.includes(choice.seat)) throw new Error('Choose an eligible target');
        targets = [choice.seat];
      }
    }
    targetCount = targets.length || 1;
    if (skill) {
      switch (role.id) {
        case 'berserker': bonus = base <= 3 ? 4 : 3; break;
        case 'gambler': bonus = 4 + random(2); break;
        case 'vampire': bonus = 1; break;
        case 'dark-knight': bonus = item ? 6 : 5; break;
        case 'assassin': {
          finalDice = [effective[0], 7 - effective[1]];
          base = dicePoints(finalDice);
          bonus = base < points ? 4 : 3;
          break;
        }
        case 'dragon': case 'duelist': case 'fortune-knight': bonus = 4; break;
        case 'witch': bonus = item && !choice.witchHeal ? 4 : 2; heal = item && choice.witchHeal ? 3 : 0; break;
        case 'mage':
          finalDice = [effective[0], Math.max(effective[1], powerFace(random(100)), powerFace(random(100)))];
          base = dicePoints(finalDice);
          bonus = 5;
          break;
        case 'sniper': bonus = 3; break;
        case 'engineer': bonus = item ? 3 : 4; break;
        case 'nomad': case 'illusionist': bonus = 5; break;
        case 'puppeteer': bonus = state.hp >= 11 ? 2 : state.hp >= 6 ? 3 : 4; break;
        case 'gladiator': bonus = 1; heal = 2; break;
      }
    }
    if (role.id === 'gladiator' && state.rage - spent >= 2 * RP_PER_CHARGE) bonus++;
    if (!(skill && (role.id === 'dark-knight' || role.id === 'witch'))) {
      if (item === 'healing-potion') heal = balance.normalHealingPotionHP + Number(up);
      if (item === 'power-blade') bonus += 2 + Number(up);
      if (item === 'lucky-dice') {
        itemDice = dice(randomFor(roll.seed, 3));
        const rerolled = dicePoints(itemDice);
        base = up ? Math.max(base, rerolled) : rerolled;
      }
    }
    if (skill && (role.refundCondition === 'on_skill_use' ||
        (item && (role.refundCondition === 'on_item_sacrifice' || role.refundCondition === 'on_attack_skill_with_item')))) {
      cost -= role.rageRefund;
    }
  } else if (counter) {
    reflected = base + Number(up);
    damage = roll.incoming;
  } else {
    if (item === 'iron-shield') bonus = 2 + Number(up);
    if (item === 'lucky-dice') {
      itemDice = dice(randomFor(roll.seed, 3));
      const rerolled = dicePoints(itemDice, DEFENSE_POINTS);
      base = up ? Math.max(base, rerolled) : rerolled;
    }
    damage = Math.max(0, roll.incoming - base - bonus);
    if (item === 'mirror-shield') {
      reflected = damage + Number(up);
      damage = 0;
    }
  }

  const defense = roll.mode === 'defense';
  const total = defense ? base + bonus : Math.min(
    skill && role.id === 'sniper' ? 13 : MAX_ATTACK, base + Math.min(balance.attackBonusCap, bonus),
  );
  const drop = rolledDrop(roll, role, choice.fortune)?.itemId ?? null;
  const perTarget = targetCount ? Math.ceil(total / targetCount) : 0;
  return { total, base, effective: finalDice, itemDice, targets, perTarget, damage, reflected, heal, cost, spent, drop, item, skill, selected };
}

/** @param {Snapshot} state @param {Role} role @param {Battle} battle */
export function applyBattle(state, role, battle) {
  if (!battle || !Number.isSafeInteger(battle.returned) || battle.returned < 0 ||
      (battle.roll?.mode === 'defense' && battle.returned !== 0)) throw new Error('Invalid returned damage');
  const result = battleResult(state, role, battle.roll, battle.choice);
  const hpAfterHeal = Math.min(role.hp, state.hp + result.heal);
  const lost = Math.min(hpAfterHeal, result.damage + battle.returned);
  let hp = hpAfterHeal - lost;
  const rage = Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, state.rage - result.cost + (hp > 0 ? lost : 0)));
  if (battle.roll.mode === 'attack' && role.id === 'vampire' && result.skill && hp > 0 && result.item !== 'healing-potion') {
    hp = Math.min(role.hp, hp + 1);
  }
  const inventory = [...state.inventory];
  if (result.selected >= 0) inventory[result.selected] = null;
  const free = inventory.indexOf(null);
  /** @type {'knocked-out' | 'full' | 'received' | null} */
  const loot = result.drop ? (hp === 0 ? 'knocked-out' : free < 0 ? 'full' : 'received') : null;
  if (loot === 'received') inventory[free] = result.drop;
  return { state: { hp, rage, inventory }, result, loot };
}
