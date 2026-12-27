/**
 * Overlay flottant hors-menu (style Devil May Cry) affichant en permanence la Note de Style (D → SSS)
 * sur l'écran Foundry VTT sans cadre de fenêtre. Déplaçable à la souris, clic gauche = HUD Style,
 * clic droit = HUD Devil Trigger.
 */

import { STYLE_RANKS } from "./fl-engine.mjs";
import { hasFielLameClass, getActorFielLameLevel, getOrInitFielLameState, MODULE_ID, FL_FLAG_KEY } from "./fl-state.mjs";

const OVERLAY_ID = "fl-style-overlay";
const POS_STORAGE_KEY = "dnd5e-classes-homebrew.flOverlayPos";

const STANCE_SHORT = Object.freeze({
  trickster: "🦅 Faucon",
  royalguard: "🛡️ Garde Royale",
  swordmaster: "⚔️ Maître d'Armes",
  gunslinger: "🔫 Flingueur"
});

/**
 * Retourne les infos visuelles spécifiques à la sous-classe du Fiel-Lame pour l'overlay et le HUD Style.
 * - Virtuose : Stance(s) active(s)
 * - Néant : Jauge de Concentration (0–3)
 * - Catalyseur : Jauge d'Exceed (0–3)
 * - Grimoire : Détection d'ennemis éligibles à Échec et Mat (≤ Mod. CHA × 2 PV) dans un rayon de 20 ft
 */
export function getSubclassHudInfo(actor, state) {
  if (!actor || !state) return null;
  const level = getActorFielLameLevel(actor);
  if (level < 3) return null;

  const path = state.selectedPath;
  if (path === "virtuose") {
    const activeList = Array.isArray(state.activeStances) && state.activeStances.length
      ? state.activeStances
      : (state.activeStance ? [state.activeStance] : []);
    const label = activeList.length
      ? activeList.map(id => STANCE_SHORT[id] ?? id).join(" + ")
      : "Aucune Stance";
    return {
      path,
      cls: "is-virtuose",
      text: label,
      title: "Stance active (Voie du Virtuose)"
    };
  }

  if (path === "neant") {
    const val = Math.max(0, Math.min(3, Number(state.concentration ?? 0)));
    const pips = "●".repeat(val) + "○".repeat(3 - val);
    return {
      path,
      cls: `is-neant${val >= 3 ? " is-ready" : ""}`,
      text: `👁️ Conc. ${pips} (${val}/3)`,
      title: "Jauge de Concentration (Voie du Néant)"
    };
  }

  if (path === "catalyseur") {
    const val = Math.max(0, Math.min(3, Number(state.exceedLevel ?? 0)));
    const pips = "●".repeat(val) + "○".repeat(3 - val);
    return {
      path,
      cls: `is-catalyseur${val >= 3 ? " is-ready" : ""}`,
      text: `🔥 Exceed ${pips} (${val}/3)`,
      title: "Jauge d'Exceed (Voie du Catalyseur)"
    };
  }

  if (path === "grimoire") {
    const chaMod = actor.system?.abilities?.cha?.mod ?? 0;
    const threshold = Math.max(1, chaMod * 2);
    const maxCheckmateFt = (state.dtActive || (state.sdtTurnsRemaining ?? 0) > 0) ? 30 : 20;
    const myTok = actor.getActiveTokens?.()?.[0] ?? null;
    const eligible = [];

    if (myTok && canvas?.scene) {
      const gridSize = canvas.grid?.size ?? 100;
      const gridDist = canvas.dimensions?.distance ?? 5;
      const myCx = (myTok.document?.x ?? myTok.x) + (myTok.w ?? gridSize) / 2;
      const myCy = (myTok.document?.y ?? myTok.y) + (myTok.h ?? gridSize) / 2;
      for (const tok of canvas.tokens?.placeables ?? []) {
        if (tok.id === myTok.id) continue;
        if (tok.document?.disposition !== CONST.TOKEN_DISPOSITIONS.HOSTILE) continue;
        const hp = tok.actor?.system?.attributes?.hp?.value;
        if (typeof hp !== "number" || hp <= 0 || hp > threshold) continue;
        const tCx = (tok.document?.x ?? tok.x) + (tok.w ?? gridSize) / 2;
        const tCy = (tok.document?.y ?? tok.y) + (tok.h ?? gridSize) / 2;
        const distFt = Math.round((Math.hypot(tCx - myCx, tCy - myCy) / gridSize) * gridDist);
        if (distFt <= maxCheckmateFt) {
          eligible.push({ name: tok.name, hp, distFt });
        }
      }
    }

    if (eligible.length > 0) {
      const summary = eligible.length === 1
        ? `${eligible[0].name} (${eligible[0].distFt} ft)`
        : `${eligible.length} cibles ≤ ${maxCheckmateFt} ft`;
      return {
        path,
        cls: "is-grimoire is-ready",
        text: `♟️ Échec & Mat PRÊT : ${summary}`,
        title: `Ennemis ≤ ${threshold} PV à ≤ ${maxCheckmateFt} ft : ${eligible.map(e => `${e.name} (${e.hp} PV, ${e.distFt} ft)`).join(", ")}`
      };
    }

    return {
      path,
      cls: "is-grimoire is-muted",
      text: `♟️ Échec & Mat : aucun (≤ ${maxCheckmateFt} ft)`,
      title: `Détection Échec et Mat : ennemi hostile à ≤ ${threshold} PV dans un rayon de ${maxCheckmateFt} ft`
    };
  }

  return null;
}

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

  const subInfo = getSubclassHudInfo(actor, state);
  const subBadge = subInfo
    ? `<div class="fl-ov-sub ${subInfo.cls}" title="${foundry.utils.escapeHTML(subInfo.title)}">${foundry.utils.escapeHTML(subInfo.text)}</div>`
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
    ${subBadge}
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
