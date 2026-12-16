import { ATTACK_POINTS, DEFENSE_POINTS, TARGET_LABELS, applyBattle, availableItems, battleResult, fortuneFaces, isPreRollSkill, MAX_ATTACK, MAX_PLAYERS, revealRoll, rolledDrop, targetOptions } from './battle.js';
import { ITEMS, getRole, itemsById, RP_PER_CHARGE } from './catalog.js';

/** @typedef {import('./game.js').Game} Game */
/** @typedef {import('./battle.js').Choice} Choice */
/** @typedef {import('./battle.js').Roll} Roll */

/** @returns {Choice} */
export function defaultChoice() {
  return { skill: false, slot: -1, witchHeal: true, fortune: 0, alternate: false, highest: [], seat: 0 };
}

/** @param {HTMLFormElement} form @param {Roll['mode']} mode @param {number} counterSlot @returns {Roll} */
export function readRoll(form, mode, counterSlot) {
  const data = new FormData(form);
  return {
    mode, seed: crypto.getRandomValues(new Uint32Array(1))[0],
    alive: data.has('alive') ? Number(data.get('alive')) : 2,
    incoming: data.has('incoming') ? Number(data.get('incoming')) : 0,
    preSkill: data.has('pre-skill'), counterSlot: mode === 'defense' ? counterSlot : -1,
  };
}

/** @param {HTMLFormElement} form @param {Choice} previous @returns {Choice} */
export function readChoice(form, previous) {
  const data = new FormData(form);
  return {
    skill: data.has('skill'),
    slot: previous.slot,
    witchHeal: data.get('witch-effect') !== 'power',
    fortune: Number(data.get('fortune') ?? 0),
    alternate: data.get('target-face') === 'alternate',
    highest: [],
    seat: 0,
    targetAtTable: form.hasAttribute('data-table-target') ? true : undefined,
  };
}

const HIGHEST_HP_TARGET = 'ตีคนที่ HP สูงสุด · ถ้าเสมอ เลือกคนใดก็ได้ในกลุ่มที่เสมอ';
const FREE_TARGET = 'เลือกตีคู่ต่อสู้ 1 คนที่โต๊ะ';
const DICE_INFO_BUTTON = '<button type="button" id="dice-info" class="quiet-button dice-info" aria-label="คู่มือลูกเต๋า" aria-haspopup="dialog" aria-controls="dice-guide"><span aria-hidden="true">i</span></button>';

const PIPS = [[], [4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]];

/** @param {number} face */
function dieHTML(face) {
  const pips = PIPS[face];
  return `<span class="die" role="img" aria-label="ลูกเต๋าหน้า ${face}">
    ${Array.from({ length: 9 }, (_, index) => `<i ${pips.includes(index) ? 'class="pip"' : ''} aria-hidden="true"></i>`).join('')}
  </span>`;
}

/** @param {import('./battle.js').Dice} faces @param {string} [label] */
function dicePair(faces, label = '') {
  return `<span class="dice-pair"${label ? ` aria-label="${label}"` : ''}>${faces.map(dieHTML).join('')}</span>`;
}

/** @param {ReturnType<typeof rolledDrop>} drop @param {'preview'|'received'|'full'|'knocked-out'} state */
function lootHTML(drop, state = 'preview') {
  if (!drop) return '';
  const item = itemsById.get(drop.itemId);
  if (!item) return '';
  const source = drop.blessed ? 'Golden Blessing' : 'เต๋าธรรมชาติเบิ้ล';
  const label = `${source} ${drop.face}–${drop.face}`;
  const detail = state === 'received' ? 'ได้รับแล้ว' : state === 'full' ? 'ไม่ได้รับ · ไอเทมเต็ม'
    : state === 'knocked-out' ? 'ไม่ได้รับ · HP เหลือ 0' : 'รับเมื่อจบรอบ รอด และมีที่ว่าง';
  return `<div class="roll-loot" data-loot="${state}">
    <span class="roll-loot-icon" aria-hidden="true">${item.icon}</span>
    <div><p>${label}</p><strong>${item.name}</strong><small>${detail}</small></div>
  </div>`;
}

/** @typedef {ReturnType<typeof getRole>} Role */
/** @typedef {import('./battle.js').Dice} Dice */

/** @param {Roll} roll @param {Role} role @param {number} fortune @param {Dice} shown
 * @param {{ loot?: 'preview' | ReturnType<typeof applyBattle>['loot'], reroll?: Dice|null }} [options]
 */
function rollOutcomeHTML(roll, role, fortune, shown, { loot = 'preview', reroll = null } = {}) {
  const { natural } = revealRoll(roll, role, fortune);
  const changed = natural.some((face, index) => face !== shown[index]);
  const drop = rolledDrop(roll, role, fortune);
  const original = changed ? `<p class="battle-note">ผลทอยจริง ${natural.join('–')}</p>` : '';
  let notice = '';
  if (!drop && shown[0] === shown[1]) {
    if (roll.counterSlot >= 0) notice = 'ไม่ได้ไอเทม · การตีสวนไม่มีไอเทมดรอป';
    else if (changed) notice = `ไม่ได้ไอเทม · เลขเบิ้ลเกิดจาก ${role.skillName}`;
  }
  if (reroll && reroll[0] === reroll[1]) notice = 'เลขเบิ้ลจาก Lucky Dice ไม่มีรางวัลเพิ่ม';
  const reward = loot ? lootHTML(drop, loot) : '';
  if (!original && !notice && !reward) return '';
  return `<div class="roll-outcome">${original}${notice ? `<p class="battle-note">${notice}</p>` : ''}${reward}</div>`;
}

/** @param {Roll['mode']} mode */
export function diceGuideHTML(mode) {
  const targets = TARGET_LABELS.slice(1).map((label, index) => {
    const face = index + 1;
    let rule = label;
    if (face === 3) rule = HIGHEST_HP_TARGET;
    else if (face === 5) rule = `${label} · แบ่ง ATK ปัดขึ้นต่อคน`;
    else if (face === 6) rule = FREE_TARGET;
    return `<tr><th scope="row">${face}</th><td>${rule}</td></tr>`;
  }).join('');
  const points = ATTACK_POINTS.map((attack, index) =>
    `<tr><th scope="row">${index + 2}</th><td>${attack}</td><td>${DEFENSE_POINTS[index]}</td></tr>`).join('');
  const items = ITEMS.map((item, index) =>
    `<tr><th scope="row">${index + 1}–${index + 1}</th><td><span aria-hidden="true">${item.icon}</span> ${item.name}</td></tr>`).join('');

  return `<details${mode === 'attack' ? ' open' : ''}>
    <summary>เต๋าเป้าหมาย</summary>
    <p>ลูกสีครีมกำหนดเป้าหมายตอน Attack นับเฉพาะผู้เล่นที่ยังรอด</p>
    <table><caption class="sr-only">ผลของเต๋าเป้าหมาย</caption>
      <thead><tr><th scope="col">หน้า</th><th scope="col">เป้าหมาย</th></tr></thead><tbody>${targets}</tbody>
    </table>
  </details>
  <details${mode === 'defense' ? ' open' : ''}>
    <summary>แต้มโจมตีและป้องกัน</summary>
    <p>บวกแต้มลูกสีครีมกับลูกสีฟ้า แล้วเทียบเป็นค่า Base ATK หรือ Base DEF</p>
    <table><caption class="sr-only">Base ATK และ Base DEF ตามแต้มรวม</caption>
      <thead><tr><th scope="col">แต้มรวม</th><th scope="col">Base ATK</th><th scope="col">Base DEF</th></tr></thead><tbody>${points}</tbody>
    </table>
  </details>
  <details>
    <summary>เต๋าเบิ้ลและไอเทม</summary>
    <p>นับเลขเบิ้ลจากผลทอยจริง รับไอเทมเมื่อจบรอบ ถ้ารอดและคลังมีที่ว่าง</p>
    <p>Golden Blessing ใช้เลขเบิ้ลที่เลือก ผลทอยใหม่จาก Lucky Dice และการตีสวนไม่มีรางวัลดรอป</p>
    <table><caption class="sr-only">ไอเทมตามเลขเบิ้ล</caption>
      <thead><tr><th scope="col">เลขเบิ้ล</th><th scope="col">ไอเทม</th></tr></thead><tbody>${items}</tbody>
    </table>
  </details>`;
}

/** @param {number} seat @param {number} alive */
function targetDirection(seat, alive) {
  if (alive === 2) return 'คู่ต่อสู้คนสุดท้าย';
  const right = seat - 1;
  const left = alive - right;
  const direction = right <= left ? 'ขวา' : 'ซ้าย';
  const distance = Math.min(right, left);
  return distance === 1 ? `คนข้าง${direction}` : `คนที่ ${distance} ทาง${direction}`;
}

/** @param {Roll} roll @param {ReturnType<typeof getRole>} role @param {boolean} skill @param {Choice} choice @param {number[]} [chosen] */
export function attackTargetText(roll, role, skill, choice, chosen = []) {
  const target = targetOptions(roll, role, skill, choice);
  const seats = chosen.length ? chosen : target.fixed;
  if (seats.length) return `ตี${seats.map(seat => targetDirection(seat, roll.alive)).join(' และ ')}`;
  if (target.needsHighest) return HIGHEST_HP_TARGET;
  if (skill && role.id === 'nomad') return `${target.label} · เลือกตี 1 คน`;
  if (skill && role.id === 'sniper') {
    return `เลือกตี 1 คนจาก ${target.choose.map(seat => targetDirection(seat, roll.alive)).join(', ')}`;
  }
  return FREE_TARGET;
}

/** @param {Game} current */
function lastBattleHTML(current) {
  const index = [...current.undoStack].reverse().find(position => current.record.events[position].action.type === 'battle');
  if (index === undefined) return '';
  const action = current.record.events[index].action;
  if (action.type !== 'battle') return '';
  const role = getRole(current.record.roleId);
  const { result, loot } = applyBattle(current.transitions[index].before, role, action.battle);
  const outcome = action.battle.roll.mode === 'attack'
    ? `โจมตีล่าสุด <strong>${result.perTarget} ATK${result.targets.length > 1 ? ' ต่อคน' : ''}</strong> · ${attackTargetText(action.battle.roll, role, result.skill, action.battle.choice, result.targets)}`
    : `${action.battle.roll.counterSlot >= 0 ? 'ตีสวน' : `ป้องกันล่าสุด ${result.total} DEF`} <strong>เสีย ${current.transitions[index].before.hp - current.transitions[index].after.hp} HP</strong>${result.reflected ? ` · ส่งกลับ ${result.reflected} DMG` : ''}`;
  const metric = action.battle.roll.mode === 'attack' ? `${result.perTarget} ATK`
    : `${result.total} ${action.battle.roll.counterSlot >= 0 ? 'ATK สวนกลับ' : 'DEF'}`;
  return `<details class="last-roll"><summary>รอบก่อน · ${metric}</summary><p class="last-result">${outcome}</p>
    <div class="dice-preview">${dicePair(result.effective, 'ผลทอยรอบก่อน')}</div>
    ${result.itemDice ? `<div class="dice-preview reroll"><span>Lucky Dice</span>${dicePair(result.itemDice, 'ผลทอยใหม่')}</div>` : ''}
    ${rollOutcomeHTML(action.battle.roll, role, action.battle.choice.fortune, result.effective, { loot, reroll: result.itemDice })}</details>`;
}

/** @param {'alive'|'returned'} name @param {string} label @param {number} value @param {number} min @param {number} max */
function stepperHTML(name, label, value, min, max) {
  return `<div class="battle-field"><label for="battle-${name}">${label}</label>
    <div class="battle-stepper">
      <button type="button" class="quiet-button" data-step="-1" aria-label="ลด ${label}">−</button>
      <input id="battle-${name}" name="${name}" type="number" min="${min}" max="${max}" step="1" value="${value}" inputmode="numeric" required>
      <button type="button" class="quiet-button" data-step="1" aria-label="เพิ่ม ${label}">+</button>
    </div></div>`;
}

/** @param {Role} role @param {'pre-skill'|'skill'} name @param {number} rage @param {boolean} [checked] */
function skillHTML(role, name, rage, checked = false) {
  const missing = Math.max(0, role.skillCostCharges * RP_PER_CHARGE - rage);
  return `<label class="skill-card">
    <input id="battle-${name}" name="${name}" type="checkbox" ${missing ? 'disabled' : checked ? 'checked' : ''}>
    <span><strong>${role.skillName}</strong><small>${role.skillCostCharges} Charge${name === 'pre-skill' ? ' · ก่อนทอย' : ''}${missing ? ` · ขาด ${missing} RP` : ''}</small></span>
    <span class="skill-indicator" aria-hidden="true"></span>
  </label>`;
}

/** @param {Game} current @param {Roll['mode']} mode @param {number} selectedSlot */
function setupHTML(current, mode, selectedSlot) {
  const role = getRole(current.record.roleId);
  let alive = 2;
  for (let index = current.record.events.length - 1; index >= 0; index--) {
    const { action } = current.record.events[index];
    if (action.type === 'battle' && action.battle.roll.mode === 'attack') {
      alive = action.battle.roll.alive;
      break;
    }
  }
  if (!current.state.hp) return '<p class="battle-note">HP เหลือ 0 แก้ค่าที่บันทึกหรือจบเกมได้ด้านบน</p>';
  const counter = mode === 'defense' && current.state.inventory[selectedSlot] === 'counter-blade';
  return `<form id="roll-form" class="battle-form">
    ${mode === 'attack' ? `
      ${stepperHTML('alive', 'ผู้เล่นที่ยังรอด (รวมคุณ)', alive, 2, MAX_PLAYERS)}
      ${isPreRollSkill(role.id) ? skillHTML(role, 'pre-skill', current.state.rage) : ''}
    ` : `
      <label class="battle-field">ATK ที่ได้รับ <select id="battle-incoming" name="incoming" required>
        <option value="">เลือก ATK</option>
        ${Array.from({ length: MAX_ATTACK + 1 }, (_, value) => `<option value="${value}">${value} ATK</option>`).join('')}
      </select></label>
      ${counter ? '<p class="battle-item-selection">จะใช้รอบนี้ · Counter Blade <span class="battle-note">· รับ ATK เต็มแล้วตีสวน</span></p>'
        : current.state.inventory.includes('counter-blade') ? '<p class="battle-note">แตะ Counter Blade ในไอเทมก่อนทอยเพื่อตีสวน</p>' : ''}
    `}
    <button type="submit" class="primary-button battle-cta">${counter ? 'ทอยตีสวน' : 'ทอยเต๋า'} <span aria-hidden="true">→</span></button>
  </form>${lastBattleHTML(current)}`;
}

/** @param {Game} current @param {Roll} roll @param {Choice} choice */
function pickHTML(current, roll, choice) {
  const role = getRole(current.record.roleId);
  const preview = revealRoll(roll, role, choice.fortune);
  const attack = roll.mode === 'attack';
  const skill = roll.preSkill || choice.skill;
  const slots = availableItems(current.state, role, roll, skill);
  const target = attack ? targetOptions(roll, role, skill, choice) : null;
  const canChooseSkill = attack ? !isPreRollSkill(role.id) : role.id === 'engineer' && (choice.slot >= 0 || roll.counterSlot >= 0);
  const metric = attack || roll.counterSlot >= 0 ? 'Base ATK' : 'Base DEF';
  const [first, second] = preview.effective;
  return `<div id="roll-reveal" class="roll-reveal">
    <div class="dice-stage">${dicePair(preview.effective, 'ผลทอย')}
      <div class="roll-readout" tabindex="-1" id="roll-result" aria-label="ผลทอย ${first} และ ${second} ได้ ${preview.points} ${metric}">
        <span>${first} + ${second} = ${first + second} แต้ม</span>
        <strong>${preview.points} <small>${metric}</small></strong>
      </div>
      <span class="rolling-label" aria-hidden="true">กำลังทอย…</span>
      ${DICE_INFO_BUTTON}
    </div>
    ${rollOutcomeHTML(roll, role, choice.fortune, preview.effective)}
  </div>
    <form id="choice-form" class="battle-form"${target && !target.fixed.length ? ' data-table-target' : ''}>
      ${canChooseSkill ? skillHTML(role, 'skill', current.state.rage, choice.skill) : ''}
      ${attack && roll.preSkill && role.id === 'fortune-knight' ? `<label class="battle-field">เลือกผล Golden Blessing
        <select name="fortune">${fortuneFaces(roll).map((face, index) => `<option value="${index}" ${choice.fortune === index ? 'selected' : ''}>${face}–${face}</option>`).join('')}</select></label>` : ''}
      ${attack && skill && role.id === 'illusionist' ? `<label class="battle-field">กติกาเป้าหมาย
        <select name="target-face"><option value="original">เดิม (${preview.effective[0]})</option><option value="alternate" ${choice.alternate ? 'selected' : ''}>ตรงข้าม (${7 - preview.effective[0]})</option></select></label>` : ''}
      ${target ? `<div class="target-readout"><strong>${attackTargetText(roll, role, skill, choice)}</strong></div>`
        : `<p class="battle-note">รับ ${roll.incoming} ATK</p>`}
      ${roll.counterSlot >= 0 ? '<p class="battle-item-selection">จะใช้รอบนี้ · Counter Blade</p>'
        : choice.slot >= 0 ? `<p class="battle-item-selection">จะใช้รอบนี้ · ${itemsById.get(current.state.inventory[choice.slot] ?? '')?.name}</p>`
          : slots.length ? '<p class="battle-note">แตะไอเทมด้านล่างเพื่อใช้ในรอบนี้</p>' : ''}
      ${attack && skill && role.id === 'witch' && choice.slot >= 0 ? `<label class="battle-field">Enchantment
        <select name="witch-effect"><option value="heal">ฟื้น 3 HP</option><option value="power" ${choice.witchHeal ? '' : 'selected'}>ATK +2</option></select></label>` : ''}
    </form>`;
}

/** @param {Game} current @param {Roll['mode']} mode @param {Choice} draft */
export function battleHTML(current, mode, draft) {
  const pending = current.record.pending;
  const role = getRole(current.record.roleId);
  const showMode = pending?.roll.mode ?? mode;
  let body;
  if (!pending) {
    body = setupHTML(current, mode, draft.slot);
  } else if (!pending.choice) {
    body = pickHTML(current, pending.roll, draft);
  } else {
    const result = battleResult(current.state, role, pending.roll, pending.choice);
    body = `<div class="dice-preview">${dicePair(result.effective, 'ผลทอย')}${result.itemDice ? `<span>Lucky Dice →</span>${dicePair(result.itemDice, 'ผลทอยใหม่')}` : ''}${DICE_INFO_BUTTON}</div>
      ${rollOutcomeHTML(pending.roll, role, pending.choice.fortune, result.effective, { reroll: result.itemDice })}
      <div class="battle-result"><p>ประกาศผลให้คู่ต่อสู้</p><strong>${result.perTarget} ATK${result.targets.length === 2 ? ' ต่อคน' : ''}</strong>
        <span>${attackTargetText(pending.roll, role, result.skill, pending.choice, result.targets)}</span>${result.targets.length === 2 ? `<small>ATK รวม ${result.total} · แบ่งก่อนหัก DEF</small>` : ''}</div>
      <form id="finish-form" class="battle-form">
        ${stepperHTML('returned', 'DMG ที่ถูกสวนหรือสะท้อนรวม', 0, 0, Number.MAX_SAFE_INTEGER)}
        <button type="submit" class="primary-button battle-cta">บันทึกผลรอบนี้ <span aria-hidden="true">→</span></button>
      </form>`;
  }
  return `<section class="battle-panel" aria-label="การต่อสู้">
    <div class="battle-modes" role="group" aria-label="โหมดการต่อสู้">
      <button type="button" data-mode="attack" aria-pressed="${showMode === 'attack'}" ${pending ? 'disabled' : ''}>⚔ Attack</button>
      <button type="button" data-mode="defense" aria-pressed="${showMode === 'defense'}" ${pending ? 'disabled' : ''}>⛨ Defense</button>
    </div>
    ${body}
  </section>`;
}
