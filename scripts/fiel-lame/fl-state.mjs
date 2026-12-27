/**
 * Gestion de l'état Foundry VTT du Fiel-Lame (`flags["dnd5e-classes-homebrew"].fielLameState`),
 * Active Effects v2 (DT, SDT, Provocation) et fonctions d'automatisation.
 */

import {
  STYLE_RANKS,
  FIEL_LAME_PATHS,
  VIRTUOSE_STANCES,
  getFielLameProgression,
  computeStyledAttack,
  computeTaunt,
  computeDamageTaken,
  computeTurnStart,
  computeTurnEnd
} from "./fl-engine.mjs";
import { playStyleRankSound } from "./fl-audio.mjs";
import { onDevilTriggerTransform, syncFeatureUses, triggerGrimoireAutoAttacks } from "./fl-subclasses.mjs";

export const MODULE_ID = "dnd5e-classes-homebrew";
export const FL_FLAG_KEY = "fielLameState";

export const DT_DAMAGE_TYPES = Object.freeze({
  none: { type: "fire", label: "Feu" },
  virtuose: { type: "fire", label: "Feu" },
  neant: { type: "force", label: "Force" },
  grimoire: { type: "necrotic", label: "Nécrotique" },
  catalyseur: { type: "lightning", label: "Foudre" }
});

export function hasFielLameClass(actor) {
  return Boolean(
    actor?.items?.find(
      i => i.type === "class" && (i.system?.identifier === "fiel-lame" || /fiel[- ]?lame/i.test(i.name ?? ""))
    )
  );
}

export function getActorFielLameLevel(actor) {
  const cls = actor?.items?.find(
    i => i.type === "class" && (i.system?.identifier === "fiel-lame" || /fiel[- ]?lame/i.test(i.name ?? ""))
  );
  if (cls?.system?.levels) return cls.system.levels;
  return actor?.system?.details?.level ?? 1;
}

export function detectFielLamePath(actor) {
  const sub = actor?.items?.find(
    i => i.type === "subclass" && (i.system?.classIdentifier === "fiel-lame" || /voie du /i.test(i.name ?? ""))
  );
  if (!sub) return null;
  const id = (sub.system?.identifier || sub.name || "").toLowerCase();
  if (id.includes("virtuose") || id.includes("dante")) return "virtuose";
  if (id.includes("neant") || id.includes("néant") || id.includes("vergil")) return "neant";
  if (id.includes("catalyseur") || id.includes("nero")) return "catalyseur";
  if (id.includes("grimoire")) return "grimoire";
  return null;
}

export function getRegenMod(actor) {
  const cha = actor?.system?.abilities?.cha?.mod ?? 0;
  const con = actor?.system?.abilities?.con?.mod ?? 0;
  return Math.max(1, cha, con);
}

export function buildInitialFielLameState(level = 1, selectedPath = "none") {
  const prog = getFielLameProgression(level);
  return {
    styleRank: 0,
    styleCap: prog.styleCap,
    lastWeaponId: null,
    lastWeaponName: null,
    lastActionType: null,
    actedThisTurn: false,
    styleDieUsedThisTurn: false,
    critAdvantageSourceWeaponId: null,
    critAdvantageSourceWeaponName: null,
    dtCurrent: 0,
    dtMax: prog.dtMax,
    dtActive: false,
    sdtTurnsRemaining: 0,
    sdtBacklash: false,
    shortRestDtReady: false,
    selectedPath,
    activeStance: "swordmaster",
    royalGuardCharges: 0,
    concentration: 0,
    exceedLevel: 0,
    grimoireActive: false
  };
}

export async function getOrInitFielLameState(actor) {
  let state = actor.getFlag(MODULE_ID, FL_FLAG_KEY);
  const level = getActorFielLameLevel(actor);
  const prog = getFielLameProgression(level);
  const detectedPath = level >= 3 ? (detectFielLamePath(actor) ?? "none") : "none";

  if (!state || typeof state.styleRank !== "number") {
    state = buildInitialFielLameState(level, detectedPath);
    await actor.setFlag(MODULE_ID, FL_FLAG_KEY, state);
    return state;
  }

  const needsSync =
    state.styleCap !== prog.styleCap ||
    state.dtMax !== prog.dtMax ||
    state.selectedPath !== detectedPath;

  if (needsSync) {
    state = foundry.utils.deepClone(state);
    state.styleCap = prog.styleCap;
    state.styleRank = Math.min(state.styleRank, prog.styleCap);
    state.dtMax = prog.dtMax;
    state.dtCurrent = Math.min(state.dtCurrent, prog.dtMax);
    state.selectedPath = detectedPath;
    if (detectedPath !== "virtuose") {
      state.activeStance = null;
      state.activeStances = [];
      if (actor.isOwner) {
        const staleEffs = actor.effects.filter(e => e.getFlag(MODULE_ID, "flStanceId")).map(e => e.id);
        if (staleEffs.length) await actor.deleteEmbeddedDocuments("ActiveEffect", staleEffs);
        const staleFeats = actor.items.filter(i => i.getFlag(MODULE_ID, "flStanceId")).map(i => i.id);
        if (staleFeats.length) await actor.deleteEmbeddedDocuments("Item", staleFeats);
      }
    }
    await actor.setFlag(MODULE_ID, FL_FLAG_KEY, state);
  }

  return state;
}

/**
 * Crée un Active Effect v2 conforme au contrat dnd5e 6.x (_id 16 chars, type "base", statuses []).
 */
async function applyTimedEffect(actor, { flagTag, name, img, changes, rounds = 10 }) {
  await removeTaggedEffect(actor, flagTag);
  const effectData = {
    _id: foundry.utils.randomID(),
    name,
    img,
    type: "base",
    statuses: [],
    system: { changes },
    duration: { value: rounds, units: "rounds", expiry: "turnStart" },
    flags: { [MODULE_ID]: { flEffectTag: flagTag } }
  };
  await actor.createEmbeddedDocuments("ActiveEffect", [effectData]);
}

async function removeTaggedEffect(actor, flagTag) {
  const ids = actor.effects
    .filter(e => e.getFlag(MODULE_ID, "flEffectTag") === flagTag)
    .map(e => e.id);
  if (ids.length) {
    await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
  }
}

/**
 * Applique ou met à jour l'Active Effect v2 correspondant au rang de Style actuel (D → SSS) :
 * - Bonus de vitesse (B: +5 ft, A/S: +10 ft, SS: +15 ft, SSS: +20 ft)
 * - Seuil critique 19–20 dès le rang S (flags.dnd5e.weaponCriticalThreshold)
 * @param {Actor} actor
 * @param {number} styleRank
 */
export async function syncStyleRankEffect(actor, styleRank) {
  if (!actor?.isOwner) return;
  const rank = STYLE_RANKS[styleRank] ?? STYLE_RANKS[0];

  // Synchronise aussi la formule et le type de dégâts de l'activité "Dé de Style (1×/tour)" sur la fiche
  const styleItem = actor.items?.find(
    i => i.type === "feat" && (i.system?.identifier === "jauge-de-style" || /jauge de style/i.test(i.name ?? ""))
  );
  const styleAct = styleItem?.system?.activities?.get?.("actFlStyleDie001") ?? styleItem?.system?.activities?.actFlStyleDie001;
  if (styleItem && styleAct) {
    const flState = actor.getFlag(MODULE_ID, FL_FLAG_KEY);
    const dmgInfo = DT_DAMAGE_TYPES[flState?.selectedPath] ?? DT_DAMAGE_TYPES.none;
    const desiredFormula = rank.die ?? "0";
    const currentFormula = styleAct.damage?.parts?.[0]?.custom?.formula;
    const currentType = styleAct.damage?.parts?.[0]?.types?.[0];
    const critAllowed = Boolean(styleAct.damage?.critical?.allow);
    if (currentFormula !== desiredFormula || currentType !== dmgInfo.type || !critAllowed) {
      await styleItem.update({
        "system.activities.actFlStyleDie001.damage.critical.allow": true,
        "system.activities.actFlStyleDie001.damage.parts": [{
          number: null,
          denomination: null,
          bonus: "",
          types: [dmgInfo.type],
          custom: { enabled: true, formula: desiredFormula }
        }]
      });
    }
  }

  if (rank.index === 0) {
    await removeTaggedEffect(actor, "style-rank");
    return;
  }

  const changes = [];
  if (rank.speedBonus > 0) {
    changes.push({ key: "system.attributes.movement.walk", type: "add", value: String(rank.speedBonus) });
  }
  if (rank.critRange < 20) {
    changes.push({ key: "flags.dnd5e.weaponCriticalThreshold", type: "downgrade", value: String(rank.critRange) });
  }

  const iconByRank = {
    C: "icons/magic/lightning/bolt-blue.webp",
    B: "icons/skills/melee/blade-tip-energy-green.webp",
    A: "icons/magic/fire/barrier-wall-flame-ring-yellow.webp",
    S: "icons/creatures/magical/spirit-fire-orange.webp",
    SS: "icons/magic/fire/blast-jet-stream-embers-orange.webp",
    SSS: "icons/magic/control/buff-luck-fortune-rainbow.webp"
  };

  const parts = [];
  if (rank.die) parts.push(`+${rank.die} Style`);
  if (rank.speedBonus > 0) parts.push(`+${rank.speedBonus} ft`);
  if (rank.critRange < 20) parts.push("Crit 19–20");

  await applyTimedEffect(actor, {
    flagTag: "style-rank",
    name: `Style ${rank.letter} — ${rank.name} (${parts.join(", ")})`,
    img: iconByRank[rank.letter] ?? "icons/magic/fire/barrier-wall-flame-ring-yellow.webp",
    changes,
    rounds: 100
  });
}

/**
 * Synchronise automatiquement les charges affichées sur l'objet "Devil Trigger (DT)" de la fiche
 * avec `state.dtCurrent / state.dtMax` (respecte la règle dnd5e 6.x : muter `system.uses.spent`).
 * @param {Actor} actor
 * @param {object} state
 */
export async function syncDevilTriggerItemUses(actor, state) {
  if (!actor?.isOwner || !state || state.dtMax <= 0) return;
  const dtItem = actor.items?.find(
    i => i.type === "feat" && (i.system?.identifier === "devil-trigger-fl" || /^devil trigger/i.test(i.name ?? ""))
  );
  if (!dtItem) return;
  const maxUses = Number(dtItem.system?.uses?.max) || state.dtMax;
  const targetSpent = Math.max(0, maxUses - Math.min(maxUses, state.dtCurrent ?? 0));
  if ((dtItem.system?.uses?.spent ?? 0) !== targetSpent) {
    await dtItem.update({ "system.uses.spent": targetSpent });
  }
}

/**
 * Enregistre une attaque stylée (anti-spam + synergie critique + gain Style & DT).
 */
export async function registerStyledAttack(actor, weaponId, actionType = "weapon", isCrit = false, weaponName = "") {
  const state = await getOrInitFielLameState(actor);
  const res = computeStyledAttack(state, { weaponId, weaponName, actionType, isCrit });
  await actor.setFlag(MODULE_ID, FL_FLAG_KEY, res.nextState);
  await syncDevilTriggerItemUses(actor, res.nextState);
  if (res.nextState.selectedPath === "neant") {
    await syncFeatureUses(actor, "neant-concentration", res.nextState.concentration ?? 0);
  }
  if (res.styleDelta !== 0) {
    await syncStyleRankEffect(actor, res.nextState.styleRank);
  }

  // Annonceur sonore multijoueur lors d'une montée de rang
  if (res.styleDelta > 0) {
    playStyleRankSound(res.nextState.styleRank);
  }

  const badges = [];
  if (res.isStale) {
    badges.push(`<span class="fl-badge stale">⚠️ Anti-Spam (+0 Style)</span>`);
  } else {
    badges.push(`<span class="fl-badge up">🔥 Style ${res.rankInfo.letter} (${res.rankInfo.name})</span>`);
  }
  if (res.dtGain > 0) badges.push(`<span class="fl-badge dt">+${res.dtGain} Rune(s) DT (${res.nextState.dtCurrent}/${res.nextState.dtMax})</span>`);
  if (res.consumedCritAdvantage) badges.push(`<span class="fl-badge crit">⚡ Avantage Post-Critique consommé !</span>`);
  if (res.grantedCritAdvantage) badges.push(`<span class="fl-badge crit">💥 CRITIQUE ! Prochaine attaque avec une autre arme = Avantage</span>`);

  const dieNote = res.rankInfo.die ? `Dé de Style (1×/tour) : <strong>+${res.rankInfo.die}</strong>` : "Dé de Style : —";

  if (typeof ChatMessage !== "undefined") {
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      content: `
        <div class="fl-chat-card" style="border-left: 4px solid ${res.rankInfo.color}; padding-left: 8px;">
          <h3>⚔️ ${actor.name} — ${weaponName || weaponId}</h3>
          <div class="fl-chat-badges">${badges.join(" ")}</div>
          <p><small>${dieNote} • Seuil Critique : ${res.rankInfo.critRange === 19 ? "19–20" : "20"} • Mobilité : +${res.rankInfo.speedBonus} ft</small></p>
        </div>
      `
    });
  }

  return res;
}

/**
 * Détecte automatiquement les ennemis hostiles vivants à portée de mêlée (5 ft, adjacent orthogonal/diagonal)
 * autour du token du Fiel-Lame sur la scène active.
 * @param {Actor} actor
 * @returns {Array<{id: string, name: string}>}
 */
export function detectMeleeHostiles(actor) {
  if (!canvas?.scene) return [];
  const myTok = actor?.getActiveTokens?.()?.[0]
    ?? canvas.tokens?.controlled?.find(t => t.actor?.id === actor?.id)
    ?? null;
  if (!myTok) return [];

  const gridSize = canvas.grid?.size ?? 100;
  const myX1 = myTok.document?.x ?? myTok.x;
  const myY1 = myTok.document?.y ?? myTok.y;
  const myX2 = myX1 + (myTok.w ?? gridSize);
  const myY2 = myY1 + (myTok.h ?? gridSize);
  const tolerance = gridSize * 0.25;

  const found = [];
  for (const tok of canvas.tokens?.placeables ?? []) {
    if (tok.id === myTok.id) continue;
    if (tok.document?.hidden) continue;
    if (tok.document?.disposition !== CONST.TOKEN_DISPOSITIONS.HOSTILE) continue;
    const hp = tok.actor?.system?.attributes?.hp?.value;
    if (typeof hp === "number" && hp <= 0) continue;

    const tX1 = tok.document?.x ?? tok.x;
    const tY1 = tok.document?.y ?? tok.y;
    const tX2 = tX1 + (tok.w ?? gridSize);
    const tY2 = tY1 + (tok.h ?? gridSize);

    const gapX = Math.max(0, myX1 - tX2, tX1 - myX2);
    const gapY = Math.max(0, myY1 - tY2, tY1 - myY2);
    if (gapX <= tolerance && gapY <= tolerance) {
      found.push({ id: tok.id, name: tok.name });
    }
  }
  return found;
}

/**
 * Déclenche une Provocation (Taunt — Action Bonus) avec détection automatique des ennemis en mêlée.
 */
export async function triggerTaunt(actor, enemyCount = null) {
  const detected = enemyCount === null ? detectMeleeHostiles(actor) : null;
  const count = detected ? detected.length : Math.max(0, Number(enemyCount) || 0);

  const state = await getOrInitFielLameState(actor);
  const res = computeTaunt(state, count);
  await actor.setFlag(MODULE_ID, FL_FLAG_KEY, res.nextState);
  await syncDevilTriggerItemUses(actor, res.nextState);
  if (res.styleGain > 0) {
    await syncStyleRankEffect(actor, res.nextState.styleRank);
  }

  if (res.styleGain > 0) {
    playStyleRankSound(res.nextState.styleRank);
  }

  // Active Effect accordant automatiquement l'Avantage à la prochaine attaque ennemie contre ce Fiel-Lame
  await applyTimedEffect(actor, {
    flagTag: "taunt-vulnerable",
    name: "Provocation (Ouverture — Avantage ennemi)",
    img: "icons/skills/social/peace-luck-insult.webp",
    changes: [
      { key: "flags.midi-qol.grants.advantage.attack.all", type: "override", value: "1" }
    ],
    rounds: 1
  });

  const namesList = detected?.length
    ? ` (${detected.map(e => foundry.utils.escapeHTML(e.name)).join(", ")})`
    : "";

  if (typeof ChatMessage !== "undefined") {
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      content: `
        <div class="fl-chat-card" style="border-left: 4px solid ${res.rankInfo.color}; padding-left: 8px;">
          <h3>😈 Provocation — ${actor.name}</h3>
          <p>Ennemis détectés en mêlée : <strong>${count}</strong>${namesList} → Style <strong>${res.rankInfo.letter}</strong> (+${res.styleGain})${res.dtGain ? ` • +${res.dtGain} DT` : ""}.</p>
          <p><small>⚠️ La prochaine attaque ennemie contre ${actor.name} bénéficie automatiquement de l'<strong>Avantage</strong>.</small></p>
        </div>
      `
    });
  }

  return res;
}

/**
 * Active ou coupe le Devil Trigger (Action Bonus, min 3 runes pour activer, gratuit à couper).
 */
export async function toggleDevilTrigger(actor) {
  const state = await getOrInitFielLameState(actor);
  if (state.sdtTurnsRemaining > 0) {
    ui?.notifications?.warn("Sin Devil Trigger déjà actif !");
    return null;
  }

  const next = foundry.utils.deepClone(state);
  if (next.dtActive) {
    next.dtActive = false;
    await actor.setFlag(MODULE_ID, FL_FLAG_KEY, next);
    await removeTaggedEffect(actor, "devil-trigger");
    await onDevilTriggerTransform(actor, false);
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      content: `<p>🔥 <strong>${actor.name}</strong> coupe son <strong>Devil Trigger</strong> (${next.dtCurrent}/${next.dtMax} runes conservées).</p>`
    });
    return next;
  }

  if (next.dtCurrent < 3) {
    ui?.notifications?.warn("Il faut au moins 3 runes de DT pour activer le Devil Trigger.");
    return null;
  }

  next.dtActive = true;
  await actor.setFlag(MODULE_ID, FL_FLAG_KEY, next);

  const dtDmg = DT_DAMAGE_TYPES[next.selectedPath] ?? DT_DAMAGE_TYPES.none;
  await applyTimedEffect(actor, {
    flagTag: "devil-trigger",
    name: `Devil Trigger (+1d6 ${dtDmg.label}, +10 ft)`,
    img: "icons/creatures/magical/spirit-fire-orange.webp",
    changes: [
      { key: "system.attributes.movement.walk", type: "add", value: "10" },
      { key: "system.bonuses.mwak.damage", type: "add", value: `+1d6[${dtDmg.type}]` },
      { key: "system.bonuses.rwak.damage", type: "add", value: `+1d6[${dtDmg.type}]` }
    ],
    rounds: 10
  });
  await onDevilTriggerTransform(actor, true);

  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `
      <div class="fl-chat-card" style="border-left: 4px solid #ef4444; padding-left: 8px;">
        <h3>👹 DEVIL TRIGGER ACTIVÉ — ${actor.name}</h3>
        <p>Runes : <strong>${next.dtCurrent}/${next.dtMax}</strong> (draine 2 runes au début de chaque tour).</p>
        <p><small>Effets : +10 ft vitesse, <strong>+1d6 ${dtDmg.label}</strong> automatique par attaque d'arme, régénération +${getRegenMod(actor)} PV/tour.</small></p>
      </div>
    `
  });

  return next;
}

/**
 * Active le Sin Devil Trigger (Niv. 17+, brûle 10 runes pour 2 tours apocalyptiques + contrecoup).
 */
export async function activateSinDevilTrigger(actor) {
  const state = await getOrInitFielLameState(actor);
  const level = getActorFielLameLevel(actor);
  if (level < 17) {
    ui?.notifications?.warn("Sin Devil Trigger se débloque au niveau 17.");
    return null;
  }
  if (state.dtCurrent < 10) {
    ui?.notifications?.warn(`Sin Devil Trigger requiert une jauge pleine (10 runes, actuel : ${state.dtCurrent}).`);
    return null;
  }

  const next = foundry.utils.deepClone(state);
  next.dtCurrent = 0;
  next.dtActive = false;
  next.sdtTurnsRemaining = 2;
  await actor.setFlag(MODULE_ID, FL_FLAG_KEY, next);
  await syncDevilTriggerItemUses(actor, next);

  await removeTaggedEffect(actor, "devil-trigger");
  const sdtDmg = DT_DAMAGE_TYPES[next.selectedPath] ?? DT_DAMAGE_TYPES.none;
  await applyTimedEffect(actor, {
    flagTag: "sin-devil-trigger",
    name: `Sin Devil Trigger (+2d8 ${sdtDmg.label}, Vol 60 ft)`,
    img: "icons/magic/fire/blast-jet-stream-embers-orange.webp",
    changes: [
      { key: "system.attributes.movement.fly", type: "upgrade", value: "60" },
      { key: "system.bonuses.mwak.damage", type: "add", value: `+2d8[${sdtDmg.type}]` },
      { key: "system.bonuses.rwak.damage", type: "add", value: `+2d8[${sdtDmg.type}]` }
    ],
    rounds: 2
  });

  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `
      <div class="fl-chat-card" style="border-left: 4px solid #a855f7; padding-left: 8px;">
        <h3>👑 SIN DEVIL TRIGGER — ${actor.name}</h3>
        <p>10 runes consumées ! <strong>2 tours</strong> de forme apocalyptique : Vol 60 ft, <strong>+2d8 ${sdtDmg.label}</strong> automatique par attaque d'arme, résistances physiques/élémentaires.</p>
        <p><small>⚠️ Contrecoup à la fin : DT à 0, Style retombé à D, 1 tour sans génération de DT.</small></p>
      </div>
    `
  });

  return next;
}

export function isActorInActiveCombat(actor) {
  const combat = game.combat;
  if (!combat?.started) return false;
  return combat.combatants.some(c => c.actor?.id === actor?.id);
}

export async function handleFielLameCombatStart(actor) {
  if (!hasFielLameClass(actor)) return;
  const state = foundry.utils.deepClone(await getOrInitFielLameState(actor));
  // Conserve le rang de Style si le joueur vient de réussir une attaque surprise avant le lancement du combat !
  state.actedThisTurn = false;
  state.styleDieUsedThisTurn = false;

  if (state.shortRestDtReady && state.dtMax > 0) {
    state.dtCurrent = Math.max(state.dtCurrent, Math.min(2, state.dtMax));
    state.shortRestDtReady = false;
    ui?.notifications?.info(`🔥 ${actor.name} démarre le combat avec l'Étincelle Démoniaque (${state.dtCurrent} runes DT) !`);
  }

  await actor.setFlag(MODULE_ID, FL_FLAG_KEY, state);
  await syncDevilTriggerItemUses(actor, state);
  await syncStyleRankEffect(actor, state.styleRank);
}

export async function handleFielLameTurnStart(actor) {
  if (!hasFielLameClass(actor)) return;
  const state = await getOrInitFielLameState(actor);
  const regen = getRegenMod(actor);
  const { nextState, healed, dtEnded, sdtEndedWithBacklash } = computeTurnStart(state, regen);
  await actor.setFlag(MODULE_ID, FL_FLAG_KEY, nextState);
  await syncDevilTriggerItemUses(actor, nextState);
  if (sdtEndedWithBacklash) {
    await syncStyleRankEffect(actor, nextState.styleRank);
  }

  if (healed > 0 && actor.isOwner) {
    const hp = actor.system?.attributes?.hp;
    if (hp && hp.value > 0 && hp.value < hp.max) {
      await actor.update({ "system.attributes.hp.value": Math.min(hp.max, hp.value + healed) });
    }
  }
  if (dtEnded) {
    await removeTaggedEffect(actor, "devil-trigger");
    await onDevilTriggerTransform(actor, false);
    ui?.notifications?.info(`🔥 ${actor.name} : Devil Trigger désactivé (runes insuffisantes).`);
  }
  if (sdtEndedWithBacklash) {
    await removeTaggedEffect(actor, "sin-devil-trigger");
    await onDevilTriggerTransform(actor, false);
    ui?.notifications?.warn(`💀 ${actor.name} : Contrecoup Sin Devil Trigger (Style D, DT 0).`);
  }

  // Voie du Grimoire Niv. 10+ (Promotion Démoniaque) : attaques autonomes gratuites des familiers sous DT/SDT
  if ((nextState.dtActive || (nextState.sdtTurnsRemaining ?? 0) > 0) && nextState.selectedPath === "grimoire") {
    await triggerGrimoireAutoAttacks(actor);
  }
}

export async function handleFielLameTurnEnd(actor) {
  if (!hasFielLameClass(actor)) return;
  const state = await getOrInitFielLameState(actor);
  const { nextState, decayed, rankInfo } = computeTurnEnd(state);
  await actor.setFlag(MODULE_ID, FL_FLAG_KEY, nextState);
  if (decayed) {
    await syncStyleRankEffect(actor, nextState.styleRank);
    if (nextState.styleRank === 0) playStyleRankSound("D");
    ui?.notifications?.info(`📉 ${actor.name} n'a ni attaqué ni provoqué : Style descend à ${rankInfo.letter}.`);
  }
}

export async function handleFielLameCombatEnd(actor) {
  if (!hasFielLameClass(actor)) return;
  const state = foundry.utils.deepClone(await getOrInitFielLameState(actor));
  const wasDtOrSdt = Boolean(state.dtActive || (state.sdtTurnsRemaining ?? 0) > 0);
  state.styleRank = 0;
  state.dtActive = false;
  state.sdtTurnsRemaining = 0;
  state.sdtBacklash = false;
  state.concentration = 0;
  state.lastWeaponId = null;
  state.lastWeaponName = null;
  state.actedThisTurn = false;
  state.styleDieUsedThisTurn = false;
  state.critAdvantageSourceWeaponId = null;
  state.critAdvantageSourceWeaponName = null;
  await actor.setFlag(MODULE_ID, FL_FLAG_KEY, state);
  await syncStyleRankEffect(actor, 0);
  await removeTaggedEffect(actor, "taunt-vulnerable");
  if (state.selectedPath === "neant") {
    await syncFeatureUses(actor, "neant-concentration", 0);
  }
  if (wasDtOrSdt) {
    await removeTaggedEffect(actor, "devil-trigger");
    await removeTaggedEffect(actor, "sin-devil-trigger");
    await onDevilTriggerTransform(actor, false);
    if (typeof ChatMessage !== "undefined") {
      await ChatMessage.create({
        speaker: ChatMessage.getSpeaker({ actor }),
        content: `<p>🔥 <strong>${actor.name}</strong> : fin du combat — <strong>Devil Trigger</strong> désactivé automatiquement (${state.dtCurrent}/${state.dtMax} runes conservées).</p>`
      });
    }
  }
}

export async function handleFielLameDamageTaken(actor, damageAmount) {
  if (!hasFielLameClass(actor) || damageAmount <= 0) return;
  // Hors combat : ne génère pas de DT et ne déclenche pas la chute de Style
  if (!isActorInActiveCombat(actor)) return;
  const state = await getOrInitFielLameState(actor);
  const dc = Math.max(10, Math.floor(damageAmount / 2));

  // Jet de sauvegarde de Constitution automatique pour tenter de limiter la chute à -1
  let conSaveSucceeded = false;
  let rollTotal = null;
  try {
    const conSaveMod = actor.system?.abilities?.con?.save?.value ?? actor.system?.abilities?.con?.mod ?? 0;
    const roll = await new Roll("1d20 + @mod", { mod: conSaveMod }).evaluate();
    rollTotal = roll.total;
    conSaveSucceeded = roll.total >= dc;
  } catch {
    conSaveSucceeded = false;
  }

  const res = computeDamageTaken(state, damageAmount, conSaveSucceeded);
  await actor.setFlag(MODULE_ID, FL_FLAG_KEY, res.nextState);
  await syncDevilTriggerItemUses(actor, res.nextState);
  if (res.nextState.selectedPath === "neant") {
    await syncFeatureUses(actor, "neant-concentration", res.nextState.concentration ?? 0);
  }
  if (res.styleDrop > 0) {
    await syncStyleRankEffect(actor, res.nextState.styleRank);
  }
  if (res.styleDrop > 0 && res.nextState.styleRank === 0) {
    playStyleRankSound("D");
  }

  if (typeof ChatMessage !== "undefined") {
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      content: `
        <div class="fl-chat-card">
          <h4>🩸 ${actor.name} encaisse ${damageAmount} dégâts</h4>
          <p>JS CON (DD ${dc}) : <strong>${rollTotal ?? "?"}</strong> (${conSaveSucceeded ? "Réussi → -1 Style" : "Échoué → -2 Style"}) → Rang <strong>${res.rankInfo.letter}</strong>${res.dtGain ? ` • +${res.dtGain} DT` : ""}.</p>
        </div>
      `
    });
  }
}

export async function handleFielLameRest(actor, isLongRest) {
  if (!hasFielLameClass(actor)) return null;
  const state = foundry.utils.deepClone(await getOrInitFielLameState(actor));
  state.shortRestDtReady = true;
  state.royalGuardCharges = 0;
  state.exceedLevel = 0;
  state.sdtBacklash = false;
  if (isLongRest) {
    state.styleRank = 0;
    state.dtActive = false;
    state.sdtTurnsRemaining = 0;
    state.concentration = 0;
    // Repos long : 2 charges de DT (ex. 2/10)
    state.dtCurrent = state.dtMax > 0 ? Math.min(state.dtMax, 2) : 0;
    await removeTaggedEffect(actor, "devil-trigger");
    await removeTaggedEffect(actor, "sin-devil-trigger");
    await removeTaggedEffect(actor, "style-rank");
  } else {
    // Repos court : fixe à 2 charges de DT (2/4, 2/6, 2/8, 2/10 — ne cumule pas au-delà de 2)
    state.dtCurrent = state.dtMax > 0 ? Math.min(state.dtMax, 2) : 0;
  }
  await actor.setFlag(MODULE_ID, FL_FLAG_KEY, state);
  await syncDevilTriggerItemUses(actor, state);
  await syncFeatureUses(actor, "virtuose-liberation", state.royalGuardCharges);
  await syncFeatureUses(actor, "catalyseur-exceed", state.exceedLevel);
  if (isLongRest) {
    await syncFeatureUses(actor, "neant-concentration", state.concentration);
  }
  return state;
}

export { STYLE_RANKS, FIEL_LAME_PATHS, VIRTUOSE_STANCES };
