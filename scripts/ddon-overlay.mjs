/**
 * Overlay flottant hors-menu unifié pour les 4 classes Dragon's Dogma Online :
 * - Archer Magique (Magick Archer)
 * - Lance-Esprit (Spirit Lancer)
 * - Haut Sceptre (High Scepter)
 * - Alchimiste (Alchemist)
 *
 * S'affiche automatiquement sur le canvas dès que le joueur contrôle/sélectionne son token,
 * déplaçable à la souris (position sauvegardée), avec actions rapides en 1 clic sans ouvrir la fiche.
 */

import {
  hasMagickArcherClass, getActorMagickArcherLevel, getOrInitMagickArcherState,
  MA_ELEMENTS, setSelectedElement, addLock, clearLocks, fireLockedSalvo,
  plantExplosiveRivet, detonateRivets, fireRicochet, fireRecoveryArrow
} from "./magick-archer/ma-state.mjs";
import { getTotalLocksCount } from "./magick-archer/ma-engine.mjs";

import {
  hasSpiritLancerClass, getOrInitSpiritLancerState, BOOST_COST,
  triggerBoost, deployGroundOrb, attachOrbToTarget, triggerOrbPulse, triggerBackstep
} from "./spirit-lancer/sl-state.mjs";

import {
  hasHighScepterClass, getOrInitHighScepterState, ECLIPSE_COST,
  applyRuinStack, detonateAllRuinBlades, triggerMirageShift, castEclipse
} from "./high-scepter/hs-state.mjs";

import {
  hasAlchemistClass, getActorAlchemistLevel, getOrInitAlchemistState, ALCHEM_ELEMENTS,
  setActiveElement, applyElixirStack, detonateAlchemBurst, triggerAlchemCounter, placeCrystalPillar
} from "./alchemist/alc-state.mjs";
import { getAlchemistProgression } from "./alchemist/alc-engine.mjs";

const OVERLAY_ID = "ddon-quick-overlay";
const POS_STORAGE_KEY = "dnd5e-classes-homebrew.ddonOverlayPos";

let currentActorId = null;

function detectDdonClass(actor) {
  if (!actor) return null;
  if (hasMagickArcherClass(actor)) return "magick-archer";
  if (hasSpiritLancerClass(actor)) return "spirit-lancer";
  if (hasHighScepterClass(actor)) return "high-scepter";
  if (hasAlchemistClass(actor)) return "alchemist";
  return null;
}

export function resolveDdonOverlayActor() {
  const controlled = canvas?.tokens?.controlled ?? [];
  for (const tok of controlled) {
    if (tok?.actor && detectDdonClass(tok.actor)) return tok.actor;
  }
  const char = game.user?.character;
  if (char && detectDdonClass(char)) return char;
  return null;
}

export function removeDdonOverlay() {
  const el = document.getElementById(OVERLAY_ID);
  if (el) el.remove();
  currentActorId = null;
}

function getOrCreateContainer() {
  let el = document.getElementById(OVERLAY_ID);
  if (el) return el;

  el = document.createElement("div");
  el.id = OVERLAY_ID;
  el.className = "ddon-quick-overlay";

  try {
    const saved = JSON.parse(localStorage.getItem(POS_STORAGE_KEY) || "null");
    if (saved && typeof saved.left === "number" && typeof saved.top === "number") {
      el.style.left = `${saved.left}px`;
      el.style.top = `${saved.top}px`;
      el.style.right = "auto";
    }
  } catch { /* ignore */ }

  let dragStart = null;
  el.addEventListener("pointerdown", (ev) => {
    if (ev.button !== 0 || ev.target.closest("button, input, select")) return;
    const rect = el.getBoundingClientRect();
    dragStart = { x: ev.clientX, y: ev.clientY, left: rect.left, top: rect.top };
    el.setPointerCapture(ev.pointerId);
  });
  el.addEventListener("pointermove", (ev) => {
    if (!dragStart) return;
    const dx = ev.clientX - dragStart.x;
    const dy = ev.clientY - dragStart.y;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
      el.style.left = `${Math.max(8, Math.min(window.innerWidth - 260, dragStart.left + dx))}px`;
      el.style.top = `${Math.max(8, Math.min(window.innerHeight - 100, dragStart.top + dy))}px`;
      el.style.right = "auto";
    }
  });
  el.addEventListener("pointerup", () => {
    if (!dragStart) return;
    const rect = el.getBoundingClientRect();
    try {
      localStorage.setItem(POS_STORAGE_KEY, JSON.stringify({ left: Math.round(rect.left), top: Math.round(rect.top) }));
    } catch { /* ignore */ }
    dragStart = null;
  });

  document.body.appendChild(el);
  return el;
}

function openFullHud(kind, actor) {
  const api = game.modules.get("dnd5e-classes-homebrew")?.api;
  if (!api) return;
  if (kind === "magick-archer") api.openMagickArcherHUD?.(actor);
  else if (kind === "spirit-lancer") api.openSpiritLancerHUD?.(actor);
  else if (kind === "high-scepter") api.openHighScepterHUD?.(actor);
  else if (kind === "alchemist") api.openAlchemistHUD?.(actor);
}

export async function renderDdonOverlay(actor) {
  const kind = detectDdonClass(actor);
  if (!kind) {
    removeDdonOverlay();
    return;
  }

  currentActorId = actor.id;
  const el = getOrCreateContainer();
  el.dataset.ddonKind = kind;

  if (kind === "magick-archer") {
    const state = await getOrInitMagickArcherState(actor);
    const totalLocks = getTotalLocksCount(state);
    const rivets = Object.entries(state.explosiveRivets ?? {});
    const elemsHtml = Object.values(MA_ELEMENTS).map(e =>
      `<button type="button" class="ddon-ov-el ${state.selectedElement === e.id ? "is-active" : ""}" data-ov-act="maElem" data-val="${e.id}" title="${e.label}">${e.icon}</button>`
    ).join("");
    const rivetsHtml = rivets.length
      ? `<div class="ddon-ov-sub">${rivets.map(([k, r]) =>
          `<button type="button" class="ddon-ov-chip" data-ov-act="maDetRivet" data-val="${k}" title="Détoner Rivets sur ${foundry.utils.escapeHTML(r.name)}">💥 ${foundry.utils.escapeHTML(r.name)} ×${r.stacks}</button>`
        ).join("")}</div>`
      : "";

    el.innerHTML = `
      <div class="ddon-ov-head">
        <span class="ddon-ov-title">🏹 ${foundry.utils.escapeHTML(actor.name)}</span>
        <span class="ddon-ov-stat">✨ ${state.etherCurrent}/${state.etherMax} • 🎯 ${totalLocks}/${state.maxLocks}</span>
        <button type="button" class="ddon-ov-open" data-ov-act="openHud" title="Ouvrir le HUD complet">⚙️</button>
      </div>
      <div class="ddon-ov-row">
        <div class="ddon-ov-elems">${elemsHtml}</div>
        <button type="button" data-ov-act="maLock" ${totalLocks >= state.maxLocks ? "disabled" : ""}>+Verrou</button>
        <button type="button" class="is-primary" data-ov-act="maFire" ${totalLocks <= 0 ? "disabled" : ""}>🏹 Tirer (${totalLocks})</button>
        ${totalLocks > 0 ? `<button type="button" data-ov-act="maClear" title="Vider les verrous">✕</button>` : ""}
      </div>
      <div class="ddon-ov-row">
        <button type="button" data-ov-act="maRivet" ${state.etherCurrent < 1 ? "disabled" : ""}>🔥 Rivet</button>
        <button type="button" data-ov-act="maRicochet" ${state.etherCurrent < 2 ? "disabled" : ""}>⚡ Ricochet</button>
        <button type="button" data-ov-act="maRecovery" ${state.etherCurrent < 1 ? "disabled" : ""}>💚 Soin</button>
      </div>
      ${rivetsHtml}
    `;
  } else if (kind === "spirit-lancer") {
    const state = await getOrInitSpiritLancerState(actor);
    const orb = state.orbState ?? { mode: "none", pulsesUsedThisRound: 0, maxPulsesPerRound: 2 };
    const orbBadge = orb.mode === "ground" ? "🌐 Sol" : (orb.mode === "target" ? `👁️ ${orb.targetName} (${orb.maxPulsesPerRound - orb.pulsesUsedThisRound}/${orb.maxPulsesPerRound})` : "Orbe inactive");
    el.innerHTML = `
      <div class="ddon-ov-head">
        <span class="ddon-ov-title">✨ ${foundry.utils.escapeHTML(actor.name)}</span>
        <span class="ddon-ov-stat">Esprit ${state.spiritCurrent}/${state.spiritMax}</span>
        <button type="button" class="ddon-ov-open" data-ov-act="openHud" title="Ouvrir le HUD complet">⚙️</button>
      </div>
      <div class="ddon-ov-sub">${orbBadge}${state.activeBoost ? ` • <strong>${state.activeBoost === "heal" ? "💚 Heal Boost" : "⚡ Attack Boost"} (${state.boostTurnsRemaining}t)</strong>` : ""}</div>
      <div class="ddon-ov-row">
        <button type="button" data-ov-act="slHeal" ${state.spiritCurrent < BOOST_COST ? "disabled" : ""}>💚 Heal</button>
        <button type="button" data-ov-act="slAtk" ${state.spiritCurrent < BOOST_COST ? "disabled" : ""}>⚡ Attack</button>
        <button type="button" data-ov-act="slOrbG">🌐 Sol</button>
        <button type="button" data-ov-act="slOrbT">👁️ Cible</button>
        ${orb.mode === "target" ? `<button type="button" data-ov-act="slPulse" ${orb.pulsesUsedThisRound >= orb.maxPulsesPerRound ? "disabled" : ""}>💫</button>` : ""}
        <button type="button" data-ov-act="slBack">💨</button>
      </div>
    `;
  } else if (kind === "high-scepter") {
    const state = await getOrInitHighScepterState(actor);
    const marks = Object.entries(state.ruinMarks ?? {});
    el.innerHTML = `
      <div class="ddon-ov-head">
        <span class="ddon-ov-title">🔮 ${foundry.utils.escapeHTML(actor.name)}</span>
        <span class="ddon-ov-stat">Magie ${state.magickCurrent}/${state.magickMax}</span>
        <button type="button" class="ddon-ov-open" data-ov-act="openHud" title="Ouvrir le HUD complet">⚙️</button>
      </div>
      ${marks.length ? `<div class="ddon-ov-sub">${marks.map(([, m]) => `🗡️ ${foundry.utils.escapeHTML(m.name)} (${m.stacks}/${state.maxRuinStacks})`).join(" • ")}</div>` : ""}
      <div class="ddon-ov-row">
        <button type="button" data-ov-act="hsRuin" ${state.magickCurrent < 2 ? "disabled" : ""}>🗡️ Ruin (2)</button>
        <button type="button" class="is-primary" data-ov-act="hsDet" ${marks.length === 0 ? "disabled" : ""}>💥 Détoner</button>
        <button type="button" data-ov-act="hsMirage">👻 Mirage</button>
        <button type="button" data-ov-act="hsEclipse" ${state.magickCurrent < ECLIPSE_COST ? "disabled" : ""}>🌑 Éclipse</button>
      </div>
    `;
  } else if (kind === "alchemist") {
    const state = await getOrInitAlchemistState(actor);
    const prog = getAlchemistProgression(getActorAlchemistLevel(actor));
    const marks = Object.entries(state.elixirMarks ?? {});
    const elemsHtml = Object.values(ALCHEM_ELEMENTS)
      .filter(e => prog.unlockedElements.includes(e.id))
      .map(e => `<button type="button" class="ddon-ov-el ${state.activeElement === e.id ? "is-active" : ""}" data-ov-act="alcElem" data-val="${e.id}" title="${e.label}">${e.icon}</button>`)
      .join("");
    el.innerHTML = `
      <div class="ddon-ov-head">
        <span class="ddon-ov-title">🧪 ${foundry.utils.escapeHTML(actor.name)}</span>
        <span class="ddon-ov-stat">💎 ${state.crystalCharges}/${state.crystalChargesMax}</span>
        <button type="button" class="ddon-ov-open" data-ov-act="openHud" title="Ouvrir le HUD complet">⚙️</button>
      </div>
      ${marks.length ? `<div class="ddon-ov-sub">${marks.map(([, m]) => `${(ALCHEM_ELEMENTS[m.element] ?? ALCHEM_ELEMENTS.fire).icon} ${foundry.utils.escapeHTML(m.name)} (${m.stacks}/${state.maxElixirStacks})`).join(" • ")}</div>` : ""}
      <div class="ddon-ov-row">
        <div class="ddon-ov-elems">${elemsHtml}</div>
        <button type="button" data-ov-act="alcAdd">+1 Élixir</button>
        <button type="button" class="is-primary" data-ov-act="alcBurst" ${marks.length === 0 ? "disabled" : ""}>💥 Burst</button>
        <button type="button" data-ov-act="alcCounter" ${state.crystalCharges < 1 ? "disabled" : ""}>🛡️</button>
        <button type="button" data-ov-act="alcPillar" ${state.crystalCharges < 1 ? "disabled" : ""}>🏛️</button>
      </div>
    `;
  }

  el.onclick = async (ev) => {
    const btn = ev.target.closest("button[data-ov-act]");
    if (!btn || btn.disabled) return;
    const act = btn.dataset.ovAct;
    const val = btn.dataset.val;
    if (act === "openHud") return openFullHud(kind, actor);
    if (act === "maElem") await setSelectedElement(actor, val);
    else if (act === "maLock") await addLock(actor);
    else if (act === "maClear") await clearLocks(actor);
    else if (act === "maFire") await fireLockedSalvo(actor);
    else if (act === "maRivet") await plantExplosiveRivet(actor);
    else if (act === "maDetRivet") await detonateRivets(actor, val);
    else if (act === "maRicochet") await fireRicochet(actor, false);
    else if (act === "maRecovery") await fireRecoveryArrow(actor);
    else if (act === "slHeal") await triggerBoost(actor, "heal");
    else if (act === "slAtk") await triggerBoost(actor, "attack");
    else if (act === "slOrbG") await deployGroundOrb(actor);
    else if (act === "slOrbT") await attachOrbToTarget(actor);
    else if (act === "slPulse") await triggerOrbPulse(actor, actor.name);
    else if (act === "slBack") await triggerBackstep(actor, false);
    else if (act === "hsRuin") await applyRuinStack(actor);
    else if (act === "hsDet") await detonateAllRuinBlades(actor);
    else if (act === "hsMirage") await triggerMirageShift(actor, false);
    else if (act === "hsEclipse") await castEclipse(actor);
    else if (act === "alcElem") await setActiveElement(actor, val);
    else if (act === "alcAdd") await applyElixirStack(actor, null, 1);
    else if (act === "alcBurst") await detonateAlchemBurst(actor, "all", { includePillars: true });
    else if (act === "alcCounter") await triggerAlchemCounter(actor);
    else if (act === "alcPillar") await placeCrystalPillar(actor);
    await renderDdonOverlay(actor);
  };
}

export async function refreshDdonOverlay(actor = null) {
  const target = actor ?? resolveDdonOverlayActor();
  if (target) {
    await renderDdonOverlay(target);
  } else if (currentActorId) {
    const existing = game.actors?.get(currentActorId);
    if (existing && detectDdonClass(existing)) {
      await renderDdonOverlay(existing);
    } else {
      removeDdonOverlay();
    }
  }
}
