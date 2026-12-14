import { applyBattle, battleResult, validateRoll } from './battle.js';
import { getRole, INVENTORY_SLOTS, itemsById, LEGACY_INVENTORY_SLOTS, STARTER_ITEMS } from './catalog.js';

/** @typedef {{ hp: number, rage: number, inventory: (string|null)[] }} Snapshot */
/** @typedef {{ type: 'counter', field: 'hp'|'rage', delta: -1|1 } | { type: 'item', slot: number, itemId: string|null } | { type: 'battle', battle: import('./battle.js').Battle }} Change */
/** @typedef {{ roll: import('./battle.js').Roll, choice: import('./battle.js').Choice|null }} PendingBattle */
/** @typedef {Change | { type: 'undo', target: number }} Action */
/** @typedef {{ at: string, action: Action }} Entry */
/** @typedef {{ schemaVersion: 1, id: string, roleId: string, startedAt: string, starterItemId: string, events: Entry[], inventoryExpandedAt?: number, pending?: PendingBattle }} GameRecord */
/** @typedef {{ before: Snapshot, after: Snapshot }} Transition */
/** @typedef {{ record: GameRecord, state: Snapshot, transitions: Transition[], undoStack: number[] }} Game */

/** @param {number} sample */
export function starterItemFor(sample) {
  if (!Number.isFinite(sample) || sample < 0 || sample >= 1) throw new Error('Invalid random sample');
  return STARTER_ITEMS[Math.floor(sample * STARTER_ITEMS.length)].id;
}

/** @param {string} roleId @param {string} id @param {string} timestamp @param {number} sample */
export function startGame(roleId, id, timestamp, sample) {
  return restoreGame({
    schemaVersion: 1, id, roleId, startedAt: timestamp, starterItemId: starterItemFor(sample), events: [], inventoryExpandedAt: 0,
  });
}

/** @param {Snapshot} state @param {Change} action @param {ReturnType<typeof getRole>} role @returns {Snapshot} */
function applyChange(state, action, role) {
  if (action.type === 'battle') return applyBattle(state, role, action.battle).state;
  if (action.type === 'counter') {
    if ((action.field !== 'hp' && action.field !== 'rage') || (action.delta !== -1 && action.delta !== 1)) {
      throw new Error('Invalid counter change');
    }
    const maximum = action.field === 'hp' ? role.hp : Number.MAX_SAFE_INTEGER;
    const next = Math.max(0, Math.min(maximum, state[action.field] + action.delta));
    return next === state[action.field] ? state : { ...state, [action.field]: next };
  }
  if (action.type !== 'item' || !Number.isInteger(action.slot) || action.slot < 0 || action.slot >= state.inventory.length ||
      (action.itemId !== null && !itemsById.has(action.itemId))) throw new Error('Invalid inventory change');
  if (state.inventory[action.slot] === action.itemId) return state;
  const inventory = state.inventory.slice();
  inventory[action.slot] = action.itemId;
  return { ...state, inventory };
}

/** @param {string} value */
function isTimestamp(value) {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

/** @param {Snapshot} state @returns {Snapshot} */
function expandInventory(state) {
  if (state.inventory.length === INVENTORY_SLOTS) return state;
  return { ...state, inventory: Array.from({ length: INVENTORY_SLOTS }, (_, slot) => state.inventory[slot] ?? null) };
}

/** @param {GameRecord} record @returns {Game} */
export function restoreGame(record) {
  if (!record || record.schemaVersion !== 1 || typeof record.id !== 'string' || !record.id ||
      !isTimestamp(record.startedAt) || !Array.isArray(record.events)) throw new Error('Invalid game record');
  const role = getRole(record.roleId);
  if (!STARTER_ITEMS.some(item => item.id === record.starterItemId)) throw new Error('Invalid Starter Item');
  // Replay old actions at their original capacity so historical loot outcomes stay intact.
  const inventoryExpandedAt = record.inventoryExpandedAt ?? record.events.length;
  if (!Number.isInteger(inventoryExpandedAt) || inventoryExpandedAt < 0 || inventoryExpandedAt > record.events.length) {
    throw new Error('Invalid inventory expansion');
  }

  /** @type {Snapshot} */
  let state = { hp: role.hp, rage: 0, inventory: Array.from({ length: LEGACY_INVENTORY_SLOTS }, (_, slot) => slot === 0 ? record.starterItemId : null) };
  /** @type {Transition[]} */
  const transitions = [];
  /** @type {number[]} */
  const undoStack = [];
  for (const [index, entry] of record.events.entries()) {
    if (!entry || !entry.action || !isTimestamp(entry.at)) throw new Error('Invalid history entry');
    const { action } = entry;
    if (index === inventoryExpandedAt) state = expandInventory(state);
    const before = state;
    if (action.type === 'undo') {
      if (undoStack.length === 0 || action.target !== undoStack.pop()) throw new Error('Invalid Undo');
      state = transitions[action.target].before;
      if (index >= inventoryExpandedAt) state = expandInventory(state);
    } else {
      state = applyChange(state, action, role);
      if (state === before) throw new Error('History entry has no effect');
      undoStack.push(index);
    }
    transitions.push({ before, after: state });
  }
  state = expandInventory(state);
  if (record.pending !== undefined) {
    validateRoll(state, role, record.pending.roll);
    if (record.pending.choice !== null) battleResult(state, role, record.pending.roll, record.pending.choice);
  }
  return { record, state, transitions, undoStack };
}

/** @param {Game} game @param {Change | { type: 'undo' }} request @param {string} at */
export function updateGame(game, request, at) {
  const pending = game.record.pending;
  if (request.type === 'battle') {
    if (!pending?.choice || request.battle.roll !== pending.roll || request.battle.choice !== pending.choice) return game;
  } else if (pending) {
    return game;
  }
  /** @type {Action} */
  let action;
  if (request.type === 'undo') {
    const target = game.undoStack.at(-1);
    if (target === undefined) return game;
    action = { type: 'undo', target };
  } else {
    const next = applyChange(game.state, request, getRole(game.record.roleId));
    if (next === game.state) return game;
    action = request;
  }
  return restoreGame({
    ...game.record, pending: undefined,
    inventoryExpandedAt: game.record.inventoryExpandedAt ?? game.record.events.length,
    events: [...game.record.events, { at, action }],
  });
}

/** @param {Game} game @param {import('./battle.js').Roll} roll */
export function rollBattle(game, roll) {
  if (game.record.pending) return game;
  validateRoll(game.state, getRole(game.record.roleId), roll);
  return { ...game, record: { ...game.record, pending: { roll, choice: null } } };
}

/** @param {Game} game @param {import('./battle.js').Choice} choice */
export function announceBattle(game, choice) {
  const pending = game.record.pending;
  if (!pending || pending.choice) return game;
  battleResult(game.state, getRole(game.record.roleId), pending.roll, choice);
  return { ...game, record: { ...game.record, pending: { roll: pending.roll, choice } } };
}

/** @param {Game} game @param {number} returned @param {string} at */
export function finishBattle(game, returned, at) {
  const pending = game.record.pending;
  if (!pending?.choice) return game;
  return updateGame(game, { type: 'battle', battle: { roll: pending.roll, choice: pending.choice, returned } }, at);
}
