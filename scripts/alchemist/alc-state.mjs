/**
 * Gestion de l'état Foundry VTT de l'Alchimiste (`flags["dnd5e-classes-homebrew"].alchemistState`),
 * Active Effects v2 (Élixir & Attraction Dorée sur cibles), MeasuredTemplates pour Piliers d'Or,
 * et automatisations des 4 Voies.
 */

import {
  ALCHEMIST_PATHS,
  ALCHEM_ELEMENTS,
  getAlchemistProgression,
  buildInitialAlchemistState,
  computeApplyElixirStack,
  computeAlchemBurst,
  computeSpendCrystal
} from "./alc-engine.mjs";
import { applyDamageToActor } from "../ddon-hp-utils.mjs";

export const MODULE_ID = "dnd5e-classes-homebrew";
export const ALC_FLAG_KEY = "alchemistState";

export function hasAlchemistClass(actor) {
  return Boolean(
    actor?.items?.find(
      i => i.type === "class" && (i.system?.identifier === "alchemist-ddon" || /alchimiste|alchemist/i.test(i.name ?? ""))
    )
  );
}

export function getActorAlchemistLevel(actor) {
  const cls = actor?.items?.find(
    i => i.type === "class" && (i.system?.identifier === "alchemist-ddon" || /alchimiste|alchemist/i.test(i.name ?? ""))
  );
  if (cls?.system?.levels) return cls.system.levels;
  return actor?.system?.details?.level ?? 1;
}

export function detectAlchemistPath(actor) {
  const sub = actor?.items?.find(
    i => i.type === "subclass" && (i.system?.classIdentifier === "alchemist-ddon" || /rempart dor[eé]|catalyseur alchimique|sculpteur|vif[- ]?argent/i.test(i.name ?? ""))
  );
  if (!sub) return null;
  const id = (sub.system?.identifier || sub.name || "").toLowerCase();
  if (id.includes("rempart")) return "rempart";
  if (id.includes("catalyseur")) return "catalyseur";
  if (id.includes("sculpteur")) return "sculpteur";
  if (id.includes("vif")) return "vifargent";
  return null;
}

function getConMod(actor) {
  return actor?.system?.abilities?.con?.mod ?? 0;
}

function getPrimaryToken(actor) {
  return actor?.getActiveTokens?.()?.[0] ?? canvas.tokens?.controlled?.find(t => t.actor?.id === actor?.id) ?? null;
}

export function safeAlcTargetKey(uuid) {
  return String(uuid ?? "").replace(/\./g, "_");
}

function resolveAlcUuid(key, entry) {
  return entry?.uuid ?? String(key ?? "").replace(/_/g, ".");
}

async function saveAlchemistState(actor, nextState) {
  await actor.update({ [`flags.${MODULE_ID}.==${ALC_FLAG_KEY}`]: nextState });
}

export async function getOrInitAlchemistState(actor) {
  let state = actor.getFlag(MODULE_ID, ALC_FLAG_KEY);
  const level = getActorAlchemistLevel(actor);
  const prog = getAlchemistProgression(level);
  const detectedPath = level >= 3 ? (detectAlchemistPath(actor) ?? "none") : "none";

  if (!state || typeof state.crystalCharges !== "number") {
    state = buildInitialAlchemistState(level, detectedPath);
    await saveAlchemistState(actor, state);
    return state;
  }

  const cleanMarks = {};
  let marksChanged = false;
  for (const [k, v] of Object.entries(state.elixirMarks ?? {})) {
    if (v && typeof v.stacks === "number" && v.stacks > 0 && !k.includes(".")) {
      cleanMarks[k] = v;
    } else {
      marksChanged = true;
    }
  }

  const needsSync =
    state.maxElixirStacks !== prog.maxElixirStacks ||
    state.crystalChargesMax !== prog.crystalChargesMax ||
    state.selectedPath !== detectedPath ||
    marksChanged;

  if (needsSync) {
    state = foundry.utils.deepClone(state);
    state.maxElixirStacks = prog.maxElixirStacks;
    state.crystalChargesMax = prog.crystalChargesMax;
    state.crystalCharges = Math.min(state.crystalCharges, prog.crystalChargesMax);
    state.selectedPath = detectedPath;
    state.elixirMarks = cleanMarks;
    await saveAlchemistState(actor, state);
  }

  return state;
}

async function removeTaggedEffect(actor, flagTag) {
  if (!actor?.isOwner) return;
  const ids = actor.effects
    .filter(e => e.getFlag(MODULE_ID, "alcEffectTag") === flagTag)
    .map(e => e.id);
  if (ids.length) {
    await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
  }
}

async function applyTimedEffect(actor, { flagTag, name, img, changes, rounds = 10, extraFlags = {} }) {
  if (!actor?.isOwner) return;
  await removeTaggedEffect(actor, flagTag);
  await actor.createEmbeddedDocuments("ActiveEffect", [{
    _id: foundry.utils.randomID(),
    name,
    img,
    type: "base",
    statuses: [],
    system: { changes },
    duration: { value: rounds, units: "rounds", expiry: "turnStart" },
    flags: { [MODULE_ID]: { alcEffectTag: flagTag, ...extraFlags } }
  }]);
}

export async function syncCrystalItemUses(actor, state) {
  if (!actor?.isOwner || !state) return;
  const item = actor.items?.find(
    i => i.type === "feat" && (i.system?.identifier === "cristallisation-alch" || /cristallisation|contre alchimique/i.test(i.name ?? ""))
  );
  if (!item) return;
  const maxUses = Number(item.system?.uses?.max) || state.crystalChargesMax;
  const targetSpent = Math.max(0, maxUses - Math.min(maxUses, state.crystalCharges ?? 0));
  if ((item.system?.uses?.spent ?? 0) !== targetSpent) {
    await item.update({ "system.uses.spent": targetSpent });
  }
}

/**
 * Change gratuitement l'Élément Alchimique actif (Feu, Foudre, Froid, Acide niv. 5+, Force niv. 11+).
 */
export async function setActiveElement(actor, elementId) {
  const level = getActorAlchemistLevel(actor);
  const prog = getAlchemistProgression(level);
  if (!prog.unlockedElements.includes(elementId)) {
    ui?.notifications?.warn(`L'élément ${ALCHEM_ELEMENTS[elementId]?.label ?? elementId} n'est pas encore débloqué.`);
    return null;
  }
  const state = foundry.utils.deepClone(await getOrInitAlchemistState(actor));
  state.activeElement = elementId;
  await actor.setFlag(MODULE_ID, ALC_FLAG_KEY, state);
  const el = ALCHEM_ELEMENTS[elementId];
  ui?.notifications?.info(`${el.icon} Élément Alchimique actif : ${el.label}`);
  return state;
}

/**
 * Implante `count` Charge(s) d'Élixir sur un token cible + Active Effect visible (Attraction Dorée dès 2+).
 */
export async function applyElixirStack(actor, targetToken = null, count = 1) {
  const target = targetToken ?? game.user?.targets?.first() ?? null;
  if (!target?.actor) {
    ui?.notifications?.warn("Ciblez un ennemi pour implanter une Charge d'Élixir !");
    return null;
  }

  const state = await getOrInitAlchemistState(actor);
  const targetUuid = target.document?.uuid ?? target.actor.uuid;
  const key = safeAlcTargetKey(targetUuid);
  const res = computeApplyElixirStack(state, key, target.name, count);
  res.nextState.elixirMarks[key].uuid = targetUuid;
  await saveAlchemistState(actor, res.nextState);

  const el = ALCHEM_ELEMENTS[res.element] ?? ALCHEM_ELEMENTS.fire;
  if (target.actor.isOwner) {
    const aggroTag = res.hasAggro ? " — Attraction Dorée (Désav. vs alliés)" : "";
    await applyTimedEffect(target.actor, {
      flagTag: "elixir-mark",
      name: `Élixir ${el.label} (${res.stacks}/${res.maxStacks})${aggroTag}`,
      img: "icons/consumables/potions/potion-flask-corked-yellow.webp",
      changes: [],
      rounds: 10,
      extraFlags: { elixirOwnerId: actor.id, elixirStacks: res.stacks }
    });
  }

  if (res.added > 0) {
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      content: `
        <div class="alc-chat-card" style="border-left-color: ${el.color};">
          <h4>${el.icon} Élixir (${el.label}) — ${foundry.utils.escapeHTML(target.name)}</h4>
          <p>Charges implantées : <strong>${res.stacks} / ${res.maxStacks}</strong>${res.hasAggro ? " • 🛡️ <strong>Attraction Dorée active</strong> (Désavantage contre vos alliés à ≤ 30 ft)" : ""}${res.hasStaggerThreshold ? " • 💥 <strong>Seuil de Choc atteint (3+) !</strong>" : ""}</p>
        </div>
      `
    });
  }

  return res;
}

/**
 * Alchem Burst (Action Bonus) : détonne les Charges d'Élixir sur une cible (ou toutes) + Piliers actifs !
 */
export async function detonateAlchemBurst(actor, targetTokenUuidOrAll = "all", { includePillars = true } = {}) {
  const state = await getOrInitAlchemistState(actor);
  const level = getActorAlchemistLevel(actor);
  const prog = getAlchemistProgression(level);
  const conMod = Math.max(0, getConMod(actor));
  const pb = actor.system?.attributes?.prof ?? 2;
  const staggerDc = 8 + pb + conMod;

  const keyOrAll = targetTokenUuidOrAll === "all"
    ? "all"
    : (state.elixirMarks?.[targetTokenUuidOrAll] ? targetTokenUuidOrAll : safeAlcTargetKey(targetTokenUuidOrAll));
  const prevMarks = foundry.utils.deepClone(state.elixirMarks ?? {});
  const res = computeAlchemBurst(state, keyOrAll, prog.elixirDie);
  if (!res.ok) {
    ui?.notifications?.warn(res.reason);
    return null;
  }

  let next = foundry.utils.deepClone(res.nextState);

  // Détonation en chaîne des Piliers d'Or actifs si présents
  let pillarsDetonated = 0;
  if (includePillars && Array.isArray(next.activePillars) && next.activePillars.length && canvas?.scene) {
    const existingIds = next.activePillars.filter(id => canvas.scene.templates?.get(id));
    if (existingIds.length) {
      pillarsDetonated = existingIds.length;
      try {
        await canvas.scene.deleteEmbeddedDocuments("MeasuredTemplate", existingIds);
      } catch { /* ignore */ }
    }
    next.activePillars = [];
  }

  await saveAlchemistState(actor, next);
  await syncCrystalItemUses(actor, next);

  const isCat = next.selectedPath === "catalyseur";

  for (const det of res.detonations) {
    let targetActor = null;
    try {
      const realUuid = resolveAlcUuid(det.uuid, prevMarks[det.uuid]);
      const doc = await fromUuid(realUuid);
      targetActor = doc?.actor ?? doc;
      if (targetActor?.isOwner) {
        await removeTaggedEffect(targetActor, "elixir-mark");
      }
    } catch { /* ignore */ }

    const el = ALCHEM_ELEMENTS[det.element] ?? ALCHEM_ELEMENTS.fire;
    const formula = conMod > 0 ? `${det.formula} + ${conMod}` : det.formula;
    const roll = await new Roll(formula).evaluate();
    const dmgRes = targetActor ? await applyDamageToActor(targetActor, roll.total) : { applied: false };
    const hpNote = dmgRes.applied ? `<br><small>❤️ <strong>${foundry.utils.escapeHTML(det.name)}</strong> : −${dmgRes.dmg} PV (${dmgRes.hpAfter} PV rest.)</small>` : "";

    const staggerNote = det.triggersStagger
      ? `<br>⚡ <strong>CHOC (Stagger — 3+ Charges) :</strong> JS CON <strong>DD ${staggerDc}</strong> ou <strong>À terre + perte de Réaction</strong> !`
      : "";
    const catNote = isCat
      ? `<br><small>🧪 Voie du Catalyseur : propage +1 Charge d'Élixir aux ennemis adjacents (5 ft) et ignore la Résistance ${el.label} !</small>`
      : "";

    await roll.toMessage({
      speaker: ChatMessage.getSpeaker({ actor }),
      flavor: `💥 <strong>ALCHEM BURST (${el.icon} ${el.label}) — ${foundry.utils.escapeHTML(det.name)}</strong> (${det.stacks} charge(s) × ${prog.elixirDie}${conMod > 0 ? ` + ${conMod} CON` : ""})${hpNote}${staggerNote}${catNote}`
    });
  }

  if (pillarsDetonated > 0) {
    const pillarRoll = await new Roll(`${pillarsDetonated}d8 + @con`, { con: conMod }).evaluate();
    await pillarRoll.toMessage({
      speaker: ChatMessage.getSpeaker({ actor }),
      flavor: `🏛️💥 <strong>Détonation en chaîne (${pillarsDetonated} Pilier(s) d'Or)</strong> — 10 ft autour de chaque pilier (JS DEX DD ${staggerDc} moitié) !`
    });
  }

  if (res.regainedCrystal > 0) {
    ui?.notifications?.info(`💎 Alchem Burst (3+ charges) : +1 Charge Cristalline récupérée (${next.crystalCharges}/${next.crystalChargesMax}) !`);
  }

  return res;
}

/**
 * Contre Alchimique (Réaction, 1 Charge Cristalline) :
 * Réduit les dégâts de `1d10 + Mod. CON + Niveau` et plante automatiquement +2 Charges d'Élixir sur l'attaquant !
 */
export async function triggerAlchemCounter(actor, attackerToken = null) {
  const state = await getOrInitAlchemistState(actor);
  const spent = computeSpendCrystal(state, 1);
  if (!spent.ok) {
    ui?.notifications?.warn(spent.reason);
    return null;
  }

  await actor.setFlag(MODULE_ID, ALC_FLAG_KEY, spent.nextState);
  await syncCrystalItemUses(actor, spent.nextState);

  const level = getActorAlchemistLevel(actor);
  const conMod = getConMod(actor);
  const isRempart = spent.nextState.selectedPath === "rempart";
  const roll = await new Roll("1d10 + @con + @lvl", { con: conMod, lvl: level }).evaluate();
  const reduction = Math.max(1, roll.total);

  // Voie du Rempart Doré : génère aussi des PV temporaires cristallins
  if (isRempart && actor.isOwner) {
    const tempGain = Math.max(1, conMod + level);
    const curTemp = actor.system?.attributes?.hp?.temp ?? 0;
    if (tempGain > curTemp) {
      await actor.update({ "system.attributes.hp.temp": tempGain });
    }
  }

  const attacker = attackerToken ?? game.user?.targets?.first() ?? null;
  let counterNote = "<em>(Ciblez l'attaquant en mêlée pour lui implanter automatiquement +2 Élixir.)</em>";
  if (attacker?.actor) {
    await applyElixirStack(actor, attacker, 2);
    counterNote = `<strong>+2 Charges d'Élixir</strong> implantées automatiquement sur <strong>${foundry.utils.escapeHTML(attacker.name)}</strong> !`;
  }

  await roll.toMessage({
    speaker: ChatMessage.getSpeaker({ actor }),
    flavor: `🛡️✨ <strong>CONTRE ALCHIMIQUE — ${actor.name}</strong> : réduit les dégâts subis de <strong>${reduction}</strong> (1d10 + CON + Niv.)${isRempart ? " + <strong>PV temporaires cristallins</strong> (Voie du Rempart Doré)" : ""} !<br>${counterNote}`
  });

  return { reduction };
}

/**
 * Pose un Pilier / Pic d'Or (1 Charge Cristalline) : crée un MeasuredTemplate doré sur la scène et stocke son ID.
 */
export async function placeCrystalPillar(actor) {
  if (!canvas?.scene) {
    ui?.notifications?.warn("Aucune scène active pour poser un Pilier d'Or.");
    return null;
  }
  const state = await getOrInitAlchemistState(actor);
  const spent = computeSpendCrystal(state, 1);
  if (!spent.ok) {
    ui?.notifications?.warn(spent.reason);
    return null;
  }

  const targetTok = game.user?.targets?.first() ?? null;
  const casterTok = getPrimaryToken(actor);
  const grid = canvas.grid?.size ?? 100;
  const x = targetTok ? targetTok.center.x : ((casterTok?.center?.x ?? 400) + grid);
  const y = targetTok ? targetTok.center.y : (casterTok?.center?.y ?? 400);

  let templateId = null;
  try {
    const [created] = await canvas.scene.createEmbeddedDocuments("MeasuredTemplate", [{
      t: "circle",
      user: game.user.id,
      x,
      y,
      direction: 0,
      distance: 5,
      borderColor: "#d97706",
      fillColor: "#facc15",
      flags: { [MODULE_ID]: { alchemistPillarOwnerId: actor.id } }
    }]);
    templateId = created?.id ?? null;
  } catch (err) {
    console.warn(`${MODULE_ID} | Impossible de créer le Pilier d'Or :`, err);
  }

  const next = foundry.utils.deepClone(spent.nextState);
  next.activePillars = [...(next.activePillars ?? []), ...(templateId ? [templateId] : [])];
  await actor.setFlag(MODULE_ID, ALC_FLAG_KEY, next);
  await syncCrystalItemUses(actor, next);

  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `
      <div class="alc-chat-card" style="border-left-color: #eab308;">
        <h4>🏛️ Pilier d'Or (Alchem Wall / Stake) — ${actor.name}</h4>
        <p>Un pilier cristallin jaillit (case de 5 ft, bloque le mouvement, sert de tremplin pour un <strong>saut acrobatique sans AoO</strong>, et explose en chaîne lors d'un <em>Alchem Burst</em>).</p>
        <p><small>Piliers actifs : <strong>${next.activePillars.length}</strong> • Charges Cristallines : <strong>${next.crystalCharges}/${next.crystalChargesMax}</strong>.</small></p>
      </div>
    `
  });

  return next;
}

export async function clearCrystalPillars(actor) {
  const state = foundry.utils.deepClone(await getOrInitAlchemistState(actor));
  if (Array.isArray(state.activePillars) && state.activePillars.length && canvas?.scene) {
    const ids = state.activePillars.filter(id => canvas.scene.templates?.get(id));
    if (ids.length) {
      try { await canvas.scene.deleteEmbeddedDocuments("MeasuredTemplate", ids); } catch { /* ignore */ }
    }
  }
  state.activePillars = [];
  await actor.setFlag(MODULE_ID, ALC_FLAG_KEY, state);
}

export async function handleAlchemistCombatStart(actor) {
  if (!hasAlchemistClass(actor)) return;
  await clearCrystalPillars(actor);
  const state = foundry.utils.deepClone(await getOrInitAlchemistState(actor));
  state.elixirMarks = {};
  await actor.setFlag(MODULE_ID, ALC_FLAG_KEY, state);
}

export async function handleAlchemistCombatEnd(actor) {
  if (!hasAlchemistClass(actor)) return;
  await clearCrystalPillars(actor);
  const state = foundry.utils.deepClone(await getOrInitAlchemistState(actor));
  state.elixirMarks = {};
  await actor.setFlag(MODULE_ID, ALC_FLAG_KEY, state);
}

export async function handleAlchemistRest(actor) {
  if (!hasAlchemistClass(actor)) return null;
  const state = foundry.utils.deepClone(await getOrInitAlchemistState(actor));
  state.crystalCharges = state.crystalChargesMax;
  await actor.setFlag(MODULE_ID, ALC_FLAG_KEY, state);
  await syncCrystalItemUses(actor, state);
  return state;
}

export { ALCHEMIST_PATHS, ALCHEM_ELEMENTS };
