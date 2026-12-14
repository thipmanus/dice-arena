import balance from '../data/dice_arena_v20_0_balance.json' with { type: 'json' };
import { presentation } from './presentation.js';

export const RP_PER_CHARGE = balance.ragePointsPerCharge;
export const LEGACY_INVENTORY_SLOTS = balance.inventorySlots;
export const INVENTORY_SLOTS = 6;
export const DEFAULT_ROLE_ID = 'berserker';

export const ROLES = balance.roles.map(({ role: name, ...stats }) => {
  const id = name.toLowerCase().replaceAll(' ', '-');
  return { id, name, ...stats, ...presentation[id], portrait: `./assets/characters/${id}.webp` };
});
export const rolesById = new Map(ROLES.map(role => [role.id, role]));

/** @param {string} roleId */
export function getRole(roleId) {
  const role = rolesById.get(roleId);
  if (!role) throw new Error('Unknown Role');
  return role;
}

/** @param {string} condition */
export function refundConditionLabel(condition) {
  switch (condition) {
    case 'on_item_sacrifice': return 'เมื่อสังเวย Item';
    case 'on_attack_skill_with_item': return 'เมื่อใช้สกิลโจมตีร่วมกับ Item';
    case 'on_skill_use': return 'เมื่อใช้สกิล';
    default: return '';
  }
}

export const ITEMS = [
  { id: 'healing-potion', icon: '🧪', name: 'Healing Potion', effect: `โจมตี · ฟื้น ${balance.normalHealingPotionHP} HP` },
  { id: 'iron-shield', icon: '🛡️', name: 'Iron Shield', effect: 'ป้องกัน · DEF +2' },
  { id: 'counter-blade', icon: '🗡️', name: 'Counter Blade', effect: 'ป้องกัน · รับ ATK เต็มจำนวน แล้วทอย ATK สวนกลับ' },
  { id: 'lucky-dice', icon: '🎲', name: 'Lucky Dice', effect: 'โจมตีหรือป้องกัน · ทอยลูกเต๋าใหม่ทั้งสองลูก โดยคงเป้าหมายเดิม' },
  { id: 'power-blade', icon: '⚔️', name: 'Power Blade', effect: 'โจมตี · ATK +2' },
  { id: 'mirror-shield', icon: '🪞', name: 'Mirror Shield', effect: 'ป้องกัน · สะท้อน Damage หลังหัก DEF ทั้งหมด โดยผู้ใช้ไม่เสีย HP' },
];
export const itemsById = new Map(ITEMS.map(item => [item.id, item]));
export const STARTER_ITEMS = ITEMS.filter(item => item.id !== 'mirror-shield');
