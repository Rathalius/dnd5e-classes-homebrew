/**
 * Effets visuels PIXI.js personnalisés par Voie autour du token en Devil Trigger / Sin Devil Trigger :
 * - Virtuose (Dante) / Base : Feu rouge (flammes montantes + braises)
 * - Néant (Vergil)          : Foudre bleue (arcs électriques crépitants)
 * - Grimoire (V)            : Ombre violacée (volutes ténébreuses + brume violette tournoyante)
 * - Catalyseur (Nero)       : Plumes bleues fantomatiques (plumes spectrales flottantes)
 * Zéro dépendance externe (PIXI natif de Foundry VTT) — visible automatiquement par tous les joueurs.
 */

import { MODULE_ID, FL_FLAG_KEY, hasFielLameClass, getActorFielLameLevel } from "./fl-state.mjs";

const activeAuras = new Map(); // tokenId -> { gfx, tickerFn, vfxStyle, isSdt }

/**
 * 1) VERGIL (Néant) — Foudre bleue crépitante
 */
function drawBlueLightning(gfx, radius, colorInt, isSdt) {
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

    gfx.lineStyle(isSdt ? 5 : 4, colorInt, 0.5);
    gfx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) gfx.lineTo(pts[i].x, pts[i].y);

    gfx.lineStyle(isSdt ? 2 : 1.5, 0xe0f2fe, 0.95);
    gfx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) gfx.lineTo(pts[i].x, pts[i].y);
  }
}

/**
 * 2) DANTE (Virtuose / Base) — Feu rouge (flammes montantes + braises)
 */
function initFireParticles(radius, count) {
  const arr = [];
  for (let i = 0; i < count; i++) {
    arr.push(resetFireParticle({}, radius, true));
  }
  return arr;
}

function resetFireParticle(p, radius, randomAge = false) {
  const angle = Math.random() * Math.PI * 2;
  const dist = radius * (0.65 + Math.random() * 0.35);
  p.x = Math.cos(angle) * dist;
  p.y = Math.sin(angle) * dist * 0.85 + radius * 0.15;
  p.vx = (Math.random() - 0.5) * 0.35;
  p.vy = -(0.65 + Math.random() * 1.15);
  p.size = radius * (0.14 + Math.random() * 0.16);
  p.life = randomAge ? Math.random() : 0;
  p.maxLife = 0.65 + Math.random() * 0.55;
  p.phase = Math.random() * Math.PI * 2;
  p.isEmber = Math.random() < 0.3;
  return p;
}

function drawRedFire(gfx, radius, particles, dtSec, isSdt) {
  // Anneau de braise pulsant à la base
  const pulse = 0.22 + 0.1 * Math.sin(performance.now() * 0.008);
  gfx.lineStyle(isSdt ? 4 : 3, 0xdc2626, pulse);
  gfx.drawCircle(0, 0, radius * 0.94);

  for (const p of particles) {
    p.life += dtSec;
    if (p.life >= p.maxLife) resetFireParticle(p, radius, false);
    const t = p.life / p.maxLife;
    p.x += p.vx + Math.sin(p.life * 8 + p.phase) * 0.35;
    p.y += p.vy * (isSdt ? 1.3 : 1);

    const alpha = Math.sin(t * Math.PI) * (p.isEmber ? 0.95 : 0.65);
    if (p.isEmber) {
      gfx.lineStyle(0);
      gfx.beginFill(0xfbbf24, alpha);
      gfx.drawCircle(p.x, p.y, Math.max(1.5, p.size * 0.24 * (1 - t * 0.5)));
      gfx.endFill();
    } else {
      const r = p.size * (1 - t * 0.65);
      // Halo rouge cramoisi
      gfx.lineStyle(0);
      gfx.beginFill(0xdc2626, alpha * 0.85);
      gfx.drawEllipse(p.x, p.y, r * 0.75, r * 1.35);
      gfx.endFill();
      // Cœur orange-or
      gfx.beginFill(t < 0.45 ? 0xfacc15 : 0xf97316, alpha * 0.75);
      gfx.drawEllipse(p.x, p.y + r * 0.2, r * 0.4, r * 0.75);
      gfx.endFill();
    }
  }
}

/**
 * 3) V (Grimoire) — Ombre violacée (volutes ténébreuses + brume violette tournoyante)
 */
function initShadowWisps(count) {
  const arr = [];
  for (let i = 0; i < count; i++) {
    arr.push({
      angle: (i / count) * Math.PI * 2 + Math.random() * 0.5,
      speed: (0.7 + Math.random() * 0.9) * (i % 2 === 0 ? 1 : -1),
      radiusFactor: 0.72 + Math.random() * 0.38,
      sizeFactor: 0.16 + Math.random() * 0.16,
      phase: Math.random() * Math.PI * 2
    });
  }
  return arr;
}

function drawVioletShadow(gfx, radius, wisps, dtSec, isSdt) {
  const now = performance.now() * 0.003;

  // Volutes sombres tournoyantes
  for (const w of wisps) {
    w.angle += w.speed * dtSec * (isSdt ? 1.4 : 1);
    const wobble = Math.sin(now * 1.7 + w.phase) * radius * 0.12;
    const r = radius * w.radiusFactor + wobble;
    const x = Math.cos(w.angle) * r;
    const y = Math.sin(w.angle) * r;
    const sz = radius * w.sizeFactor;

    // Traînée de fumée sombre (3 segments)
    for (let k = 2; k >= 0; k--) {
      const trailAngle = w.angle - w.speed * k * 0.14;
      const tx = Math.cos(trailAngle) * r;
      const ty = Math.sin(trailAngle) * r;
      const alpha = (0.34 - k * 0.09);
      gfx.lineStyle(0);
      gfx.beginFill(k === 0 ? 0x6b21a8 : 0x3b0764, alpha);
      gfx.drawCircle(tx, ty, sz * (1 - k * 0.22));
      gfx.endFill();
    }

    // Lueur violette spectrale au cœur de la volute
    gfx.lineStyle(0);
    gfx.beginFill(0xc084fc, 0.32);
    gfx.drawCircle(x, y, sz * 0.42);
    gfx.endFill();
  }

  // Filaments d'ombre ondulants
  const tendrilCount = isSdt ? 4 : 3;
  for (let i = 0; i < tendrilCount; i++) {
    const baseAngle = now * 0.8 + (i * Math.PI * 2) / tendrilCount;
    gfx.lineStyle(isSdt ? 3.5 : 2.5, 0x9333ea, 0.45);
    for (let s = 0; s <= 6; s++) {
      const t = s / 6;
      const a = baseAngle + t * 1.1;
      const rr = radius * (0.8 + Math.sin(now * 2 + s + i) * 0.16);
      const px = Math.cos(a) * rr;
      const py = Math.sin(a) * rr;
      if (s === 0) gfx.moveTo(px, py);
      else gfx.lineTo(px, py);
    }
  }
}

/**
 * 4) NERO (Catalyseur) — Plumes bleues fantomatiques
 */
function initFeathers(radius, count) {
  const arr = [];
  for (let i = 0; i < count; i++) {
    arr.push(resetFeather({}, radius, true));
  }
  return arr;
}

function resetFeather(f, radius, randomAge = false) {
  const angle = Math.random() * Math.PI * 2;
  const dist = radius * (0.6 + Math.random() * 0.55);
  f.x = Math.cos(angle) * dist;
  f.y = Math.sin(angle) * dist * 0.85 + radius * 0.25;
  f.vy = -(0.35 + Math.random() * 0.55);
  f.rot = (Math.random() - 0.5) * 1.2;
  f.rotSpeed = (Math.random() - 0.5) * 1.6;
  f.len = radius * (0.24 + Math.random() * 0.16);
  f.life = randomAge ? Math.random() : 0;
  f.maxLife = 1.4 + Math.random() * 1.1;
  f.phase = Math.random() * Math.PI * 2;
  return f;
}

function drawGhostFeather(gfx, x, y, len, rot, alpha) {
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  const rotPt = (lx, ly) => ({
    x: x + lx * cos - ly * sin,
    y: y + lx * sin + ly * cos
  });

  const w = len * 0.34;
  const tip = rotPt(0, -len * 0.55);
  const base = rotPt(0, len * 0.55);
  const left1 = rotPt(-w, -len * 0.15);
  const left2 = rotPt(-w * 0.75, len * 0.25);
  const right1 = rotPt(w, -len * 0.15);
  const right2 = rotPt(w * 0.75, len * 0.25);

  // Voilure de la plume (cyan / bleu fantomatique translucide)
  gfx.lineStyle(1, 0x38bdf8, alpha * 0.85);
  gfx.beginFill(0x06b6d4, alpha * 0.48);
  gfx.moveTo(tip.x, tip.y);
  gfx.lineTo(right1.x, right1.y);
  gfx.lineTo(right2.x, right2.y);
  gfx.lineTo(base.x, base.y);
  gfx.lineTo(left2.x, left2.y);
  gfx.lineTo(left1.x, left1.y);
  gfx.closePath();
  gfx.endFill();

  // Rachis (tige centrale brillante blanc-cyan)
  gfx.lineStyle(1.3, 0xe0f2fe, alpha * 0.95);
  gfx.moveTo(base.x, base.y);
  gfx.lineTo(tip.x, tip.y);
}

function drawGhostFeathers(gfx, radius, feathers, dtSec, isSdt) {
  // Légère aura cyan fantomatique
  const pulse = 0.18 + 0.08 * Math.sin(performance.now() * 0.005);
  gfx.lineStyle(isSdt ? 3.5 : 2.2, 0x22d3ee, pulse);
  gfx.drawCircle(0, 0, radius * 0.96);

  for (const f of feathers) {
    f.life += dtSec;
    if (f.life >= f.maxLife) resetFeather(f, radius, false);
    const t = f.life / f.maxLife;
    f.x += Math.sin(f.life * 3.2 + f.phase) * 0.45;
    f.y += f.vy * (isSdt ? 1.3 : 1);
    f.rot += f.rotSpeed * dtSec;

    const alpha = Math.sin(t * Math.PI) * 0.9;
    drawGhostFeather(gfx, f.x, f.y, f.len, f.rot, alpha);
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
 * Synchronise l'aura visuelle DT/SDT personnalisée par Voie sur tous les tokens actifs d'un acteur Fiel-Lame.
 * @param {Actor} actor
 */
export function syncActorLightningAura(actor) {
  if (!canvas?.ready || !actor || !hasFielLameClass(actor)) return;
  const state = actor.getFlag(MODULE_ID, FL_FLAG_KEY);
  const isSdt = (state?.sdtTurnsRemaining ?? 0) > 0;
  const isActive = Boolean(state?.dtActive || isSdt);
  const level = getActorFielLameLevel(actor);

  const vfxStyle = level >= 3 && state?.selectedPath && state.selectedPath !== "none"
    ? state.selectedPath
    : "virtuose";

  const tokens = actor.getActiveTokens?.() ?? [];
  for (const token of tokens) {
    if (!isActive) {
      removeTokenLightningAura(token.id);
      continue;
    }

    const existing = activeAuras.get(token.id);
    if (existing && existing.vfxStyle === vfxStyle && existing.isSdt === isSdt && existing.gfx?.parent === token) {
      continue;
    }

    removeTokenLightningAura(token.id);

    const gfx = new PIXI.Graphics();
    gfx.name = `fl-dt-vfx-${vfxStyle}`;
    gfx.position.set(token.w / 2, token.h / 2);
    // Ombre violacée utilise NORMAL pour garder son contraste ténébreux ; les autres utilisent ADD pour briller
    gfx.blendMode = vfxStyle === "grimoire" ? PIXI.BLEND_MODES.NORMAL : PIXI.BLEND_MODES.ADD;
    token.addChild(gfx);

    const radius = Math.max(token.w, token.h) * 0.54;
    let lastTime = performance.now();
    let lastLightningDraw = 0;

    const fireParticles = vfxStyle === "virtuose" ? initFireParticles(radius, isSdt ? 28 : 18) : null;
    const shadowWisps = vfxStyle === "grimoire" ? initShadowWisps(isSdt ? 14 : 9) : null;
    const feathers = vfxStyle === "catalyseur" ? initFeathers(radius, isSdt ? 16 : 10) : null;

    const tickerFn = () => {
      if (!token.scene || token.destroyed || gfx.destroyed) {
        removeTokenLightningAura(token.id);
        return;
      }

      const now = performance.now();
      const dtSec = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      gfx.position.set(token.w / 2, token.h / 2);

      if (vfxStyle === "neant") {
        if (now - lastLightningDraw < 70) return;
        lastLightningDraw = now;
        gfx.clear();
        drawBlueLightning(gfx, radius, isSdt ? 0x60a5fa : 0x2563eb, isSdt);
        return;
      }

      gfx.clear();
      if (vfxStyle === "virtuose") {
        drawRedFire(gfx, radius, fireParticles, dtSec, isSdt);
      } else if (vfxStyle === "grimoire") {
        drawVioletShadow(gfx, radius, shadowWisps, dtSec, isSdt);
      } else if (vfxStyle === "catalyseur") {
        drawGhostFeathers(gfx, radius, feathers, dtSec, isSdt);
      }

      // En SDT, superpose aussi quelques arcs apocalyptiques violets
      if (isSdt && now - lastLightningDraw >= 95) {
        lastLightningDraw = now;
        drawBlueLightning(gfx, radius * 1.08, 0xa855f7, false);
      }
    };

    canvas.app?.ticker?.add(tickerFn);
    activeAuras.set(token.id, { gfx, tickerFn, vfxStyle, isSdt });
  }
}

/**
 * Resynchronise toutes les auras DT sur la scène courante (ex. au chargement de scène).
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
