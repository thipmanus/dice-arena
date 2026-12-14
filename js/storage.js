import { DEFAULT_ROLE_ID, rolesById } from './catalog.js';
import { restoreGame } from './game.js';

export const DRAFT_KEY = 'dice-arena:draft:v1';
export const AUTH_KEY = 'dice-arena:auth:v1';
export const GAME_KEY = 'dice-arena:game:v1';
export const THEME_KEY = 'dice-arena:theme:v1';
const THEMES = new Set(['arena', 'dnd', 'dark', 'pastel']);

/** @param {Store} storage */
export function loadTheme(storage) {
  const saved = storage.getItem(THEME_KEY);
  return saved && THEMES.has(saved) ? saved : 'arena';
}

/** @param {Store} storage @param {string} theme */
export function saveTheme(storage, theme) {
  if (!THEMES.has(theme)) throw new Error('Unknown theme');
  storage.setItem(THEME_KEY, theme);
}

/** @typedef {Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>} Store */

/** @param {Store} storage */
export function loadDraft(storage) {
  const saved = storage.getItem(DRAFT_KEY);
  return saved && rolesById.has(saved) ? saved : DEFAULT_ROLE_ID;
}

/** @param {Store} storage @param {string} roleId */
export function saveDraft(storage, roleId) {
  if (!rolesById.has(roleId)) throw new Error('Invalid Draft Role');
  storage.setItem(DRAFT_KEY, roleId);
}

/** @param {Store} storage */
export function loadActiveGame(storage) {
  const raw = storage.getItem(GAME_KEY);
  return { raw, game: raw === null ? null : restoreGame(JSON.parse(raw)) };
}

/** @param {Store} storage @param {string|null} expected @param {import('./game.js').Game|null} game */
export function saveActiveGame(storage, expected, game) {
  if (storage.getItem(GAME_KEY) !== expected) throw new Error('Active Game changed in another tab');
  if (game === null) {
    storage.removeItem(GAME_KEY);
    return null;
  }
  const raw = JSON.stringify(game.record);
  storage.setItem(GAME_KEY, raw);
  return raw;
}
