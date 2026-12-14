import { applyBattle } from './battle.js';
import { attackTargetText } from './battle-screen.js';
import { getRole, itemsById } from './catalog.js';

const timeFormatter = new Intl.DateTimeFormat('th', { dateStyle: 'short', timeStyle: 'medium' });

/** @param {number} sequence @param {string} at @param {string} label @param {boolean} undone */
function historyEntry(sequence, at, label, undone) {
  const date = new Date(at);
  return { sequence, dateTime: date.toISOString(), time: timeFormatter.format(date), label, undone };
}

/** @param {string|null} id */
function itemName(id) {
  return id ? (itemsById.get(id)?.name ?? '') : 'ว่าง';
}

/** @param {import('./game.js').Game} current */
export function historyEntries(current) {
  const live = new Set(current.undoStack);
  const entries = current.record.events.map(({ at, action }, index) => {
    const { before, after } = current.transitions[index];
    let label;
    if (action.type === 'undo') {
      const previous = current.record.events[action.target].action;
      const targetLabel = previous.type === 'battle' ? 'ผลการต่อสู้'
        : previous.type === 'item' ? 'ไอเทม' : previous.type === 'counter' && previous.field === 'hp' ? 'HP' : 'Rage';
      label = `ย้อนรายการ · ${targetLabel}`;
    } else if (action.type === 'battle') {
      const role = getRole(current.record.roleId);
      const { result, loot: lootStatus } = applyBattle(before, role, action.battle);
      const change = before.hp === after.hp ? '' : ` · HP ${before.hp} → ${after.hp}`;
      const gear = result.item ? ` · ใช้ ${itemName(result.item)}` : '';
      const loot = lootStatus === 'received' ? ` · ได้ ${itemName(result.drop)}` : '';
      const response = result.reflected ? ` · ส่งกลับ ${result.reflected} DMG` : '';
      label = action.battle.roll.mode === 'attack'
        ? `Attack · ${result.perTarget} ATK · ${attackTargetText(action.battle.roll, role, result.skill, action.battle.choice, result.targets)}${change}${gear}${loot}`
        : `Defense · ${result.total} ${action.battle.roll.counterSlot >= 0 ? 'ATK' : 'DEF'}${change}${response}${gear}${loot}`;
    } else if (action.type === 'item') {
      label = action.itemId ? `เพิ่ม ${itemName(action.itemId)}` : `เอา ${itemName(before.inventory[action.slot])} ออก`;
    } else {
      label = `${action.field === 'hp' ? 'HP' : 'Rage'} · ${before[action.field]} → ${after[action.field]}`;
    }
    const undone = action.type !== 'undo' && !live.has(index);
    return historyEntry(index + 2, at, label, undone);
  }).reverse();
  entries.push(historyEntry(1, current.record.startedAt, `เริ่มเกม · ${itemName(current.record.starterItemId)}`, false));
  return entries;
}

/** @param {import('./game.js').Game} current */
export function formatHistory(current) {
  const role = getRole(current.record.roleId);
  const lines = historyEntries(current).map(({ sequence, time, label, undone }) =>
    `#${sequence} · ${time} · ${label}${undone ? ' · ย้อนแล้ว' : ''}`);
  return ['Dice Arena', `นักสู้ ${role.name}`, `เกม ${current.record.id}`, '', ...lines].join('\n');
}
