import { isUnlocked, lockApp, rememberUnlock, verifyCode } from './auth.js';
import { getRole, INVENTORY_SLOTS, ITEMS, itemsById, refundConditionLabel, ROLES, RP_PER_CHARGE } from './catalog.js';
import { availableItems } from './battle.js';
import { battleHTML, diceGuideHTML, defaultChoice, readChoice, readRoll } from './battle-screen.js';
import { announceBattle, finishBattle, rollBattle, startGame, updateGame } from './game.js';
import { formatHistory, historyEntries } from './history.js';
import { AUTH_KEY, GAME_KEY, THEME_KEY, loadActiveGame, loadDraft, loadTheme, saveActiveGame, saveDraft, saveTheme } from './storage.js';
import { registerPWA } from './pwa.js';

/** @template {HTMLElement} T @param {string} id @param {{ new(): T }} type @returns {T} */
function element(id, type) {
  const node = document.getElementById(id);
  if (!(node instanceof type)) throw new Error(`Missing #${id}`);
  return node;
}

const selection = element('selection', HTMLElement);
const active = element('active', HTMLElement);
const recovery = element('recovery', HTMLElement);
const roster = element('roster', HTMLDivElement);
const portrait = element('portrait', HTMLImageElement);
const confirmRole = element('confirm-role', HTMLButtonElement);
const corruptButton = element('clear-corrupt', HTMLButtonElement);
const dialog = element('end-dialog', HTMLDialogElement);
const settingsDialog = element('settings-dialog', HTMLDialogElement);
const itemDialog = element('item-dialog', HTMLDialogElement);
const diceGuide = element('dice-guide', HTMLDialogElement);
const diceGuideContent = element('dice-guide-content', HTMLDivElement);
const itemEffect = element('item-effect', HTMLParagraphElement);
const themes = element('themes', HTMLFieldSetElement);
const status = element('app-status', HTMLParagraphElement);
const gate = element('gate', HTMLElement);
const code = element('access-code', HTMLInputElement);
const authStatus = element('auth-status', HTMLParagraphElement);
const unlock = element('unlock', HTMLButtonElement);
const lock = element('lock', HTMLButtonElement);
const showCode = element('show-code', HTMLButtonElement);
const PLACEHOLDER = './assets/characters/placeholder.webp';

/** @type {import('./game.js').Game|null} */
let game = null;
/** @type {string|null} */
let rawGame = null;
/** @type {string|null|undefined} */
let endExpected;
let draftRole = ROLES[0].id;
let pendingWrite = Promise.resolve();
let starting = false;
let readable = false;
let unlocked = false;
/** @type {import('./battle.js').Roll['mode']} */
let battleMode = 'attack';
let battleChoice = defaultChoice();

/** @param {HTMLImageElement} img */
function useFallback(img) {
  if (!img.src.endsWith('/placeholder.webp')) img.src = PLACEHOLDER;
}

portrait.addEventListener('error', () => useFallback(portrait));
roster.innerHTML = ROLES.map((role, index) => `
  <button type="button" class="fighter" data-role="${role.id}" aria-label="${role.name}" aria-pressed="false" tabindex="-1">
    <img src="${role.portrait}" alt="" width="64" height="64" decoding="async" ${index > 5 ? 'loading="lazy"' : ''}>
    <span>${role.name}</span>
  </button>`).join('');
for (const img of roster.querySelectorAll('img')) img.addEventListener('error', () => useFallback(img));
const rosterButtons = [...roster.querySelectorAll('button')];

/** @param {HTMLElement} button */
function revealRosterButton(button) {
  const card = button.getBoundingClientRect();
  const frame = roster.getBoundingClientRect();
  if (card.left < frame.left) roster.scrollBy({ left: card.left - frame.left - 4 });
  if (card.right > frame.right) roster.scrollBy({ left: card.right - frame.right + 4 });
}

/** @param {boolean} announce */
function renderSelection(announce) {
  const role = getRole(draftRole);
  const index = ROLES.indexOf(role);
  document.body.style.setProperty('--role-accent', role.accent);
  element('position', HTMLElement).textContent = `${String(index + 1).padStart(2, '0')} / ${ROLES.length}`;
  portrait.alt = role.name;
  portrait.style.objectPosition = '50% 20%';
  if (portrait.dataset.role !== role.id) {
    portrait.dataset.role = role.id;
    portrait.src = role.portrait;
  }
  element('role-name', HTMLHeadingElement).textContent = role.name;
  element('playstyle', HTMLParagraphElement).textContent = role.playstyle;
  element('skill-name', HTMLHeadingElement).textContent = role.skillName;
  element('skill-summary', HTMLParagraphElement).textContent = role.skillSummary;
  element('strength', HTMLElement).textContent = role.strength;
  element('weakness', HTMLElement).textContent = role.weakness;
  const refund = role.rageRefund ? `+${role.rageRefund}` : '0';
  const condition = refundConditionLabel(role.refundCondition);
  element('stats', HTMLDListElement).innerHTML = `
    <div><dt>HP สูงสุด</dt><dd><strong>${role.hp}</strong></dd></div>
    <div><dt>ใช้สกิล</dt><dd><strong>${role.skillCostCharges}</strong> <span>${role.skillCostCharges === 1 ? 'Charge' : 'Charges'}</span></dd></div>
    <div><dt>คืน Rage</dt><dd><strong>${refund}</strong> <span>RP</span>${condition ? `<small>${condition}</small>` : ''}</dd></div>`;
  for (const button of rosterButtons) {
    const selected = button.dataset.role === role.id;
    button.setAttribute('aria-pressed', String(selected));
    button.tabIndex = selected ? 0 : -1;
  }
  revealRosterButton(rosterButtons[index]);
  if (announce) element('selection-announcement', HTMLElement).textContent = `เลือก ${role.name}`;
}

roster.addEventListener('click', event => {
  if (!(event.target instanceof Element)) return;
  const button = event.target.closest('button');
  const roleId = button?.dataset.role;
  if (!roleId || roleId === draftRole) return;
  draftRole = roleId;
  status.textContent = '';
  try {
    saveDraft(localStorage, roleId);
  } catch {
    status.textContent = 'จำ Role ที่เลือกไว้สำหรับครั้งหน้าไม่ได้';
  }
  renderSelection(true);
});

roster.addEventListener('keydown', event => {
  if (!(event.target instanceof HTMLButtonElement)) return;
  const current = rosterButtons.indexOf(event.target);
  if (current < 0) return;
  let next;
  switch (event.key) {
    case 'ArrowLeft': next = Math.max(0, current - 1); break;
    case 'ArrowRight': next = Math.min(rosterButtons.length - 1, current + 1); break;
    case 'Home': next = 0; break;
    case 'End': next = rosterButtons.length - 1; break;
    default: return;
  }
  event.preventDefault();
  rosterButtons[current].tabIndex = -1;
  rosterButtons[next].tabIndex = 0;
  rosterButtons[next].focus({ preventScroll: true });
  revealRosterButton(rosterButtons[next]);
});

roster.addEventListener('focusout', event => {
  if (event.relatedTarget instanceof Node && roster.contains(event.relatedTarget)) return;
  for (const button of rosterButtons) button.tabIndex = button.dataset.role === draftRole ? 0 : -1;
});

/** @param {ReturnType<typeof historyEntries>[number]} entry */
function historyRowHTML({ sequence, dateTime, time, label, undone }) {
  return `
    <li>
      <div class="history-meta"><span class="history-sequence">#${sequence}</span><time datetime="${dateTime}">${time}</time></div>
      <p class="history-action"><strong>${label}</strong>${undone ? '<span class="history-undone">ย้อนแล้ว</span>' : ''}</p>
    </li>`;
}

/** @param {string} contents @param {string} name @param {string} type */
function downloadFile(contents, name, type) {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** @param {import('./game.js').Game} current */
async function copyHistory(current) {
  const text = formatHistory(current);
  let message = 'คัดลอกประวัติแล้ว';
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    downloadFile(text, `dice-arena-${current.record.id}.txt`, 'text/plain;charset=utf-8');
    message = 'ใช้คลิปบอร์ดไม่ได้ จึงดาวน์โหลดเป็นไฟล์ข้อความ';
  }
  if (game?.record.id === current.record.id) {
    element('history-status', HTMLParagraphElement).textContent = message;
  }
}

/** @param {'hp'|'rage'} field @param {number} value @param {number} limit @param {boolean} locked */
function counterHTML(field, value, limit, locked) {
  const label = field === 'hp' ? 'HP' : 'Rage';
  const unit = field === 'hp' ? `/ ${limit}` : 'RP';
  const extra = field === 'hp' ? '' : `<p class="counter-note">${Math.floor(value / RP_PER_CHARGE)} Charges</p>`;
  return `<section class="counter" aria-labelledby="${field}-title">
    <h2 id="${field}-title">${label}</h2>
    <div class="counter-controls">
      <button id="${field}-minus" class="quiet-button" type="button" data-field="${field}" data-delta="-1" aria-label="ลด ${label}" aria-disabled="${locked || value === 0}">−</button>
      <div class="counter-value" aria-live="polite"><strong>${value.toLocaleString('en')}</strong><span>${unit}</span></div>
      <button id="${field}-plus" class="quiet-button" type="button" data-field="${field}" data-delta="1" aria-label="เพิ่ม ${label}" aria-disabled="${locked || value >= limit}">+</button>
    </div>${extra}
  </section>`;
}

function animateLatestRoll() {
  const reveal = active.querySelector('#roll-reveal');
  const form = active.querySelector('#choice-form');
  const inventory = active.querySelector('.inventory');
  if (!(reveal instanceof HTMLElement && form instanceof HTMLElement && inventory instanceof HTMLElement)) return;

  const focusResult = () => {
    const result = reveal.querySelector('#roll-result');
    if (result instanceof HTMLElement && result.isConnected && (document.activeElement === document.body ||
        document.activeElement === active)) result.focus({ preventScroll: true });
  };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    focusResult();
    return;
  }
  reveal.dataset.rolling = '';
  reveal.setAttribute('aria-busy', 'true');
  form.inert = true;
  inventory.inert = true;
  void Promise.allSettled(reveal.getAnimations({ subtree: true }).map(animation => animation.finished)).then(() => {
    delete reveal.dataset.rolling;
    reveal.removeAttribute('aria-busy');
    form.inert = false;
    inventory.inert = false;
    focusResult();
  });
}

/** @param {import('./game.js').Game} current @param {boolean} animateRoll */
function renderActive(current, animateRoll = false) {
  const role = getRole(current.record.roleId);
  const previousFocus = active.contains(document.activeElement) ? document.activeElement?.id : '';
  const historyExpanded = active.querySelector('#history-older')?.hasAttribute('open');
  const previousLog = active.querySelector('#history-log');
  const previousScroll = previousLog?.scrollTop ?? 0;
  const previousHeight = previousLog?.scrollHeight ?? 0;
  const [latest, ...older] = historyEntries(current);
  const draftFields = ['alive', 'incoming', 'pre-skill', 'returned'].map(name =>
    /** @type {const} */ ([name, active.querySelector(`[name="${name}"]`)]));
  const pending = current.record.pending;
  const selectableSlots = pending && !pending.choice
    ? availableItems(current.state, role, pending.roll, pending.roll.preSkill || battleChoice.skill) : [];
  const canChooseCounter = !pending && battleMode === 'defense' && current.state.hp > 0;
  if (pending ? !selectableSlots.includes(battleChoice.slot)
    : !canChooseCounter || current.state.inventory[battleChoice.slot] !== 'counter-blade') {
    battleChoice.slot = -1;
  }
  const counterSlot = pending?.roll.counterSlot ?? -1;
  const selectedSlot = counterSlot >= 0 ? counterSlot : pending?.choice?.slot ?? battleChoice.slot;
  document.body.style.setProperty('--role-accent', role.accent);
  active.innerHTML = `
    <div class="active-heading">
      <img src="${role.portrait}" alt="" width="64" height="64">
      <div><h1 id="active-title" tabindex="-1">${role.name}</h1><p class="role-meta">${role.playstyle}</p></div>
      <button id="end-game" class="quiet-button" type="button">จบเกม</button>
    </div>
    <div class="game-layout">
      <div class="game-controls">
        <div class="counters">
          ${counterHTML('hp', current.state.hp, role.hp, Boolean(pending))}
          ${counterHTML('rage', current.state.rage, Number.MAX_SAFE_INTEGER, Boolean(pending))}
        </div>
        ${battleHTML(current, battleMode, battleChoice)}
        <p id="battle-status" class="status" role="alert"></p>
        <section class="inventory" aria-labelledby="inventory-title">
          <div class="section-heading">
            <h2 id="inventory-title">ไอเทม</h2>
            <span>${current.state.inventory.filter(Boolean).length} / ${INVENTORY_SLOTS} ชิ้น</span>
          </div>
          <div class="item-slots">
            ${ITEMS.map(item => {
              const count = current.state.inventory.filter(id => id === item.id).length;
              const usable = selectableSlots.some(slot => current.state.inventory[slot] === item.id);
              const selected = current.state.inventory[selectedSlot] === item.id;
              const preRollCounter = canChooseCounter && item.id === 'counter-blade' && count > 0;
              return `<button class="item-slot" type="button" id="item-${item.id}" data-item-type="${item.id}" data-owned="${count > 0}"
                ${pending ? `aria-disabled="${!usable}" aria-pressed="${selected}"`
                  : preRollCounter ? `aria-pressed="${selected}"` : 'aria-haspopup="dialog"'}
                aria-label="${item.name} ${count} ชิ้น">
                <span class="item-symbol" aria-hidden="true">${item.icon}</span>
                <span class="item-count" aria-hidden="true">${count}</span>
                <span class="item-name">${item.name}</span>
                ${selected ? `<span class="item-selected" aria-hidden="true">✓ ${pending?.choice ? 'ยืนยันแล้ว' : 'เลือกใช้แล้ว'}</span>` : ''}
              </button>`;
            }).join('')}
          </div>
          ${pending && !pending.choice ? `<button id="confirm-battle" type="submit" form="choice-form" class="primary-button battle-cta inventory-cta">
            ${pending.roll.mode === 'attack' ? 'คำนวณการโจมตี' : 'ยืนยันการป้องกัน'} <span aria-hidden="true">→</span>
          </button>` : ''}
        </section>
      </div>
      <section class="history" aria-labelledby="history-title">
        <header class="section-heading">
          <h2 id="history-title">ประวัติการเล่น</h2>
          <button id="undo" class="quiet-button" type="button" aria-disabled="${Boolean(pending) || !current.undoStack.length}">
            <span aria-hidden="true">↶</span> ย้อนล่าสุด
          </button>
        </header>
        <ol id="history-latest" class="history-latest" start="${latest.sequence}" aria-label="รายการล่าสุด">${historyRowHTML(latest)}</ol>
        ${older.length ? `<details id="history-older" class="history-disclosure" ${historyExpanded ? 'open' : ''}>
          <summary id="history-toggle">ประวัติก่อนหน้า <span>(${older.length})</span></summary>
          <ol id="history-log" class="history-log" reversed tabindex="0" aria-label="รายการก่อนหน้าจากล่าสุด">${older.map(historyRowHTML).join('')}</ol>
        </details>` : ''}
        <div class="history-actions">
          <button id="copy-history" class="quiet-button" type="button">คัดลอกประวัติ</button>
          <button id="export-history" class="quiet-button" type="button">Export JSON</button>
        </div>
        <p id="history-status" class="history-status" role="status"></p>
      </section>
    </div>`;
  if (historyExpanded && previousScroll > 0) {
    const log = element('history-log', HTMLOListElement);
    log.scrollTop = previousScroll + log.scrollHeight - previousHeight;
  }
  for (const [name, previous] of draftFields) {
    const field = active.querySelector(`[name="${name}"]`);
    if (field instanceof HTMLInputElement && previous instanceof HTMLInputElement) {
      if (field.type === 'checkbox') field.checked = !field.disabled && previous.checked;
      else field.value = previous.value;
    } else if (field instanceof HTMLSelectElement && previous instanceof HTMLSelectElement) {
      field.value = previous.value;
    }
  }
  const img = active.querySelector('img');
  if (img) img.addEventListener('error', () => useFallback(img));
  if (itemDialog.open && (pending || itemDialog.dataset.gameId !== current.record.id)) itemDialog.close();
  if (previousFocus) document.getElementById(previousFocus)?.focus({ preventScroll: true });
  if (animateRoll) animateLatestRoll();
}

function renderRoute() {
  selection.hidden = !readable || Boolean(game);
  active.hidden = !game;
  recovery.hidden = readable;
  if (!readable) corruptButton.hidden = rawGame === null;
  if (game) renderActive(game);
  else active.replaceChildren();
  if (!game && itemDialog.open) itemDialog.close();
  if (!game && diceGuide.open) diceGuide.close();
  if (readable && !game) renderSelection(false);
}

function refresh() {
  if (!unlocked) return;
  status.textContent = '';
  try {
    rawGame = localStorage.getItem(GAME_KEY);
    const stored = loadActiveGame(localStorage);
    game = stored.game;
    rawGame = stored.raw;
    draftRole = loadDraft(localStorage);
    readable = true;
  } catch {
    readable = false;
    game = null;
    status.textContent = 'ตรวจสอบสิทธิ์จัดเก็บข้อมูลของเบราว์เซอร์แล้วลองอีกครั้ง';
  }
  renderRoute();
}

/** @param {() => void} action */
function queueWrite(action) {
  pendingWrite = pendingWrite.then(async () => {
    if (!unlocked) return;
    status.textContent = '';
    try {
      const authorized = () => {
        if (isUnlocked(localStorage)) action();
      };
      if (navigator.locks) await navigator.locks.request(GAME_KEY, authorized);
      else authorized();
    } catch (error) {
      let changed = false;
      try { changed = localStorage.getItem(GAME_KEY) !== rawGame; } catch { /* Keep the current UI on an unreadable store. */ }
      if (changed) refresh();
      status.textContent = changed ? 'เกมเปลี่ยนจากอีกแท็บ ระบบโหลดข้อมูลล่าสุดแล้ว' : 'บันทึกไม่สำเร็จ ลองอีกครั้ง';
      if (!changed && game) renderActive(game);
      console.warn('Dice Arena could not save', error);
    }
  });
  return pendingWrite;
}

confirmRole.addEventListener('click', () => {
  if (!readable || game || starting) return;
  starting = true;
  const roleId = draftRole;
  void queueWrite(() => {
    if (localStorage.getItem(GAME_KEY) !== null) {
      refresh();
      return;
    }
    const next = startGame(roleId, crypto.randomUUID(), new Date().toISOString(), Math.random());
    rawGame = saveActiveGame(localStorage, null, next);
    game = next;
    battleMode = 'attack';
    battleChoice = defaultChoice();
    renderRoute();
    window.scrollTo(0, 0);
    element('active-title', HTMLHeadingElement).focus({ preventScroll: true });
  }).finally(() => { starting = false; });
});

/** @param {import('./game.js').Change | { type: 'undo' }} action */
function changeGame(action) {
  const gameId = game?.record.id;
  if (!gameId) return;
  void queueWrite(() => {
    const current = game;
    if (!current || current.record.id !== gameId) return;
    const next = updateGame(current, action, new Date().toISOString());
    if (next === current) return;
    rawGame = saveActiveGame(localStorage, rawGame, next);
    game = next;
    renderActive(next);
  });
}

active.addEventListener('click', event => {
  if (!(event.target instanceof Element)) return;
  const button = event.target.closest('button');
  if (!button || button.getAttribute('aria-disabled') === 'true') return;
  if (button.dataset.step) {
    const input = button.closest('.battle-stepper')?.querySelector('input');
    if (input instanceof HTMLInputElement) input.stepUp(Number(button.dataset.step));
    return;
  }
  if (button.id === 'dice-info' && game?.record.pending) {
    diceGuideContent.innerHTML = diceGuideHTML(game.record.pending.roll.mode);
    diceGuide.showModal();
  } else if (button.id === 'end-game') {
    endExpected = rawGame;
    element('end-title', HTMLHeadingElement).textContent = 'จบเกมนี้?';
    dialog.showModal();
  } else if ((button.dataset.mode === 'attack' || button.dataset.mode === 'defense') && game && !game.record.pending) {
    if (battleMode !== button.dataset.mode) battleChoice = defaultChoice();
    battleMode = button.dataset.mode;
    renderActive(game);
    const selectedMode = active.querySelector(`button[data-mode="${battleMode}"]`);
    if (selectedMode instanceof HTMLButtonElement) selectedMode.focus();
  } else if (game && button.dataset.itemType) {
    const itemId = button.dataset.itemType;
    const pending = game.record.pending;
    if (pending) {
      if (pending.choice) return;
      const slots = availableItems(game.state, getRole(game.record.roleId), pending.roll, pending.roll.preSkill || battleChoice.skill);
      const slot = slots.find(index => game?.state.inventory[index] === itemId);
      if (slot === undefined) return;
      battleChoice.slot = battleChoice.slot === slot ? -1 : slot;
      if (pending.roll.mode === 'defense' && battleChoice.slot < 0 && pending.roll.counterSlot < 0) battleChoice.skill = false;
      renderActive(game);
      return;
    }
    if (battleMode === 'defense' && game.state.hp > 0 && itemId === 'counter-blade') {
      const slot = game.state.inventory.indexOf(itemId);
      if (slot >= 0) {
        battleChoice.slot = battleChoice.slot === slot ? -1 : slot;
        renderActive(game);
        return;
      }
    }
    const item = itemsById.get(itemId);
    if (!item) return;
    element('item-title', HTMLHeadingElement).textContent = item.name;
    itemEffect.textContent = item.effect;
    itemDialog.dataset.gameId = game.record.id;
    itemDialog.showModal();
  } else if (button.id === 'undo') {
    changeGame({ type: 'undo' });
  } else if (button.id === 'copy-history' && game) {
    void copyHistory(game);
  } else if (button.id === 'export-history' && game) {
    downloadFile(JSON.stringify(game.record, null, 2), `dice-arena-${game.record.id}.json`, 'application/json');
  } else {
    const { field, delta } = button.dataset;
    if ((field === 'hp' || field === 'rage') && (delta === '-1' || delta === '1')) {
      changeGame({ type: 'counter', field, delta: delta === '-1' ? -1 : 1 });
    }
  }
});

/** @param {GameTransform} transform @param {boolean} animateRoll */
function changeBattle(transform, animateRoll = false) {
  const gameId = game?.record.id;
  const pending = JSON.stringify(game?.record.pending);
  if (!gameId) return;
  void queueWrite(() => {
    const current = game;
    if (!current || current.record.id !== gameId || JSON.stringify(current.record.pending) !== pending) return;
    const next = transform(current);
    if (next === current) return;
    rawGame = saveActiveGame(localStorage, rawGame, next);
    game = next;
    renderActive(next, animateRoll);
  });
}

/** @typedef {(current: import('./game.js').Game) => import('./game.js').Game} GameTransform */

active.addEventListener('change', event => {
  if (!(event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) ||
      !game?.record.pending || event.target.form?.id !== 'choice-form') return;
  battleChoice = readChoice(event.target.form, battleChoice);
  if (['skill', 'fortune', 'target-face'].includes(event.target.name)) {
    renderActive(game);
    const control = active.querySelector(`[name="${event.target.name}"]`);
    if (control instanceof HTMLElement) control.focus({ preventScroll: true });
  }
});

active.addEventListener('submit', event => {
  if (!(event.target instanceof HTMLFormElement) || !game) return;
  const form = event.target;
  const at = new Date().toISOString();
  event.preventDefault();
  try {
    if (form.id === 'roll-form' && !game.record.pending) {
      const roll = readRoll(form, battleMode, battleChoice.slot);
      rollBattle(game, roll);
      battleChoice = defaultChoice();
      changeBattle(current => rollBattle(current, roll), true);
    } else if (form.id === 'choice-form' && game.record.pending && !game.record.pending.choice) {
      const choice = readChoice(form, battleChoice);
      const trial = announceBattle(game, choice);
      const defense = trial.record.pending?.roll.mode === 'defense';
      changeBattle(current => {
        const next = announceBattle(current, choice);
        return defense ? finishBattle(next, 0, at) : next;
      });
    } else if (form.id === 'finish-form' && game.record.pending?.choice) {
      const returned = Number(new FormData(form).get('returned'));
      finishBattle(game, returned, at);
      changeBattle(current => finishBattle(current, returned, at));
    }
  } catch {
    element('battle-status', HTMLParagraphElement).textContent = 'ตรวจข้อมูลการต่อสู้แล้วลองอีกครั้ง';
  }
});

corruptButton.addEventListener('click', () => {
  endExpected = rawGame;
  element('end-title', HTMLHeadingElement).textContent = 'ลบเกมที่เปิดไม่ได้?';
  dialog.showModal();
});

dialog.addEventListener('close', () => {
  const expected = endExpected;
  endExpected = undefined;
  if (dialog.returnValue !== 'end' || expected === undefined) return;
  dialog.returnValue = '';
  void queueWrite(() => {
    if (localStorage.getItem(GAME_KEY) !== expected) {
      refresh();
      status.textContent = 'เกมเปลี่ยนจากอีกแท็บ ระบบโหลดข้อมูลล่าสุดแล้ว';
      return;
    }
    rawGame = saveActiveGame(localStorage, expected, null);
    refresh();
    window.scrollTo(0, 0);
    element('selection-title', HTMLHeadingElement).focus({ preventScroll: true });
  });
});

/** @param {boolean} visible */
function toggleVisibility(visible) {
  code.type = visible ? 'text' : 'password';
  showCode.textContent = visible ? 'ซ่อน' : 'แสดง';
  showCode.setAttribute('aria-pressed', String(visible));
}

/** @param {boolean} moveFocus */
function syncAccess(moveFocus) {
  try {
    unlocked = isUnlocked(localStorage);
  } catch {
    unlocked = false;
  }
  gate.hidden = unlocked;
  lock.hidden = !unlocked;
  if (unlocked) {
    refresh();
    if (moveFocus && readable) element(game ? 'active-title' : 'selection-title', HTMLHeadingElement).focus();
    return;
  }
  if (dialog.open) dialog.close('cancel');
  if (itemDialog.open) itemDialog.close();
  if (diceGuide.open) diceGuide.close();
  code.value = '';
  code.removeAttribute('aria-invalid');
  toggleVisibility(false);
  selection.hidden = true;
  recovery.hidden = true;
  active.hidden = true;
  active.replaceChildren();
  status.textContent = '';
  game = null;
  rawGame = null;
  if (moveFocus) code.focus();
}

showCode.addEventListener('click', () => toggleVisibility(code.type === 'password'));
code.addEventListener('input', () => {
  authStatus.textContent = '';
  code.removeAttribute('aria-invalid');
});
element('unlock-form', HTMLFormElement).addEventListener('submit', async event => {
  event.preventDefault();
  if (unlock.disabled) return;
  unlock.disabled = true;
  try {
    if (!await verifyCode(code.value)) {
      authStatus.textContent = 'รหัสเข้าแอปไม่ถูกต้อง';
      code.setAttribute('aria-invalid', 'true');
      code.focus();
      return;
    }
    try {
      rememberUnlock(localStorage);
    } catch {
      authStatus.textContent = 'บันทึกการปลดล็อกไม่ได้ ตรวจสิทธิ์จัดเก็บข้อมูลแล้วลองใหม่';
      return;
    }
    authStatus.textContent = '';
    code.value = '';
    toggleVisibility(false);
    syncAccess(true);
  } catch {
    authStatus.textContent = 'ตรวจรหัสไม่ได้ เปิดแอปผ่าน HTTPS หรือ localhost';
  } finally {
    unlock.disabled = false;
  }
});

lock.addEventListener('click', () => {
  try {
    lockApp(localStorage);
    if (settingsDialog.open) settingsDialog.close();
    authStatus.textContent = '';
    syncAccess(true);
  } catch {
    status.textContent = 'ล็อกแอปไม่สำเร็จ ลองอีกครั้ง';
  }
});

function syncTheme() {
  let theme = 'arena';
  try { theme = loadTheme(localStorage); } catch { /* Use the default when storage is unavailable. */ }
  document.documentElement.dataset.theme = theme;
  for (const input of themes.querySelectorAll('input')) input.checked = input.value === theme;
  const themeColor = getComputedStyle(document.documentElement).getPropertyValue('--background').trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', themeColor);
}

const themeStatus = element('theme-status', HTMLParagraphElement);
element('settings', HTMLButtonElement).addEventListener('click', () => {
  themeStatus.textContent = '';
  settingsDialog.showModal();
});
themes.addEventListener('change', event => {
  if (!(event.target instanceof HTMLInputElement)) return;
  try {
    saveTheme(localStorage, event.target.value);
    themeStatus.textContent = '';
  } catch {
    themeStatus.textContent = 'บันทึกธีมไม่สำเร็จ';
  }
  syncTheme();
});
element('retry', HTMLButtonElement).addEventListener('click', refresh);
window.addEventListener('storage', event => {
  if (event.key === THEME_KEY || event.key === null) syncTheme();
  if (event.key === AUTH_KEY || event.key === null) syncAccess(unlocked);
  else if (event.key === GAME_KEY && unlocked) refresh();
});
syncTheme();
syncAccess(false);

registerPWA(element('offline-status', HTMLElement), element('update', HTMLButtonElement));
