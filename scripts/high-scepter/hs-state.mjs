/**
 * Gestion de l'état Foundry VTT du Haut Sceptre (`flags["dnd5e-classes-homebrew"].highScepterState`),
 * Active Effects v2 (Lame de Ruine sur cible, Glissement Mirage), MeasuredTemplate Éclipse,
 * et automatisations des 4 Voies.
 */

import {
  HIGH_SCEPTER_PATHS,
  ECLIPSE_COST,
  getHighScepterProgression,
  buildInitialHighScepterState,
  computeAddMagick,
  computeSpendMagick,
  computeApplyRuinStack,
  computeDetonateRuin,
  computeCastEclipse,
  computeHighScepterTurnStart
} from "./hs-engine.mjs";
import { applyDamageToActor } from "../ddon-hp-utils.mjs";

export const MODULE_ID = "dnd5e-classes-homebrew";
export const HS_FLAG_KEY = "highScepterState";

export function hasHighScepterClass(actor) {
  return Boolean(
    actor?.items?.find(
      i => i.type === "class" && (i.system?.identifier === "high-scepter" || /haut[- ]?sceptre|high[- ]?scepter/i.test(i.name ?? ""))
    )
  );
}

export function getActorHighScepterLevel(actor) {
  const cls = actor?.items?.find(
    i => i.type === "class" && (i.system?.identifier === "high-scepter" || /haut[- ]?sceptre|high[- ]?scepter/i.test(i.name ?? ""))
  );
  if (cls?.system?.levels) return cls.system.levels;
  return actor?.system?.details?.level ?? 1;
}

export function detectHighScepterPath(actor) {
  const sub = actor?.items?.find(
    i => i.type === "subclass" && (i.system?.classIdentifier === "high-scepter" || /voie de la ruine|voie de l'[eé]clipse|voie du mirage|voie du siphon/i.test(i.name ?? ""))
  );
  if (!sub) return null;
  const id = (sub.system?.identifier || sub.name || "").toLowerCase();
  if (id.includes("ruine")) return "ruine";
  if (id.includes("eclipse") || id.includes("éclipse")) return "eclipse";
  if (id.includes("mirage")) return "mirage";
  if (id.includes("siphon")) return "siphon";
  return null;
}

function getIntMod(actor) {
  return actor?.system?.abilities?.int?.mod ?? 0;
}

function getPrimaryToken(actor) {
  return actor?.getActiveTokens?.()?.[0] ?? canvas.tokens?.controlled?.find(t => t.actor?.id === actor?.id) ?? null;
}

export function safeHsTargetKey(uuid) {
  return String(uuid ?? "").replace(/\./g, "_");
}

function resolveHsUuid(key, entry) {
  return entry?.uuid ?? String(key ?? "").replace(/_/g, ".");
}

async function saveHighScepterState(actor, nextState) {
  await actor.update({ [`flags.${MODULE_ID}.==${HS_FLAG_KEY}`]: nextState });
}

export async function getOrInitHighScepterState(actor) {
  let state = actor.getFlag(MODULE_ID, HS_FLAG_KEY);
  const level = getActorHighScepterLevel(actor);
  const prog = getHighScepterProgression(level);
  const detectedPath = level >= 3 ? (detectHighScepterPath(actor) ?? "none") : "none";

  if (!state || typeof state.magickCurrent !== "number") {
    state = buildInitialHighScepterState(level, detectedPath);
    await saveHighScepterState(actor, state);
    return state;
  }

  const cleanMarks = {};
  let marksChanged = false;
  for (const [k, v] of Object.entries(state.ruinMarks ?? {})) {
    if (v && typeof v.stacks === "number" && v.stacks > 0 && !k.includes(".")) {
      cleanMarks[k] = v;
    } else {
      marksChanged = true;
    }
  }

  const maxStacks = prog.maxRuinStacks + (detectedPath === "ruine" && level >= 6 ? 1 : 0);
  const needsSync =
    state.magickMax !== prog.magickMax ||
    state.maxRuinStacks !== maxStacks ||
    state.selectedPath !== detectedPath ||
    marksChanged;

  if (needsSync) {
    state = foundry.utils.deepClone(state);
    state.magickMax = prog.magickMax;
    state.magickCurrent = Math.min(state.magickCurrent, prog.magickMax);
    state.maxRuinStacks = maxStacks;
    state.selectedPath = detectedPath;
    state.ruinMarks = cleanMarks;
    await saveHighScepterState(actor, state);
  }

  return state;
}

async function removeTaggedEffect(actor, flagTag) {
  if (!actor?.isOwner) return;
  const ids = actor.effects
    .filter(e => e.getFlag(MODULE_ID, "hsEffectTag") === flagTag)
    .map(e => e.id);
  if (ids.length) {
    await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
  }
}

async function applyTimedEffect(actor, { flagTag, name, img, changes, rounds = 10 }) {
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
    flags: { [MODULE_ID]: { hsEffectTag: flagTag } }
  }]);
}

export async function syncMagickItemUses(actor, state) {
  if (!actor?.isOwner || !state) return;
  const item = actor.items?.find(
    i => i.type === "feat" && (i.system?.identifier === "jauge-magique" || /jauge magique/i.test(i.name ?? ""))
  );
  if (!item) return;
  const maxUses = Number(item.system?.uses?.max) || state.magickMax;
  const targetSpent = Math.max(0, maxUses - Math.min(maxUses, state.magickCurrent ?? 0));
  if ((item.system?.uses?.spent ?? 0) !== targetSpent) {
    await item.update({ "system.uses.spent": targetSpent });
  }
}

/**
 * Ajoute des points à la Jauge Magique (bloque si verrou post-Éclipse actif).
 */
export async function addMagick(actor, amount = 1, source = "Coup d'épée") {
  const state = await getOrInitHighScepterState(actor);
  const { nextState, gained, locked } = computeAddMagick(state, amount);
  if (locked) {
    ui?.notifications?.warn(`🌑 Verrou post-Éclipse actif : impossible de générer de la Jauge Magique avant le tour suivant.`);
    return { nextState: state, gained: 0, locked: true };
  }
  await actor.setFlag(MODULE_ID, HS_FLAG_KEY, nextState);
  await syncMagickItemUses(actor, nextState);

  if (gained > 0) {
    ui?.notifications?.info(`🔮 ${actor.name} : +${gained} Magie (${nextState.magickCurrent}/${nextState.magickMax}) — ${source}`);
  }
  return { nextState, gained, locked: false };
}

/**
 * Dépense des points de Jauge Magique pour un Art Magique.
 */
export async function spendMagick(actor, cost, skillName = "Tissage Instantané") {
  const state = await getOrInitHighScepterState(actor);
  const res = computeSpendMagick(state, cost);
  if (!res.ok) {
    ui?.notifications?.warn(`${skillName} : ${res.reason}`);
    return false;
  }
  await actor.setFlag(MODULE_ID, HS_FLAG_KEY, res.nextState);
  await syncMagickItemUses(actor, res.nextState);
  return true;
}

/**
 * Pose ou renforce une marque de Lame de Ruine (Ruin Blade) sur le token ciblé.
 * Coûte 2 pts Magiques lors de l'activation (ou gratuit lors du renforcement automatique sur touche d'épée).
 */
export async function applyRuinStack(actor, targetToken = null, stacksToAdd = 1, { free = false } = {}) {
  const target = targetToken ?? game.user?.targets?.first() ?? null;
  if (!target?.actor) {
    ui?.notifications?.warn("Ciblez un ennemi pour planter une Lame de Ruine !");
    return null;
  }

  if (!free) {
    const paid = await spendMagick(actor, 2, "Lame de Ruine");
    if (!paid) return null;
  }

  const state = await getOrInitHighScepterState(actor);
  const targetUuid = target.document?.uuid ?? target.actor.uuid;
  const key = safeHsTargetKey(targetUuid);
  const bonusStacks = (!free && state.selectedPath === "ruine") ? 2 : stacksToAdd;
  const res = computeApplyRuinStack(state, key, target.name, bonusStacks);
  res.nextState.ruinMarks[key].uuid = targetUuid;
  await saveHighScepterState(actor, res.nextState);

  if (target.actor.isOwner) {
    await applyTimedEffect(target.actor, {
      flagTag: "ruin-blade-mark",
      name: `Lame de Ruine (${res.stacks}/${res.maxStacks})`,
      img: "icons/magic/unholy/strike-blade-purple.webp",
      changes: [],
      rounds: 10
    });
  }

  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `
      <div class="hs-chat-card is-ruin">
        <h4>🗡️ Lame de Ruine — ${foundry.utils.escapeHTML(target.name)}</h4>
        <p>Marques accumulées : <strong>${res.stacks} / ${res.maxStacks}</strong>${free ? " <em>(renforcée au contact)</em>" : ""}.</p>
      </div>
    `
  });

  return res;
}

/**
 * Détonne toutes les marques de Lame de Ruine sur une cible précise :
 * Lance automatiquement `stacks * dé de Ruine + Mod. INT` dégâts de Force/Nécrotique et nettoie l'Active Effect.
 */
export async function detonateRuinBlades(actor, targetKeyOrUuid) {
  const state = await getOrInitHighScepterState(actor);
  const level = getActorHighScepterLevel(actor);
  const prog = getHighScepterProgression(level);
  const intMod = Math.max(0, getIntMod(actor));

  const key = state.ruinMarks?.[targetKeyOrUuid] ? targetKeyOrUuid : safeHsTargetKey(targetKeyOrUuid);
  const prevEntry = state.ruinMarks?.[key];
  const res = computeDetonateRuin(state, key, prog.ruinDie);
  if (!res.ok) {
    ui?.notifications?.warn(res.reason);
    return null;
  }

  await saveHighScepterState(actor, res.nextState);

  // Nettoie l'Active Effect sur la cible et récupère l'acteur cible pour appliquer les dégâts
  let targetActor = null;
  try {
    const doc = await fromUuid(resolveHsUuid(key, prevEntry));
    targetActor = doc?.actor ?? doc;
    if (targetActor?.isOwner) {
      await removeTaggedEffect(targetActor, "ruin-blade-mark");
    }
  } catch { /* ignore */ }

  const fullFormula = intMod > 0 ? `${res.formula} + ${intMod}` : res.formula;
  const roll = await new Roll(fullFormula).evaluate();
  const dmgRes = targetActor ? await applyDamageToActor(targetActor, roll.total) : { applied: false };
  const hpNote = dmgRes.applied ? `<br><small>❤️ <strong>${foundry.utils.escapeHTML(res.targetName)}</strong> : −${dmgRes.dmg} PV (${dmgRes.hpAfter} PV rest.)</small>` : "";
  const isRuineChain = state.selectedPath === "ruine" && level >= 6;

  await roll.toMessage({
    speaker: ChatMessage.getSpeaker({ actor }),
    flavor: `💥 <strong>DÉTONATION LAME DE RUINE — ${foundry.utils.escapeHTML(res.targetName)}</strong> (${res.stacks} marque(s) × ${prog.ruinDie}${intMod > 0 ? ` + ${intMod} INT` : ""}) — Dégâts <strong>Nécrotiques (Ténèbres)</strong> !${hpNote}${isRuineChain ? "<br><small>⚡ Voie de la Ruine : les ennemis adjacents (5 ft) subissent la moitié des dégâts !</small>" : ""}`
  });

  return { nextState: res.nextState, total: roll.total };
}

/**
 * Détonne simultanément toutes les cibles marquées par Ruin Blade.
 */
export async function detonateAllRuinBlades(actor) {
  const state = await getOrInitHighScepterState(actor);
  const uuids = Object.keys(state.ruinMarks ?? {});
  if (!uuids.length) {
    ui?.notifications?.warn("Aucune cible marquée par Lame de Ruine.");
    return;
  }
  for (const uuid of uuids) {
    await detonateRuinBlades(actor, uuid);
  }
}

/**
 * Réaction Glissement Mirage (Mirage Shift) : téléportation 10/15 ft + bonus CA (+BM) ; +2 Magie si esquive réussie.
 */
export async function triggerMirageShift(actor, dodgedAttack = false) {
  const state = foundry.utils.deepClone(await getOrInitHighScepterState(actor));
  const level = getActorHighScepterLevel(actor);
  const prog = getHighScepterProgression(level);
  const pb = actor.system?.attributes?.prof ?? 2;

  state.mirageUsedThisRound = true;
  await actor.setFlag(MODULE_ID, HS_FLAG_KEY, state);

  await applyTimedEffect(actor, {
    flagTag: "mirage-shift-ac",
    name: `Glissement Mirage (+${pb} CA)`,
    img: "icons/magic/defensive/illusion-evasion-echo-purple.webp",
    changes: [{ key: "system.attributes.ac.bonus", type: "add", value: String(pb) }],
    rounds: 1
  });

  let magickNote = "";
  if (dodgedAttack) {
    const added = await addMagick(actor, 2, "Esquive Parfaite (Glissement Mirage)");
    if (added.gained > 0) {
      magickNote = ` • <strong>+${added.gained} Magie</strong> (${added.nextState.magickCurrent}/${added.nextState.magickMax}) !`;
    }
  }

  const mirageBonus = state.selectedPath === "mirage"
    ? `<br><small>👻 Voie du Mirage : votre image rémanente reste sur place (explose pour <code>${prog.ruinDie} + INT</code> Force si touchée).</small>`
    : "";

  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p>✨ <strong>Glissement Mirage (Réaction) — ${actor.name} :</strong> téléportation de <strong>${prog.mirageRangeFt} ft</strong>, +${pb} CA (ou Avantage JS DEX)${magickNote}${mirageBonus}</p>`
  });
}

/**
 * Arme le Grand Finisher Éclipse (niv. 11+, vide la jauge >= 8, crée un MeasuredTemplate de 20 ft, détone au tour suivant).
 */
export async function castEclipse(actor) {
  const state = await getOrInitHighScepterState(actor);
  const level = getActorHighScepterLevel(actor);
  const res = computeCastEclipse(state, level);
  if (!res.ok) {
    ui?.notifications?.warn(res.reason);
    return null;
  }

  let templateId = null;
  if (canvas?.scene) {
    const targetTok = game.user?.targets?.first() ?? getPrimaryToken(actor);
    const x = targetTok ? targetTok.center.x : 400;
    const y = targetTok ? targetTok.center.y : 400;
    const radiusFt = state.selectedPath === "eclipse" ? 25 : 20;
    try {
      const [created] = await canvas.scene.createEmbeddedDocuments("MeasuredTemplate", [{
        t: "circle",
        user: game.user.id,
        x,
        y,
        direction: 0,
        distance: radiusFt,
        borderColor: "#a855f7",
        fillColor: "#1e1b4b",
        flags: { [MODULE_ID]: { eclipseOwnerId: actor.id } }
      }]);
      templateId = created?.id ?? null;
    } catch (err) {
      console.warn(`${MODULE_ID} | Impossible de créer le MeasuredTemplate d'Éclipse :`, err);
    }
  }

  const next = foundry.utils.deepClone(res.nextState);
  next.eclipseState.templateId = templateId;
  await actor.setFlag(MODULE_ID, HS_FLAG_KEY, next);
  await syncMagickItemUses(actor, next);

  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `
      <div class="hs-chat-card is-eclipse">
        <h3>🌑 ÉCLIPSE ARMÉE — ${actor.name}</h3>
        <p><strong>${res.spent} pts Magiques</strong> consumés ! Une singularité Lumière/Ténèbres s'ancre sur le champ de bataille et <strong>détonera au début de votre prochain tour</strong> !</p>
        <p><small>⚠️ Contrecoup : Jauge Magique à 0, génération verrouillée jusqu'au tour suivant la détonation.</small></p>
      </div>
    `
  });

  return next;
}

/**
 * Détonne la singularité d'Éclipse (10d10 Force/Radiant/Nécrotique, 12d10 Voie de l'Éclipse) et nettoie le template.
 */
export async function triggerEclipseDetonation(actor, templateId = null) {
  if (templateId && canvas?.scene) {
    try {
      const tpl = canvas.scene.templates?.get(templateId);
      if (tpl) await canvas.scene.deleteEmbeddedDocuments("MeasuredTemplate", [templateId]);
    } catch { /* ignore */ }
  }

  const state = await getOrInitHighScepterState(actor);
  const formula = state.selectedPath === "eclipse" ? "12d10" : "10d10";
  const roll = await new Roll(formula).evaluate();
  const dc = 8 + (actor.system?.attributes?.prof ?? 4) + getIntMod(actor);

  await roll.toMessage({
    speaker: ChatMessage.getSpeaker({ actor }),
    flavor: `🌑💥 <strong>DÉTONATION DE L'ÉCLIPSE — ${actor.name}</strong> ! Toutes les créatures dans la zone effectuent un <strong>JS CON DD ${dc}</strong> (moitié en cas de réussite) — Dégâts <strong>Radiants &amp; Nécrotiques</strong> !`
  });
}

export async function handleHighScepterCombatStart(actor) {
  if (!hasHighScepterClass(actor)) return;
  const level = getActorHighScepterLevel(actor);
  const prog = getHighScepterProgression(level);
  const state = foundry.utils.deepClone(await getOrInitHighScepterState(actor));
  state.magickCurrent = state.shortRestMagickReady ? prog.shortRestFloor : 0;
  state.shortRestMagickReady = false;
  state.ruinMarks = {};
  state.mirageUsedThisRound = false;
  state.eclipseState = { active: false, templateId: null, turnsLeft: 0, lockedGeneration: false };
  await actor.setFlag(MODULE_ID, HS_FLAG_KEY, state);
  await syncMagickItemUses(actor, state);
  if (state.magickCurrent > 0) {
    ui?.notifications?.info(`🔮 ${actor.name} démarre le combat avec ${state.magickCurrent} pts Magiques (Repos court) !`);
  }
}

export async function handleHighScepterCombatEnd(actor) {
  if (!hasHighScepterClass(actor)) return;
  const state = foundry.utils.deepClone(await getOrInitHighScepterState(actor));
  if (state.eclipseState?.templateId && canvas?.scene) {
    try {
      const tpl = canvas.scene.templates?.get(state.eclipseState.templateId);
      if (tpl) await canvas.scene.deleteEmbeddedDocuments("MeasuredTemplate", [state.eclipseState.templateId]);
    } catch { /* ignore */ }
  }
  state.magickCurrent = 0;
  state.ruinMarks = {};
  state.mirageUsedThisRound = false;
  state.eclipseState = { active: false, templateId: null, turnsLeft: 0, lockedGeneration: false };
  await actor.setFlag(MODULE_ID, HS_FLAG_KEY, state);
  await syncMagickItemUses(actor, state);
  await removeTaggedEffect(actor, "mirage-shift-ac");
}

export async function handleHighScepterTurnStart(actor) {
  if (!hasHighScepterClass(actor)) return;
  const state = await getOrInitHighScepterState(actor);
  const prevTemplateId = state.eclipseState?.templateId ?? null;
  const { nextState, eclipseDetonated, unlockedGeneration } = computeHighScepterTurnStart(state);
  if (eclipseDetonated) nextState.eclipseState.templateId = null;
  await actor.setFlag(MODULE_ID, HS_FLAG_KEY, nextState);

  if (eclipseDetonated) {
    await triggerEclipseDetonation(actor, prevTemplateId);
  }
  if (unlockedGeneration) {
    ui?.notifications?.info(`🔮 ${actor.name} : verrou post-Éclipse levé, génération de Jauge Magique rétablie !`);
  }
}

export async function handleHighScepterRest(actor, isLongRest) {
  if (!hasHighScepterClass(actor)) return null;
  const state = foundry.utils.deepClone(await getOrInitHighScepterState(actor));
  state.shortRestMagickReady = true;
  if (isLongRest) {
    state.magickCurrent = 0;
    state.ruinMarks = {};
    state.eclipseState = { active: false, templateId: null, turnsLeft: 0, lockedGeneration: false };
  }
  await actor.setFlag(MODULE_ID, HS_FLAG_KEY, state);
  await syncMagickItemUses(actor, state);
  return state;
}

export { HIGH_SCEPTER_PATHS, ECLIPSE_COST };
