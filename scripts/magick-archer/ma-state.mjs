/**
 * Gestion de l'état Foundry VTT de l'Archer Magique (`flags["dnd5e-classes-homebrew"].magickArcherState`),
 * Verrouillage Arcanique (Lock-On), Rivets Explosifs, Flèches Spéciales (Ricochet, Rétablissement)
 * et pénalité de PV max du Trait du Martyr (`system.attributes.hp.tempmax`).
 */

import {
  MAGICK_ARCHER_PATHS,
  MA_ELEMENTS,
  getMagickArcherProgression,
  buildInitialMagickArcherState,
  getTotalLocksCount,
  computeAddLock,
  computeRemoveLock,
  computeSpendEther,
  computePlantRivet,
  computeDetonateRivets,
  computeMartyrBolt
} from "./ma-engine.mjs";
import { applyDamageToActor, applyHealingToActor, applyDamageToTargets } from "../ddon-hp-utils.mjs";

export const MODULE_ID = "dnd5e-classes-homebrew";
export const MA_FLAG_KEY = "magickArcherState";

export function hasMagickArcherClass(actor) {
  return Boolean(
    actor?.items?.find(
      i => i.type === "class" && (i.system?.identifier === "magick-archer" || /archer magique|magick[- ]?archer/i.test(i.name ?? ""))
    )
  );
}

export function getActorMagickArcherLevel(actor) {
  const cls = actor?.items?.find(
    i => i.type === "class" && (i.system?.identifier === "magick-archer" || /archer magique|magick[- ]?archer/i.test(i.name ?? ""))
  );
  if (cls?.system?.levels) return cls.system.levels;
  return actor?.system?.details?.level ?? 1;
}

export function detectMagickArcherPath(actor) {
  const sub = actor?.items?.find(
    i => i.type === "subclass" && (i.system?.classIdentifier === "magick-archer" || /voie du ricochet|voie du rivet|voie de l'[eé]l[eé]mentaliste|voie du martyr/i.test(i.name ?? ""))
  );
  if (!sub) return null;
  const id = (sub.system?.identifier || sub.name || "").toLowerCase();
  if (id.includes("ricochet")) return "ricochet";
  if (id.includes("rivet")) return "rivet";
  if (id.includes("elementaliste") || id.includes("élémentaliste")) return "elementaliste";
  if (id.includes("martyr")) return "martyr";
  return null;
}

function getIntMod(actor) {
  return actor?.system?.abilities?.int?.mod ?? 0;
}

export function safeTargetKey(uuid) {
  return String(uuid ?? "").replace(/\./g, "_");
}

function resolveTargetUuid(key, entry) {
  return entry?.uuid ?? String(key ?? "").replace(/_/g, ".");
}

function sanitizeMap(mapObj, numericField) {
  const clean = {};
  let changed = false;
  for (const [k, v] of Object.entries(mapObj ?? {})) {
    if (v && typeof v[numericField] === "number" && v[numericField] > 0 && !k.includes(".")) {
      clean[k] = v;
    } else {
      changed = true;
    }
  }
  return { clean, changed };
}

async function saveMagickArcherState(actor, nextState) {
  await actor.update({ [`flags.${MODULE_ID}.==${MA_FLAG_KEY}`]: nextState });
}

export async function getOrInitMagickArcherState(actor) {
  let state = actor.getFlag(MODULE_ID, MA_FLAG_KEY);
  const level = getActorMagickArcherLevel(actor);
  const prog = getMagickArcherProgression(level);
  const detectedPath = level >= 3 ? (detectMagickArcherPath(actor) ?? "none") : "none";

  if (!state || typeof state.etherCurrent !== "number") {
    state = buildInitialMagickArcherState(level, detectedPath);
    await saveMagickArcherState(actor, state);
    return state;
  }

  const locksCheck = sanitizeMap(state.currentLocks, "locks");
  const rivetsCheck = sanitizeMap(state.explosiveRivets, "stacks");

  const needsSync =
    state.etherMax !== prog.etherMax ||
    state.maxLocks !== prog.maxLocks ||
    state.selectedPath !== detectedPath ||
    locksCheck.changed ||
    rivetsCheck.changed;

  if (needsSync) {
    state = foundry.utils.deepClone(state);
    state.etherMax = prog.etherMax;
    state.etherCurrent = Math.min(state.etherCurrent, prog.etherMax);
    state.maxLocks = prog.maxLocks;
    state.selectedPath = detectedPath;
    state.currentLocks = locksCheck.clean;
    state.explosiveRivets = rivetsCheck.clean;
    await saveMagickArcherState(actor, state);
  }

  return state;
}

async function removeTaggedEffect(actor, flagTag) {
  if (!actor?.isOwner) return;
  const ids = actor.effects
    .filter(e => e.getFlag(MODULE_ID, "maEffectTag") === flagTag)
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
    duration: rounds ? { value: rounds, units: "rounds", expiry: "turnStart" } : {},
    flags: { [MODULE_ID]: { maEffectTag: flagTag, ...extraFlags } }
  }]);
}

export async function syncEtherItemUses(actor, state) {
  if (!actor?.isOwner || !state) return;
  const item = actor.items?.find(
    i => i.type === "feat" && (i.system?.identifier === "carquois-ether" || /carquois d'[eé]ther/i.test(i.name ?? ""))
  );
  if (!item) return;
  const maxUses = Number(item.system?.uses?.max) || state.etherMax;
  const targetSpent = Math.max(0, maxUses - Math.min(maxUses, state.etherCurrent ?? 0));
  if ((item.system?.uses?.spent ?? 0) !== targetSpent) {
    await item.update({ "system.uses.spent": targetSpent });
  }
}

export async function setSelectedElement(actor, elementId) {
  if (!MA_ELEMENTS[elementId]) return null;
  const state = foundry.utils.deepClone(await getOrInitMagickArcherState(actor));
  state.selectedElement = elementId;
  await saveMagickArcherState(actor, state);
  return state;
}

export async function addLock(actor, targetToken = null) {
  const target = targetToken ?? game.user?.targets?.first() ?? null;
  if (!target?.actor) {
    ui?.notifications?.warn("Ciblez un token pour poser un Verrou Arcanique !");
    return null;
  }
  const state = await getOrInitMagickArcherState(actor);
  const targetUuid = target.document?.uuid ?? target.actor.uuid;
  const key = safeTargetKey(targetUuid);
  const res = computeAddLock(state, key, target.name);
  if (!res.ok) {
    ui?.notifications?.warn(res.reason);
    return null;
  }
  res.nextState.currentLocks[key].uuid = targetUuid;
  await saveMagickArcherState(actor, res.nextState);
  return res;
}

export async function removeLock(actor, targetKeyOrUuid) {
  const state = await getOrInitMagickArcherState(actor);
  const key = state.currentLocks?.[targetKeyOrUuid] ? targetKeyOrUuid : safeTargetKey(targetKeyOrUuid);
  const res = computeRemoveLock(state, key);
  if (res.ok) await saveMagickArcherState(actor, res.nextState);
  return res;
}

export async function clearLocks(actor) {
  const state = foundry.utils.deepClone(await getOrInitMagickArcherState(actor));
  state.currentLocks = {};
  await saveMagickArcherState(actor, state);
  return state;
}

/**
 * Tire la salve verrouillée : exécute un vrai jet d'attaque magique (INT) par verrou (ignore abris 1/2 et 3/4),
 * calcule les dégâts élémentaires par cible, crédite +1 Éther (1×/tour) si tous les verrous touchent ou sur critique.
 */
export async function fireLockedSalvo(actor) {
  const state = await getOrInitMagickArcherState(actor);
  const totalLocks = getTotalLocksCount(state);
  if (totalLocks <= 0) {
    ui?.notifications?.warn("Aucun Verrou posé ! Ciblez un ou plusieurs ennemis et ajoutez des Verrous.");
    return null;
  }

  const level = getActorMagickArcherLevel(actor);
  const prog = getMagickArcherProgression(level);
  const intMod = getIntMod(actor);
  const pb = actor.system?.attributes?.prof ?? 2;
  const atkBonus = intMod + pb;
  const el = MA_ELEMENTS[state.selectedElement] ?? MA_ELEMENTS.cold;

  const lines = [];
  let totalHits = 0;
  let anyCrit = false;

  for (const [key, entry] of Object.entries(state.currentLocks)) {
    let targetAc = null;
    let tActor = null;
    const realUuid = resolveTargetUuid(key, entry);
    try {
      const doc = await fromUuid(realUuid);
      tActor = doc?.actor ?? doc;
      targetAc = tActor?.system?.attributes?.ac?.value ?? null;
    } catch { /* ignore */ }

    let targetHits = 0;
    let targetDmg = 0;
    const shotDetails = [];

    for (let i = 0; i < entry.locks; i++) {
      const atkRoll = await new Roll("1d20 + @atk", { atk: atkBonus }).evaluate();
      const d20 = atkRoll.dice?.[0]?.total ?? 10;
      const isCrit = d20 === 20;
      const isFumble = d20 === 1;
      const isHit = isCrit || (!isFumble && (targetAc === null || atkRoll.total >= targetAc));

      if (isHit) {
        totalHits++;
        targetHits++;
        if (isCrit) anyCrit = true;
        // 1er verrou sur la cible ajoute +Mod. INT ; les verrous suivants ajoutent le Dé de Trait Magique
        const diceMatch = prog.boltDie.match(/^(\d+)d(\d+)$/i);
        const num = (diceMatch ? Number(diceMatch[1]) : 1) * (isCrit ? 2 : 1);
        const faces = diceMatch ? Number(diceMatch[2]) : 6;
        const dmgFormula = i === 0 ? `${num}d${faces} + @int` : `${num}d${faces}`;
        const dmgRoll = await new Roll(dmgFormula, { int: Math.max(0, intMod) }).evaluate();
        const dmgVal = Math.max(1, dmgRoll.total);
        targetDmg += dmgVal;
        shotDetails.push(`${atkRoll.total}${isCrit ? "💥" : "✓"} (${dmgVal})`);
      } else {
        shotDetails.push(`${atkRoll.total}✗`);
      }
    }

    let hpTag = "";
    if (targetDmg > 0 && tActor) {
      const dmgRes = await applyDamageToActor(tActor, targetDmg);
      if (dmgRes.applied) hpTag = ` <em>(❤️ ${dmgRes.hpAfter} PV rest.)</em>`;
    }

    lines.push(
      `<li><strong>${foundry.utils.escapeHTML(entry.name)}</strong> (${entry.locks} verrou${entry.locks > 1 ? "s" : ""}${targetAc !== null ? `, CA ${targetAc}` : ""}) : [${shotDetails.join(", ")}] → <strong>${targetDmg} dégâts ${el.label}</strong> (${targetHits}/${entry.locks} touches)${hpTag}</li>`
    );
  }

  const next = foundry.utils.deepClone(state);
  next.currentLocks = {};

  let regenNote = "";
  const perfectSalvo = totalHits === totalLocks;
  if ((perfectSalvo || anyCrit) && !next.perfectSalvoRegenUsedThisTurn && next.etherCurrent < next.etherMax) {
    next.etherCurrent = Math.min(next.etherMax, next.etherCurrent + 1);
    next.perfectSalvoRegenUsedThisTurn = true;
    regenNote = `<p><small>✨ <strong>Salve parfaite / Critique :</strong> +1 Charge d'Éther récupérée (${next.etherCurrent}/${next.etherMax}) !</small></p>`;
  }

  await saveMagickArcherState(actor, next);
  await syncEtherItemUses(actor, next);

  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `
      <div class="ma-chat-card" style="border-left-color: ${el.color};">
        <h3>🏹 Salve Verrouillée (${el.icon} ${el.label}) — ${actor.name}</h3>
        <p><small>Ignore les abris 1/2 et 3/4 • Bonus d'attaque magique (INT) : +${atkBonus}</small></p>
        <ul>${lines.join("")}</ul>
        ${regenNote}
      </div>
    `
  });

  return next;
}

/**
 * Plante un Rivet Explosif (1 Éther) sur la cible + Active Effect visible.
 */
export async function plantExplosiveRivet(actor, targetToken = null, { free = false } = {}) {
  const target = targetToken ?? game.user?.targets?.first() ?? null;
  if (!target?.actor) {
    ui?.notifications?.warn("Ciblez un ennemi pour planter un Rivet Explosif !");
    return null;
  }
  const state = await getOrInitMagickArcherState(actor);
  let workingState = state;
  if (!free) {
    const spent = computeSpendEther(state, 1);
    if (!spent.ok) {
      ui?.notifications?.warn(spent.reason);
      return null;
    }
    workingState = spent.nextState;
  }

  const targetUuid = target.document?.uuid ?? target.actor.uuid;
  const key = safeTargetKey(targetUuid);
  const res = computePlantRivet(workingState, key, target.name, 1);
  res.nextState.explosiveRivets[key].uuid = targetUuid;
  await saveMagickArcherState(actor, res.nextState);
  await syncEtherItemUses(actor, res.nextState);

  if (target.actor.isOwner) {
    await applyTimedEffect(target.actor, {
      flagTag: "explosive-rivet",
      name: `Rivet Explosif (${res.stacks}/${res.maxRivets})`,
      img: "icons/magic/fire/explosion-fireball-medium-orange.webp",
      changes: [],
      rounds: 10,
      extraFlags: { rivetOwnerId: actor.id, rivetStacks: res.stacks }
    });
  }

  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p>🔥 <strong>Rivet Explosif</strong> planté sur <strong>${foundry.utils.escapeHTML(target.name)}</strong> (${res.stacks}/${res.maxRivets}) ! Détonera dès qu'un allié le frappera (cliquez sur <em>Détoner</em>).</p>`
  });

  return res;
}

/**
 * Détonne les Rivets Explosifs sur une cible (dégâts de Feu cumulés + retrait Active Effect).
 */
export async function detonateRivets(actor, targetKeyOrUuid) {
  const state = await getOrInitMagickArcherState(actor);
  const key = state.explosiveRivets?.[targetKeyOrUuid] ? targetKeyOrUuid : safeTargetKey(targetKeyOrUuid);
  const prevEntry = state.explosiveRivets?.[key];
  const res = computeDetonateRivets(state, key);
  if (!res.ok) {
    ui?.notifications?.warn(res.reason);
    return null;
  }
  await saveMagickArcherState(actor, res.nextState);

  let targetActor = null;
  try {
    const doc = await fromUuid(resolveTargetUuid(key, prevEntry));
    targetActor = doc?.actor ?? doc;
    if (targetActor?.isOwner) {
      await removeTaggedEffect(targetActor, "explosive-rivet");
    }
  } catch { /* ignore */ }

  const intMod = Math.max(0, getIntMod(actor));
  const roll = await new Roll(`${res.formula} + @int`, { int: intMod }).evaluate();
  const dmgRes = targetActor ? await applyDamageToActor(targetActor, roll.total) : { applied: false };
  const hpNote = dmgRes.applied ? `<br><small>❤️ <strong>${foundry.utils.escapeHTML(res.targetName)}</strong> : −${dmgRes.dmg} PV (${dmgRes.hpAfter} PV rest.)</small>` : "";
  const chainNote = state.selectedPath === "rivet"
    ? "<br><small>🔥 Voie du Rivet Ardent : explosion en chaîne de Feu à 5 ft autour de la cible !</small>"
    : "";

  await roll.toMessage({
    speaker: ChatMessage.getSpeaker({ actor }),
    flavor: `💥🔥 <strong>DÉTONATION RIVET EXPLOSIF — ${foundry.utils.escapeHTML(res.targetName)}</strong> (${res.stacks} rivet(s) : ${res.formula} + ${intMod} INT) — Dégâts de <strong>Feu</strong> !${hpNote}${chainNote}`
  });

  return res;
}

/**
 * Flèche à Ricochet (2 Éther) : dégâts de Foudre démultipliés en espace clos / donjon !
 */
export async function fireRicochet(actor, isEnclosedSpace = false) {
  const state = await getOrInitMagickArcherState(actor);
  const spent = computeSpendEther(state, 2);
  if (!spent.ok) {
    ui?.notifications?.warn(spent.reason);
    return null;
  }
  await saveMagickArcherState(actor, spent.nextState);
  await syncEtherItemUses(actor, spent.nextState);

  const isRicochetPath = spent.nextState.selectedPath === "ricochet";
  const diceCount = isEnclosedSpace ? (isRicochetPath ? 6 : 5) : (isRicochetPath ? 4 : 3);
  const intMod = Math.max(0, getIntMod(actor));
  const dc = 8 + (actor.system?.attributes?.prof ?? 2) + intMod;
  const roll = await new Roll(`${diceCount}d8 + @int`, { int: intMod }).evaluate();
  const hpNote = await applyDamageToTargets(game.user?.targets, roll.total);

  await roll.toMessage({
    speaker: ChatMessage.getSpeaker({ actor }),
    flavor: `⚡🏹 <strong>FLÈCHE À RICOCHET (${isEnclosedSpace ? "ESPACE CLOS / DONJON" : "Terrain ouvert"})</strong> — ${diceCount}d8 + ${intMod} dégâts de <strong>Foudre</strong> (JS DEX DD ${dc} moitié, rebondit entre les ennemis à 20 ft) !${hpNote}`
  });

  return spent.nextState;
}

/**
 * Flèche de Rétablissement (1 Éther) : soigne un allié à 60 ft, purge 1 condition mineure ou relève à 0 PV.
 */
export async function fireRecoveryArrow(actor, allyToken = null) {
  const state = await getOrInitMagickArcherState(actor);
  const spent = computeSpendEther(state, 1);
  if (!spent.ok) {
    ui?.notifications?.warn(spent.reason);
    return null;
  }
  await saveMagickArcherState(actor, spent.nextState);
  await syncEtherItemUses(actor, spent.nextState);

  const ally = allyToken ?? game.user?.targets?.first() ?? null;
  const level = getActorMagickArcherLevel(actor);
  const prog = getMagickArcherProgression(level);
  const intMod = Math.max(1, getIntMod(actor));
  const isElem = spent.nextState.selectedPath === "elementaliste";
  const formula = isElem ? `2d8 + ${intMod}` : `${prog.boltDie} + ${intMod}`;
  const roll = await new Roll(formula).evaluate();
  const healVal = Math.max(1, roll.total);

  const healTarget = ally?.actor ?? actor;
  const targetCurHp = healTarget?.system?.attributes?.hp?.value ?? 1;
  const isStabilizeOnly = level < 5 && targetCurHp <= 0;

  let hpNote = "";
  if (isStabilizeOnly) {
    hpNote = `<br><small>🩹 <strong>${foundry.utils.escapeHTML(ally?.name ?? actor.name)}</strong> est à 0 PV : <strong>stabilisé uniquement</strong> (le relèvement à 0 PV se débloque au niveau 5).</small>`;
  } else {
    const healRes = await applyHealingToActor(healTarget, healVal);
    if (healRes.applied) {
      hpNote = `<br><small>💚 <strong>${foundry.utils.escapeHTML(ally?.name ?? actor.name)}</strong> : +${healRes.healed} PV (${healRes.hpAfter}/${healRes.effMax} PV)</small>`;
    }
  }

  const tierExtras = [];
  if (level >= 5) tierExtras.push("peut relever à 0 PV");
  if (level >= 9) tierExtras.push("purge 1 état mineur pour +1 Éther");
  const extraLabel = tierExtras.length ? ` (${tierExtras.join(", ")})` : "";

  await roll.toMessage({
    speaker: ChatMessage.getSpeaker({ actor }),
    flavor: `💚🏹 <strong>FLÈCHE DE RÉTABLISSEMENT (60 ft)</strong>${ally ? ` → <strong>${foundry.utils.escapeHTML(ally.name)}</strong>` : ""} : ${isStabilizeOnly ? "<strong>Stabilise</strong> l'allié à 0 PV" : `restaure <strong>+${healVal} PV</strong>`}${extraLabel} !${hpNote}${isElem ? "<br><small>✨ Voie de l'Élémentaliste : peut verrouiller jusqu'à 2 alliés simultanément !</small>" : ""}`
  });

  return spent.nextState;
}

/**
 * Trait du Martyr (Niv. 11+) : sacrifie des PV max réels (`hp.tempmax`) jusqu'au prochain Repos long
 * pour déchaîner une pluie de traits dévastatrice sur toutes les cibles verrouillées !
 */
export async function castMartyrBolt(actor, hpSacrificed) {
  const state = await getOrInitMagickArcherState(actor);
  const level = getActorMagickArcherLevel(actor);
  const res = computeMartyrBolt(state, level, hpSacrificed);
  if (!res.ok) {
    ui?.notifications?.warn(res.reason);
    return null;
  }

  await saveMagickArcherState(actor, res.nextState);

  // Active Effect réduisant réellement `system.attributes.hp.tempmax` jusqu'au Repos long
  await applyTimedEffect(actor, {
    flagTag: "martyr-hp-penalty",
    name: `Sacrifice du Martyr (${res.totalPenalty} PV max jusqu'au Repos long)`,
    img: "icons/magic/life/heart-glowing-red.webp",
    changes: [{ key: "system.attributes.hp.tempmax", type: "add", value: String(res.totalPenalty) }],
    rounds: null
  });

  const intMod = Math.max(0, getIntMod(actor));
  const dc = 8 + (actor.system?.attributes?.prof ?? 4) + intMod;
  const roll = await new Roll(`${res.formula} + @int`, { int: intMod }).evaluate();
  const hpNote = await applyDamageToTargets(game.user?.targets, roll.total);

  await roll.toMessage({
    speaker: ChatMessage.getSpeaker({ actor }),
    flavor: `🩸🏹 <strong>TRAIT DU MARTYR — ${actor.name}</strong> (${res.sacrificed} PV max sacrifiés, pénalité cumulée : <strong>${res.totalPenalty} PV max</strong> jusqu'au Repos long) !<br>Pluie de traits sur toutes les cibles verrouillées : <strong>${res.formula} + ${intMod}</strong> dégâts <strong>Radiants / Force</strong> (JS DEX DD ${dc} moitié) !${hpNote}`
  });

  return res;
}

export async function handleMagickArcherTurnStart(actor) {
  if (!hasMagickArcherClass(actor)) return;
  const state = foundry.utils.deepClone(await getOrInitMagickArcherState(actor));
  state.perfectSalvoRegenUsedThisTurn = false;
  await actor.setFlag(MODULE_ID, MA_FLAG_KEY, state);
}

export async function handleMagickArcherTurnEnd(actor) {
  if (!hasMagickArcherClass(actor)) return;
  const state = foundry.utils.deepClone(await getOrInitMagickArcherState(actor));
  if (Object.keys(state.currentLocks ?? {}).length > 0) {
    state.currentLocks = {};
    await saveMagickArcherState(actor, state);
  }
}

export async function handleMagickArcherCombatEnd(actor) {
  if (!hasMagickArcherClass(actor)) return;
  const state = foundry.utils.deepClone(await getOrInitMagickArcherState(actor));
  state.currentLocks = {};
  state.explosiveRivets = {};
  state.perfectSalvoRegenUsedThisTurn = false;
  await saveMagickArcherState(actor, state);
}

export async function handleMagickArcherRest(actor, isLongRest) {
  if (!hasMagickArcherClass(actor)) return null;
  const state = foundry.utils.deepClone(await getOrInitMagickArcherState(actor));
  state.etherCurrent = state.etherMax;
  state.perfectSalvoRegenUsedThisTurn = false;
  if (isLongRest) {
    state.martyrMaxHpPenalty = 0;
    await removeTaggedEffect(actor, "martyr-hp-penalty");
  }
  await actor.setFlag(MODULE_ID, MA_FLAG_KEY, state);
  await syncEtherItemUses(actor, state);
  return state;
}

export { MAGICK_ARCHER_PATHS, MA_ELEMENTS };
