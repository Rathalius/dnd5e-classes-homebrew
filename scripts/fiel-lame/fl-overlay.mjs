/**
 * Overlay flottant hors-menu (style Devil May Cry) affichant en permanence la Note de Style (D → SSS)
 * sur l'écran Foundry VTT sans cadre de fenêtre. Déplaçable à la souris, clic gauche = HUD Style,
 * clic droit = HUD Devil Trigger.
 */

import { STYLE_RANKS } from "./fl-engine.mjs";
import { hasFielLameClass, getOrInitFielLameState, MODULE_ID, FL_FLAG_KEY } from "./fl-state.mjs";

const OVERLAY_ID = "fl-style-overlay";
const POS_STORAGE_KEY = "dnd5e-classes-homebrew.flOverlayPos";

let currentActorId = null;
let lastRenderedRank = null;

function getOverlayEl() {
  return document.getElementById(OVERLAY_ID);
}

function makeDraggable(el) {
  let dragging = false;
  let moved = false;
  let startX = 0;
  let startY = 0;
  let origLeft = 0;
  let origTop = 0;

  el.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || e.target.closest(".fl-ov-close")) return;
    dragging = true;
    moved = false;
    const rect = el.getBoundingClientRect();
    startX = e.clientX;
    startY = e.clientY;
    origLeft = rect.left;
    origTop = rect.top;
    el.setPointerCapture(e.pointerId);
  });

  el.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) moved = true;
    if (!moved) return;
    const left = Math.max(8, Math.min(window.innerWidth - 120, origLeft + dx));
    const top = Math.max(8, Math.min(window.innerHeight - 120, origTop + dy));
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
    el.style.right = "auto";
  });

  el.addEventListener("pointerup", (e) => {
    if (!dragging) return;
    dragging = false;
    el.releasePointerCapture(e.pointerId);
    if (moved) {
      el.dataset.justDragged = "1";
      setTimeout(() => delete el.dataset.justDragged, 50);
      try {
        localStorage.setItem(POS_STORAGE_KEY, JSON.stringify({ left: el.style.left, top: el.style.top }));
      } catch { /* ignore */ }
    }
  });
}

function ensureOverlayElement() {
  let el = getOverlayEl();
  if (el) return el;

  el = document.createElement("div");
  el.id = OVERLAY_ID;
  el.className = "fl-style-overlay";
  el.title = "Clic gauche : HUD Style • Clic droit : HUD Devil Trigger • Glisser : déplacer";

  try {
    const saved = JSON.parse(localStorage.getItem(POS_STORAGE_KEY) || "null");
    if (saved?.left && saved?.top) {
      el.style.left = saved.left;
      el.style.top = saved.top;
      el.style.right = "auto";
    }
  } catch { /* ignore */ }

  el.addEventListener("click", (e) => {
    if (e.target.closest(".fl-ov-close")) {
      hideStyleOverlay();
      return;
    }
    if (el.dataset.justDragged) return;
    const actor = game.actors?.get(currentActorId);
    if (actor) game.modules.get(MODULE_ID)?.api?.fielLame?.openHUD?.(actor);
  });

  el.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    const actor = game.actors?.get(currentActorId);
    if (actor) game.modules.get(MODULE_ID)?.api?.fielLame?.openDTHUD?.(actor);
  });

  makeDraggable(el);
  document.body.appendChild(el);
  return el;
}

/**
 * Affiche ou met à jour l'overlay flottant de Note de Style pour un acteur Fiel-Lame.
 * @param {Actor} actor
 */
export async function renderStyleOverlay(actor) {
  if (!actor || !hasFielLameClass(actor)) return;
  const state = actor.getFlag(MODULE_ID, FL_FLAG_KEY) ?? await getOrInitFielLameState(actor);
  const rank = STYLE_RANKS[state.styleRank] ?? STYLE_RANKS[0];

  const el = ensureOverlayElement();
  const rankChanged = currentActorId === actor.id && lastRenderedRank !== null && lastRenderedRank !== rank.index;
  currentActorId = actor.id;
  lastRenderedRank = rank.index;

  const dtBadge = state.dtMax > 0
    ? `<span class="fl-ov-dt ${state.dtActive ? "is-active" : ""}">🔥 ${state.dtCurrent}/${state.dtMax}</span>`
    : "";

  const critBadge = state.critAdvantageSourceWeaponName
    ? `<div class="fl-ov-crit">⚡ Crit prêt !</div>`
    : "";

  const lastWpnBadge = state.lastWeaponName
    ? `<div class="fl-ov-weapon" title="Dernière arme utilisée (anti-spam)">⚔️ ${foundry.utils.escapeHTML(state.lastWeaponName)}</div>`
    : "";

  el.style.setProperty("--fl-rank-color", rank.color);
  el.innerHTML = `
    <button type="button" class="fl-ov-close" title="Masquer l'overlay">×</button>
    <div class="fl-ov-letter">${rank.letter}</div>
    <div class="fl-ov-name">${rank.name}</div>
    <div class="fl-ov-meta">
      <span class="fl-ov-actor">${actor.name}</span>
      ${dtBadge}
    </div>
    ${lastWpnBadge}
    ${critBadge}
  `;

  if (rankChanged) {
    el.classList.remove("fl-ov-pop");
    void el.offsetWidth;
    el.classList.add("fl-ov-pop");
  }
}

export function hideStyleOverlay() {
  getOverlayEl()?.remove();
  currentActorId = null;
  lastRenderedRank = null;
}

export function getOverlayActorId() {
  return currentActorId;
}
