/**
 * Effet visuel PIXI.js d'éclairs crépitants (foudre) autour du token en Devil Trigger / Sin Devil Trigger.
 * Zéro dépendance externe (utilise le PIXI natif de Foundry VTT) — visible automatiquement par tous les joueurs.
 */

import { MODULE_ID, FL_FLAG_KEY, hasFielLameClass, getActorFielLameLevel } from "./fl-state.mjs";
import { DT_PATH_COLORS } from "./fl-subclasses.mjs";

const activeAuras = new Map(); // tokenId -> { gfx, tickerFn, lastDraw }

function hexToInt(hex) {
  return parseInt(String(hex || "#dc2626").replace("#", ""), 16);
}

/**
 * Dessine plusieurs arcs de foudre brisés crépitants autour du rayon du token.
 */
function drawLightningFrame(gfx, radius, colorInt, isSdt) {
  gfx.clear();
  const boltCount = isSdt ? 6 : 4;

  for (let b = 0; b < boltCount; b++) {
    const startAngle = Math.random() * Math.PI * 2;
    const arcSpan = (0.7 + Math.random() * 0.9) * (Math.random() < 0.5 ? 1 : -1);
    const segments = 6;
    const pts = [];

    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const angle = startAngle + arcSpan * t;
      const jitter = (Math.random() - 0.5) * radius * (isSdt ? 0.42 : 0.3);
      const r = radius * (0.88 + (Math.random() - 0.5) * 0.16) + jitter;
      pts.push({ x: Math.cos(angle) * r, y: Math.sin(angle) * r });
    }

    // Halo externe coloré
    gfx.lineStyle(isSdt ? 5 : 4, colorInt, 0.45);
    gfx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) gfx.lineTo(pts[i].x, pts[i].y);

    // Cœur électrique blanc lumineux
    gfx.lineStyle(isSdt ? 2 : 1.5, 0xffffff, 0.92);
    gfx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) gfx.lineTo(pts[i].x, pts[i].y);
  }
}

export function removeTokenLightningAura(tokenId) {
  const entry = activeAuras.get(tokenId);
  if (!entry) return;
  try {
    canvas.app?.ticker?.remove(entry.tickerFn);
    entry.gfx?.parent?.removeChild(entry.gfx);
    entry.gfx?.destroy();
  } catch { /* ignore */ }
  activeAuras.delete(tokenId);
}

export function clearAllLightningAuras() {
  for (const id of Array.from(activeAuras.keys())) {
    removeTokenLightningAura(id);
  }
}

/**
 * Synchronise l'aura de foudre sur tous les tokens actifs d'un acteur Fiel-Lame.
 * @param {Actor} actor
 */
export function syncActorLightningAura(actor) {
  if (!canvas?.ready || !actor || !hasFielLameClass(actor)) return;
  const state = actor.getFlag(MODULE_ID, FL_FLAG_KEY);
  const isSdt = (state?.sdtTurnsRemaining ?? 0) > 0;
  const isActive = Boolean(state?.dtActive || isSdt);
  const level = getActorFielLameLevel(actor);

  const hexColor = isSdt
    ? "#a855f7"
    : (level >= 3 ? (DT_PATH_COLORS[state?.selectedPath] ?? DT_PATH_COLORS.none) : DT_PATH_COLORS.none);
  const colorInt = hexToInt(hexColor);

  const tokens = actor.getActiveTokens?.() ?? [];
  for (const token of tokens) {
    if (!isActive) {
      removeTokenLightningAura(token.id);
      continue;
    }

    const existing = activeAuras.get(token.id);
    if (existing && existing.colorInt === colorInt && existing.isSdt === isSdt && existing.gfx?.parent === token) {
      continue;
    }

    removeTokenLightningAura(token.id);

    const gfx = new PIXI.Graphics();
    gfx.name = "fl-dt-lightning";
    gfx.position.set(token.w / 2, token.h / 2);
    gfx.blendMode = PIXI.BLEND_MODES.ADD;
    token.addChild(gfx);

    const radius = Math.max(token.w, token.h) * 0.52;
    let lastDraw = 0;

    const tickerFn = () => {
      if (!token.scene || token.destroyed || gfx.destroyed) {
        removeTokenLightningAura(token.id);
        return;
      }
      const now = performance.now();
      if (now - lastDraw < 70) return;
      lastDraw = now;
      gfx.position.set(token.w / 2, token.h / 2);
      drawLightningFrame(gfx, radius, colorInt, isSdt);
    };

    canvas.app?.ticker?.add(tickerFn);
    drawLightningFrame(gfx, radius, colorInt, isSdt);
    activeAuras.set(token.id, { gfx, tickerFn, colorInt, isSdt });
  }
}

/**
 * Resynchronise toutes les auras de foudre sur la scène courante (ex. au chargement de scène).
 */
export function syncAllSceneLightningAuras() {
  clearAllLightningAuras();
  if (!canvas?.ready) return;
  for (const token of canvas.tokens?.placeables ?? []) {
    if (token.actor && hasFielLameClass(token.actor)) {
      syncActorLightningAura(token.actor);
    }
  }
}
