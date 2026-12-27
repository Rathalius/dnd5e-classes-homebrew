/**
 * Point d'entrée principal du module Foundry VTT `dnd5e-classes-homebrew`.
 * Supporte plusieurs classes homebrew :
 * - Le Croupier (inspiré de Balatro)
 * - Le Fiel-Lame (inspiré de Devil May Cry)
 */

import {
  MODULE_ID,
  FLAG_KEY,
  hasCroupierClass,
  detectDeckFromSubclass,
  getOrInitState,
  playHand,
  discardAndRedraw,
  burnOneCardForEvasion,
  handleCroupierTurnStart,
  handleCroupierRest
} from "./croupier-state.mjs";
import { evaluatePokerHand, fisherYatesShuffle, createStandardDeck } from "./poker-engine.mjs";
import { JOKER_CATALOG, evaluateJokers } from "./jokers.mjs";
import { DECKS, getProgressionForLevel } from "./decks.mjs";
import { CroupierHUD } from "./croupier-hud.mjs";

import {
  FL_FLAG_KEY,
  DT_DAMAGE_TYPES,
  hasFielLameClass,
  detectFielLamePath,
  getOrInitFielLameState,
  syncDevilTriggerItemUses,
  registerStyledAttack,
  triggerTaunt,
  toggleDevilTrigger,
  activateSinDevilTrigger,
  handleFielLameCombatStart,
  handleFielLameCombatEnd,
  handleFielLameTurnStart,
  handleFielLameTurnEnd,
  handleFielLameDamageTaken,
  handleFielLameRest,
  isActorInActiveCombat
} from "./fiel-lame/fl-state.mjs";
import { STYLE_RANKS, FIEL_LAME_PATHS, getFielLameProgression } from "./fiel-lame/fl-engine.mjs";
import { FielLameHUD, FielLameDTHUD } from "./fiel-lame/fl-hud.mjs";
import { renderStyleOverlay, hideStyleOverlay, getOverlayActorId } from "./fiel-lame/fl-overlay.mjs";
import { syncActorLightningAura, syncAllSceneLightningAuras, removeTokenLightningAura } from "./fiel-lame/fl-vfx.mjs";
import {
  summonFielLameCreature,
  teleportAdjacentToTarget,
  addExceedCharges,
  checkCatalyseurMaxAct,
  markTargetSpectralBlade,
  activateSpectralBladeRing,
  activateVirtuoseStance,
  addRoyalGuardCharge,
  triggerReadGrimoire,
  triggerGrimoireFrenzy,
  consumeSssFinisher,
  consumeDtRunes,
  syncFeatureUses,
  handleFamiliarDestroyed,
  syncOwnedSummonsScaling
} from "./fiel-lame/fl-subclasses.mjs";
import {
  registerFielLameAudioSettings,
  registerFielLameAudioSocket,
  playStyleRankSound
} from "./fiel-lame/fl-audio.mjs";

const activeCroupierHuds = new Map();
const activeFielLameStyleHuds = new Map();
const activeFielLameDtHuds = new Map();

export function openCroupierHUD(actor = null) {
  const targetActor = actor ?? canvas.tokens?.controlled?.[0]?.actor ?? game.user?.character;
  if (!targetActor) {
    ui.notifications.warn("Sélectionnez un token ou assignez un personnage pour ouvrir la Table du Croupier.");
    return null;
  }
  let hud = activeCroupierHuds.get(targetActor.id);
  if (!hud) {
    hud = new CroupierHUD(targetActor);
    activeCroupierHuds.set(targetActor.id, hud);
  }
  hud.render({ force: true });
  return hud;
}

export function openFielLameHUD(actor = null) {
  const targetActor = actor ?? canvas.tokens?.controlled?.[0]?.actor ?? game.user?.character;
  if (!targetActor) {
    ui.notifications.warn("Sélectionnez un token ou assignez un personnage pour ouvrir la Note de Style.");
    return null;
  }
  let hud = activeFielLameStyleHuds.get(targetActor.id);
  if (!hud) {
    hud = new FielLameHUD(targetActor);
    activeFielLameStyleHuds.set(targetActor.id, hud);
  }
  hud.render({ force: true });
  return hud;
}

export function openFielLameDTHUD(actor = null) {
  const targetActor = actor ?? canvas.tokens?.controlled?.[0]?.actor ?? game.user?.character;
  if (!targetActor) {
    ui.notifications.warn("Sélectionnez un token ou assignez un personnage pour ouvrir le HUD Devil Trigger.");
    return null;
  }
  let hud = activeFielLameDtHuds.get(targetActor.id);
  if (!hud) {
    hud = new FielLameDTHUD(targetActor);
    activeFielLameDtHuds.set(targetActor.id, hud);
  }
  hud.render({ force: true });
  return hud;
}

Hooks.once("init", () => {
  console.log(`${MODULE_ID} | Initialisation du module Classes Homebrew D&D 5.5 (Croupier + Fiel-Lame)`);
  registerFielLameAudioSettings();
});

Hooks.once("ready", () => {
  registerFielLameAudioSocket();

  // Socket GM-authoritative pour Auto-PV du Croupier sur les cibles ennemies
  game.socket?.on(`module.${MODULE_ID}`, async (payload) => {
    if (!game.user.isGM || payload?.type !== "croupierApplyHp") return;
    const tokenDoc = game.scenes?.get(payload.sceneId)?.tokens?.get(payload.tokenId);
    const targetActor = tokenDoc?.actor ?? game.actors?.get(payload.actorId);
    const hp = targetActor?.system?.attributes?.hp;
    if (!targetActor || !hp) return;

    const amount = Math.max(0, Number(payload.amount) || 0);
    if (payload.mode === "damage") {
      await targetActor.update({ "system.attributes.hp.value": Math.max(0, hp.value - amount) });
    } else if (payload.mode === "heal") {
      const healed = Math.min(hp.max - hp.value, amount);
      const overflow = amount - healed;
      await targetActor.update({
        "system.attributes.hp.value": hp.value + healed,
        "system.attributes.hp.temp": Math.max(hp.temp ?? 0, overflow)
      });
    }
  });

  const mod = game.modules.get(MODULE_ID);
  if (mod) {
    mod.api = {
      croupier: {
        openHUD: openCroupierHUD,
        getOrInitState,
        playHand,
        discardAndRedraw,
        handleCroupierRest,
        evaluatePokerHand,
        evaluateJokers,
        fisherYatesShuffle,
        createStandardDeck,
        getProgressionForLevel,
        JOKER_CATALOG,
        DECKS,
        CroupierHUD
      },
      fielLame: {
        openHUD: openFielLameHUD,
        openDTHUD: openFielLameDTHUD,
        showOverlay: renderStyleOverlay,
        hideOverlay: hideStyleOverlay,
        getOrInitState: getOrInitFielLameState,
        syncDevilTriggerItemUses,
        registerStyledAttack,
        triggerTaunt,
        toggleDevilTrigger,
        activateSinDevilTrigger,
        getFielLameProgression,
        playStyleRankSound,
        STYLE_RANKS,
        FIEL_LAME_PATHS,
        FielLameHUD,
        FielLameDTHUD
      },
      openCroupierHUD,
      openFielLameHUD,
      openFielLameDTHUD
    };
  }
  console.log(`${MODULE_ID} | API prête (game.modules.get("${MODULE_ID}").api)`);

  // Affiche automatiquement l'overlay flottant DMC si le personnage assigné est un Fiel-Lame
  if (game.user?.character && hasFielLameClass(game.user.character)) {
    renderStyleOverlay(game.user.character);
  }
  syncAllSceneLightningAuras();
});

Hooks.on("canvasReady", () => {
  syncAllSceneLightningAuras();
});

Hooks.on("deleteToken", (tokenDoc) => {
  removeTokenLightningAura(tokenDoc.id);
  refreshGrimoireCheckmateIndicators();
});

Hooks.on("updateToken", (_tokenDoc, changes) => {
  if ("x" in changes || "y" in changes) {
    refreshGrimoireCheckmateIndicators();
  }
});

/**
 * Rafraîchit en temps réel l'indicateur Échec et Mat (≤ 20 ft) sur l'overlay et le HUD Style
 * pour les Fiel-Lames de la Voie du Grimoire lorsqu'un token bouge ou qu'un ennemi perd des PV.
 */
function refreshGrimoireCheckmateIndicators() {
  const ovActorId = getOverlayActorId();
  if (ovActorId) {
    const ovActor = game.actors?.get(ovActorId);
    const fl = ovActor?.getFlag(MODULE_ID, FL_FLAG_KEY);
    if (fl?.selectedPath === "grimoire") renderStyleOverlay(ovActor);
  }
  for (const [actorId, hud] of activeFielLameStyleHuds.entries()) {
    if (!hud?.rendered) continue;
    const a = game.actors?.get(actorId);
    if (a?.getFlag(MODULE_ID, FL_FLAG_KEY)?.selectedPath === "grimoire") {
      hud.render({ force: false });
    }
  }
}

/**
 * Met à jour l'overlay flottant DMC lorsqu'on sélectionne un token Fiel-Lame sur le canvas.
 */
Hooks.on("controlToken", (token, controlled) => {
  if (!controlled) return;
  const actor = token?.actor;
  if (actor && hasFielLameClass(actor)) {
    renderStyleOverlay(actor);
  }
});

/**
 * Contrôles d'en-tête ApplicationV2 sur les fiches de personnage.
 */
Hooks.on("getHeaderControlsApplicationV2", (app, controls) => {
  const actor = app?.document;
  if (!actor || actor.documentName !== "Actor") return;

  if (hasCroupierClass(actor) && !controls.some(c => c.action === "openCroupierHud")) {
    controls.push({
      icon: "fa-solid fa-spade",
      label: "Table du Croupier",
      action: "openCroupierHud",
      onClick: () => openCroupierHUD(actor)
    });
  }

  if (hasFielLameClass(actor)) {
    if (!controls.some(c => c.action === "openFielLameStyleHud")) {
      controls.push({
        icon: "fa-solid fa-bolt",
        label: "Style Fiel-Lame",
        action: "openFielLameStyleHud",
        onClick: () => openFielLameHUD(actor)
      });
    }
    if (!controls.some(c => c.action === "openFielLameDtHud")) {
      controls.push({
        icon: "fa-solid fa-fire-flame-curved",
        label: "Devil Trigger",
        action: "openFielLameDtHud",
        onClick: () => openFielLameDTHUD(actor)
      });
    }
  }
});

/**
 * Fallback fiches ActorSheet v1.
 */
Hooks.on("getActorSheetHeaderButtons", (sheet, buttons) => {
  const actor = sheet?.actor;
  if (!actor) return;
  if (hasCroupierClass(actor)) {
    buttons.unshift({
      label: "Croupier",
      class: "croupier-open-hud",
      icon: "fas fa-spade",
      onclick: () => openCroupierHUD(actor)
    });
  }
  if (hasFielLameClass(actor)) {
    buttons.unshift(
      {
        label: "DT",
        class: "fiel-lame-open-dt",
        icon: "fas fa-fire",
        onclick: () => openFielLameDTHUD(actor)
      },
      {
        label: "Style",
        class: "fiel-lame-open-hud",
        icon: "fas fa-bolt",
        onclick: () => openFielLameHUD(actor)
      }
    );
  }
});

/**
 * 1) Provocation (Ouverture) : accorde automatiquement l'Avantage à la prochaine attaque ennemie
 *    contre un Fiel-Lame ayant l'effet "taunt-vulnerable".
 * 2) Synergie Critique : accorde automatiquement l'Avantage sur le prochain jet d'attaque
 *    avec une arme ou un familier différent de celui ayant réalisé le coup critique.
 */
Hooks.on("dnd5e.preRollAttack", (rollConfig) => {
  const item = rollConfig?.subject?.item ?? null;
  const actor = rollConfig?.subject?.actor ?? item?.actor ?? null;
  if (!actor || !item) return;

  // 1) Cible provoquée (Ouverture) → Avantage automatique pour l'attaquant !
  const targetActor = game.user?.targets?.first()?.actor ?? null;
  if (targetActor && targetActor.id !== actor.id) {
    const hasTauntOpening = targetActor.effects?.some(
      e => !e.disabled && e.getFlag(MODULE_ID, "flEffectTag") === "taunt-vulnerable"
    );
    if (hasTauntOpening) {
      rollConfig.advantage = true;
      if (Array.isArray(rollConfig.rolls) && rollConfig.rolls[0]?.options) {
        rollConfig.rolls[0].options.advantage = true;
      }
    }
  }

  // 2) Synergie Critique (arme / familier différent du critique précédent)
  let owner = null;
  let weaponKey = null;

  const summonOwnerId = actor.getFlag(MODULE_ID, "summonOwnerId");
  if (summonOwnerId) {
    owner = game.actors?.get(summonOwnerId) ?? null;
    weaponKey = String(actor.getFlag(MODULE_ID, "summonKind") || actor.id);
  } else if (hasFielLameClass(actor)) {
    owner = actor;
    weaponKey = String(item.id || item.type || "unknown");
  }

  if (!owner || !hasFielLameClass(owner)) return;
  const fl = owner.getFlag(MODULE_ID, FL_FLAG_KEY);
  if (!fl?.critAdvantageSourceWeaponId) return;

  if (fl.critAdvantageSourceWeaponId !== weaponKey) {
    rollConfig.advantage = true;
    if (Array.isArray(rollConfig.rolls) && rollConfig.rolls[0]?.options) {
      rollConfig.rolls[0].options.advantage = true;
    }
  }
});

/**
 * Automatisation du gain de Style dès qu'un Fiel-Lame lance un jet d'attaque (dnd5e v4+ & v6+).
 */
Hooks.on("dnd5e.rollAttack", async (arg1, arg2) => {
  // dnd5e v6+: (rolls, { subject: activity }) ; dnd5e v4: (item, roll)
  let item = null;
  let roll = null;

  if (Array.isArray(arg1)) {
    roll = arg1[0];
    item = arg2?.subject?.item ?? roll?.options?.item ?? null;
  } else {
    item = arg1;
    roll = arg2;
  }

  const actor = item?.actor;
  if (!actor || !actor.isOwner) return;

  const isCrit = Boolean(roll?.isCritical);
  const isFumble = Boolean(roll?.isFumble);
  const targetToken = game.user.targets.first() ?? null;
  const targetAc = targetToken?.actor?.system?.attributes?.ac?.value ?? null;
  const isHit = isCrit || (!isFumble && (targetAc === null || (roll?.total ?? 0) >= targetAc));

  // Consomme l'effet "Provocation (Ouverture)" sur la cible si un ennemi vient de l'attaquer
  const targetActor = targetToken?.actor ?? null;
  if (targetActor && targetActor.id !== actor.id) {
    const tauntEffIds = targetActor.effects
      ?.filter(e => e.getFlag(MODULE_ID, "flEffectTag") === "taunt-vulnerable")
      .map(e => e.id) ?? [];
    if (tauntEffIds.length && targetActor.isOwner) {
      await targetActor.deleteEmbeddedDocuments("ActiveEffect", tauntEffIds);
      ui.notifications.info(`😈 Ouverture de Provocation consommée sur ${targetActor.name} !`);
    }
  }

  // Si l'attaquant est une invocation (Familier Ombre/Foudre/Cauchemar ou Doppelgänger), fait monter le Style du maître uniquement si ça touche !
  const summonOwnerId = actor.getFlag(MODULE_ID, "summonOwnerId");
  if (summonOwnerId) {
    const owner = game.actors?.get(summonOwnerId);
    if (owner && owner.isOwner && hasFielLameClass(owner)) {
      const summonKind = String(actor.getFlag(MODULE_ID, "summonKind") || actor.id);
      if (isHit) {
        await registerStyledAttack(owner, summonKind, "summon", isCrit, actor.name);
      } else {
        const state = foundry.utils.deepClone(await getOrInitFielLameState(owner));
        if (state.critAdvantageSourceWeaponId && state.critAdvantageSourceWeaponId !== summonKind) {
          state.critAdvantageSourceWeaponId = null;
          state.critAdvantageSourceWeaponName = null;
          await owner.setFlag(MODULE_ID, FL_FLAG_KEY, state);
        }
      }
    }
    return;
  }

  if (!hasFielLameClass(actor)) return;

  if (!isHit) {
    // Attaque ratée : +0 Style, +0 DT (la Concentration du Néant ne baisse que sur dégâts subis)
    const state = foundry.utils.deepClone(await getOrInitFielLameState(actor));
    const weaponKey = String(item.id || item.type || "unknown");
    state.actedThisTurn = true;
    if (state.critAdvantageSourceWeaponId && state.critAdvantageSourceWeaponId !== weaponKey) {
      state.critAdvantageSourceWeaponId = null;
      state.critAdvantageSourceWeaponName = null;
    }
    await actor.setFlag(MODULE_ID, FL_FLAG_KEY, state);
    ui.notifications.info(`❌ Attaque ratée (${roll?.total ?? "?"}${targetAc !== null ? ` vs CA ${targetAc}` : ""}) : +0 Style.`);
    return;
  }

  await registerStyledAttack(actor, item.id, item.type ?? "weapon", isCrit, item.name ?? "Attaque");
  await checkCatalyseurMaxAct(actor, roll, targetToken);
});

/**
 * Automatisation du Dé de Style (1×/tour, dégâts de Force) selon le rang ACTUEL (C: 1d4, B: 1d6, A: 1d8, S: 1d10, SS: 1d12, SSS: 2d6).
 * Injecte automatiquement le bon dé en Force sur le premier jet de dégâts d'arme/familier du tour (ou sur l'activité Dé de Style).
 */
const pendingStyleDieOwners = new Map(); // ownerId -> { die, letter, isCrit }

Hooks.on("dnd5e.preRollDamage", (rollConfig) => {
  const activity = rollConfig?.subject ?? null;
  const item = activity?.item ?? null;
  const actor = activity?.actor ?? item?.actor ?? null;
  if (!actor || !item) return;

  const summonOwnerId = actor.getFlag(MODULE_ID, "summonOwnerId");
  const owner = summonOwnerId ? game.actors?.get(summonOwnerId) : (hasFielLameClass(actor) ? actor : null);
  if (!owner || !hasFielLameClass(owner)) return;

  const fl = owner.getFlag(MODULE_ID, FL_FLAG_KEY);
  const rank = STYLE_RANKS[fl?.styleRank ?? 0] ?? STYLE_RANKS[0];
  const styleDmg = DT_DAMAGE_TYPES[fl?.selectedPath] ?? DT_DAMAGE_TYPES.none;

  // Cas 1 : clic manuel sur l'activité "Dé de Style (1×/tour)" → utilise toujours le dé du rang ACTUEL + type de la Voie + autorise & applique le critique
  if (activity?._id === "actFlStyleDie001") {
    if (!rank.die) {
      ui.notifications.warn("Rang D (Dismal) : aucun Dé de Style disponible (montez au rang C minimum).");
      return false;
    }
    if (Array.isArray(rollConfig.rolls) && rollConfig.rolls[0]) {
      rollConfig.rolls[0].parts = [`${rank.die}[${styleDmg.type}]`];
      rollConfig.rolls[0].options ??= {};
      rollConfig.rolls[0].options.critical = { ...(rollConfig.rolls[0].options.critical ?? {}), allow: true };
      if (fl?.lastAttackWasCrit) {
        rollConfig.isCritical = true;
        rollConfig.rolls[0].options.isCritical = true;
      }
    }
    pendingStyleDieOwners.set(owner.id, { die: rank.die, letter: rank.letter, label: styleDmg.label, isCrit: Boolean(fl?.lastAttackWasCrit) });
    return;
  }

  // Lames Spectrales (Voie du Néant) :
  // - 1 cible ciblée → 2 lames concentrées (2× @scale.voie-du-neant.lames-spectrales)
  // - 2 cibles ciblées → 1 lame sur chaque cible (1× @scale.voie-du-neant.lames-spectrales)
  if (activity?._id === "actFlNeaLam00001") {
    if (Array.isArray(rollConfig.rolls) && Array.isArray(rollConfig.rolls[0]?.parts)) {
      const targetCount = game.user?.targets?.size ?? 1;
      if (targetCount <= 1) {
        rollConfig.rolls[0].parts.push("@scale.voie-du-neant.lames-spectrales[force]");
      }
    }
  }

  // Bonus DT des sous-classes sur leurs capacités signatures :
  // - Virtuose sous DT : Enchaînement du Maître & Tir Ricochet gagnent +1d6 Feu
  // - Catalyseur sous DT : Bras Démoniaque (Buster) gagne +1d8 Foudre
  const ownerInDt = Boolean(fl?.dtActive || (fl?.sdtTurnsRemaining ?? 0) > 0);
  if (ownerInDt && Array.isArray(rollConfig.rolls) && Array.isArray(rollConfig.rolls[0]?.parts)) {
    if (activity?._id === "actFlStcSwdEn001" || activity?._id === "actFlStcGunRc001") {
      rollConfig.rolls[0].parts.push("1d6[fire]");
    } else if (activity?._id === "actFlCatBus00001") {
      rollConfig.rolls[0].parts.push("1d8[lightning]");
    }
  }

  // Cas 2 : jet de dégâts d'arme ou d'attaque de familier → ajoute automatiquement +Dé de Style du type de la Voie (1×/tour, double sur critique)
  if (!rank.die || fl?.styleDieUsedThisTurn) return;
  const isWeaponOrSummon = Boolean(summonOwnerId) || item.type === "weapon" || activity?.type === "attack";
  if (!isWeaponOrSummon) return;

  if (Array.isArray(rollConfig.rolls) && Array.isArray(rollConfig.rolls[0]?.parts)) {
    rollConfig.rolls[0].parts.push(`${rank.die}[${styleDmg.type}]`);
    rollConfig.rolls[0].options ??= {};
    rollConfig.rolls[0].options.critical = { ...(rollConfig.rolls[0].options.critical ?? {}), allow: true };
    pendingStyleDieOwners.set(owner.id, { die: rank.die, letter: rank.letter, label: styleDmg.label, isCrit: Boolean(rollConfig.isCritical || fl?.lastAttackWasCrit) });
  }
});

Hooks.on("dnd5e.rollDamage", async (arg1, arg2) => {
  if (pendingStyleDieOwners.size === 0) return;

  // Résout l'acteur propriétaire soit via arg2.subject, soit via la file pendingStyleDieOwners (compat dnd5e v4 & v6)
  const activity = Array.isArray(arg1) ? arg2?.subject : null;
  const item = activity?.item ?? (!Array.isArray(arg1) ? arg1 : null);
  const actor = activity?.actor ?? item?.actor ?? null;

  let owner = null;
  if (actor) {
    const summonOwnerId = actor.getFlag(MODULE_ID, "summonOwnerId");
    owner = summonOwnerId ? game.actors?.get(summonOwnerId) : (hasFielLameClass(actor) ? actor : null);
  }
  if (!owner || !pendingStyleDieOwners.has(owner.id)) {
    const firstPendingId = pendingStyleDieOwners.keys().next().value;
    owner = firstPendingId ? game.actors?.get(firstPendingId) : null;
  }
  if (!owner || !owner.isOwner || !pendingStyleDieOwners.has(owner.id)) return;

  const info = pendingStyleDieOwners.get(owner.id);
  pendingStyleDieOwners.delete(owner.id);

  const fl = foundry.utils.deepClone(await getOrInitFielLameState(owner));
  // Verrouille le 1×/tour en combat (hors combat reste libre pour tester)
  if (isActorInActiveCombat(owner)) {
    fl.styleDieUsedThisTurn = true;
  }
  fl.lastAttackWasCrit = false;
  await owner.setFlag(MODULE_ID, FL_FLAG_KEY, fl);

  if (info?.die) {
    ui.notifications.info(`🔥 Dé de Style (${info.letter} : +${info.die} ${info.label ?? "Force"}${info.isCrit ? " ×2 CRITIQUE" : ""}) appliqué (1×/tour) !`);
  }
});

/**
 * Ouverture automatique des HUD & automatisations des 4 Voies lorsqu'on utilise une Activity.
 */
Hooks.on("dnd5e.postUseActivity", async (activity) => {
  const item = activity?.item;
  const actor = item?.actor;
  if (!item || !actor) return;

  const id = item.system?.identifier ?? "";
  const name = item.name ?? "";
  const actId = activity._id;
  const targetToken = game.user.targets.first() ?? null;

  // Croupier
  if (id === "sabot-du-croupier" || /sabot du croupier/i.test(name)) {
    openCroupierHUD(actor);
    return;
  }
  if (actId === "actCrpEsqv000001") {
    burnOneCardForEvasion(actor);
    return;
  }

  // Fiel-Lame Base
  if (actId === "actFlStyleHud001") return openFielLameHUD(actor);
  if (id === "provocation-fl" || actId === "actFlTaunt000001") return hasFielLameClass(actor) && triggerTaunt(actor);
  if (id === "devil-trigger-fl" || actId === "actFlDevTrig0001") return hasFielLameClass(actor) && openFielLameDTHUD(actor);
  if (actId === "actFlSinDevT0001") return hasFielLameClass(actor) && activateSinDevilTrigger(actor);

  if (!actor.isOwner || !hasFielLameClass(actor)) return;

  // Voie du Catalyseur (sous DT : Surcharge génère +2 Exceed au lieu de 1)
  if (actId === "actFlCatExcChg01") {
    const fl = await getOrInitFielLameState(actor);
    const gain = (fl.dtActive || (fl.sdtTurnsRemaining ?? 0) > 0) ? 2 : 1;
    return addExceedCharges(actor, gain, gain === 2 ? "Surcharge DT (+2 Exceed)" : "Surcharge (Action Bonus)");
  }
  if (actId === "actFlCatFin00001") return consumeSssFinisher(actor, "Buster Apocalyptique");

  // Voie du Grimoire
  if (actId === "actFlGriSumOmb01") {
    const paid = await consumeDtRunes(actor, 1, "Invocation Familier d'Ombre");
    if (!paid) return;
    return summonFielLameCreature(actor, "npcFlOmbre000001");
  }
  if (actId === "actFlGriSumFou01") {
    const paid = await consumeDtRunes(actor, 1, "Invocation Familier de Foudre");
    if (!paid) return;
    return summonFielLameCreature(actor, "npcFlFoudre00001");
  }
  if (actId === "actFlGriFren0001") {
    const paid = await consumeDtRunes(actor, 1, "Frénésie / Soin des Familiers");
    if (!paid) return;
    return triggerGrimoireFrenzy(actor);
  }
  if (actId === "actFlGriSumCau01") {
    const fl = await getOrInitFielLameState(actor);
    if (!fl.dtActive) {
      const paid = await consumeDtRunes(actor, 3, "Invocation Cauchemar");
      if (!paid) return;
    }
    return summonFielLameCreature(actor, "npcFlCauchm00001");
  }
  if (actId === "actFlGriChkAtk01") {
    const fl = await getOrInitFielLameState(actor);
    const maxFt = (fl.dtActive || (fl.sdtTurnsRemaining ?? 0) > 0) ? 30 : 20;
    return teleportAdjacentToTarget(actor, targetToken, maxFt);
  }
  if (actId === "actFlGriLect0001") return triggerReadGrimoire(actor);
  if (actId === "actFlGriFin00001") return consumeSssFinisher(actor, "Échec et Mat Royal");

  // Voie du Néant
  if (actId === "actFlNeaLam00001") {
    const fl = await getOrInitFielLameState(actor);
    const inDt = Boolean(fl.dtActive || (fl.sdtTurnsRemaining ?? 0) > 0);
    if (!inDt) {
      const paid = await consumeDtRunes(actor, 1, "Lames Spectrales");
      if (!paid) return;
    }
    const targets = Array.from(game.user?.targets ?? []).slice(0, 2);
    for (const tok of targets) {
      await markTargetSpectralBlade(actor, tok);
    }
    return;
  }
  if (actId === "actFlNeaEnt00001") {
    const paid = await consumeDtRunes(actor, 2, "Entaille Dimensionnelle");
    if (!paid) return;
    const fl = await getOrInitFielLameState(actor);
    if (fl.dtActive || (fl.concentration ?? 0) >= 3) {
      const bonusRoll = await new Roll("1d8").evaluate();
      await bonusRoll.toMessage({
        speaker: ChatMessage.getSpeaker({ actor }),
        flavor: "⚡ Entaille Dimensionnelle amplifiée (DT / Concentration 3) : +1d8 Force & sphère étendue à 15 ft !"
      });
    }
    return;
  }
  if (actId === "actFlNeaTp000001") {
    const paid = await consumeDtRunes(actor, 1, "Pas du Néant");
    if (!paid) return;
    return teleportAdjacentToTarget(actor, targetToken, 60, { requireSpectralMark: true });
  }
  if (actId === "actFlNeaGrd00001") {
    const paid = await consumeDtRunes(actor, 1, "Anneau de Lames Spectrales");
    if (!paid) return;
    return activateSpectralBladeRing(actor);
  }
  if (actId === "actFlNeaSumDop01") {
    const fl = await getOrInitFielLameState(actor);
    if (!fl.dtActive) {
      const paid = await consumeDtRunes(actor, 2, "Invocation Doppelgänger d'Ombre");
      if (!paid) return;
    }
    return summonFielLameCreature(actor, "npcFlDoppel00001");
  }
  if (actId === "actFlNeaFin00001") return consumeSssFinisher(actor, "Jugement Final (JCE)");

  // Voie du Virtuose
  if (actId === "actFlVirStTrk001") return activateVirtuoseStance(actor, "trickster");
  if (actId === "actFlVirStRyg001") return activateVirtuoseStance(actor, "royalguard");
  if (actId === "actFlVirStSwd001") return activateVirtuoseStance(actor, "swordmaster");
  if (actId === "actFlVirStGun001") return activateVirtuoseStance(actor, "gunslinger");
  if (actId === "actFlVirDanse001") {
    const paid = await consumeDtRunes(actor, 1, "Danse Macabre");
    if (!paid) return;
    return registerStyledAttack(actor, `danse-macabre-${Date.now()}`, "technique", false, "Danse Macabre (1 DT)");
  }
  if (actId === "actFlStcRygPr001") {
    const fl = await getOrInitFielLameState(actor);
    const gain = (fl.dtActive || (fl.sdtTurnsRemaining ?? 0) > 0) ? 2 : 1;
    return addRoyalGuardCharge(actor, gain);
  }
  if (actId === "actFlVirArsFir01" || actId === "actFlVirArsLgt01" || actId === "actFlVirArsFrc01") {
    const fl = foundry.utils.deepClone(await getOrInitFielLameState(actor));
    if (fl.dtMax > 0 && !fl.dtActive && (fl.sdtTurnsRemaining ?? 0) === 0) {
      fl.dtCurrent = Math.min(fl.dtMax, (fl.dtCurrent ?? 0) + 1);
      await actor.setFlag(MODULE_ID, FL_FLAG_KEY, fl);
      await syncDevilTriggerItemUses(actor, fl);
    }
    return;
  }
  if (actId === "actFlVirFin00001") {
    return consumeSssFinisher(actor, "Jugement du Virtuose", () => addRoyalGuardCharge(actor, 2));
  }
});

/**
 * Initialisation et synchro des sous-classes lors du glisser-déposer sur la fiche.
 */
Hooks.on("createItem", async (item) => {
  const actor = item?.parent;
  if (!actor || actor.documentName !== "Actor" || !actor.isOwner) return;

  if (item.type === "class" && (item.system?.identifier === "croupier" || /croupier/i.test(item.name ?? ""))) {
    await getOrInitState(actor);
    ui.notifications.info(`🃏 Sabot du Croupier initialisé pour ${actor.name} (52 cartes, 5 en main).`);
  } else if (item.type === "subclass" && (item.system?.classIdentifier === "croupier" || /deck/i.test(item.name ?? ""))) {
    if (detectDeckFromSubclass(actor)) {
      await getOrInitState(actor);
      ui.notifications.info(`🃏 Sous-classe détectée : ${item.name} activé sur la Table du Croupier.`);
    }
  } else if (item.type === "class" && (item.system?.identifier === "fiel-lame" || /fiel[- ]?lame/i.test(item.name ?? ""))) {
    const fl = await getOrInitFielLameState(actor);
    await syncDevilTriggerItemUses(actor, fl);
    ui.notifications.info(`⚔️ Jauge de Style Fiel-Lame initialisée pour ${actor.name} (Rang D).`);
  } else if (item.type === "subclass" && (item.system?.classIdentifier === "fiel-lame" || /voie du /i.test(item.name ?? ""))) {
    if (detectFielLamePath(actor)) {
      await getOrInitFielLameState(actor);
      ui.notifications.info(`⚔️ Sous-classe détectée : ${item.name} activée sur le HUD Fiel-Lame.`);
    }
  }
});

/**
 * Hooks de combat (Fiel-Lame + Croupier).
 */
Hooks.on("combatStart", async (combat) => {
  if (!game.user.isGM) return;
  for (const combatant of combat.combatants) {
    if (combatant.actor && hasFielLameClass(combatant.actor)) {
      await handleFielLameCombatStart(combatant.actor);
    }
  }
});

Hooks.on("deleteCombat", async (combat) => {
  if (!game.user.isGM) return;
  for (const combatant of combat.combatants) {
    if (combatant.actor && hasFielLameClass(combatant.actor)) {
      await handleFielLameCombatEnd(combatant.actor);
    }
  }
});

/**
 * Partage automatique de l'Initiative entre un Fiel-Lame et ses invocations (Familiers, Cauchemar, Doppelgänger).
 */
async function syncSummonInitiatives(combat, ownerActorId, ownerInit) {
  if (!game.user.isGM || !combat || ownerInit === null || ownerInit === undefined) return;
  const updates = [];
  for (const c of combat.combatants) {
    if (c.actor?.getFlag(MODULE_ID, "summonOwnerId") === ownerActorId) {
      const targetInit = Number((ownerInit - 0.01).toFixed(2));
      if (c.initiative !== targetInit) {
        updates.push({ _id: c.id, initiative: targetInit });
      }
    }
  }
  if (updates.length) await combat.updateEmbeddedDocuments("Combatant", updates);
}

Hooks.on("createCombatant", async (combatant) => {
  if (!game.user.isGM) return;
  const ownerId = combatant.actor?.getFlag(MODULE_ID, "summonOwnerId");
  if (!ownerId || !combatant.combat) return;
  const ownerComb = combatant.combat.combatants.find(c => c.actor?.id === ownerId);
  if (ownerComb && ownerComb.initiative !== null && ownerComb.initiative !== undefined) {
    await combatant.update({ initiative: Number((ownerComb.initiative - 0.01).toFixed(2)) });
  }
});

Hooks.on("updateCombatant", async (combatant, changed) => {
  if (!game.user.isGM || !("initiative" in changed) || !combatant.combat) return;
  if (combatant.actor && hasFielLameClass(combatant.actor)) {
    await syncSummonInitiatives(combatant.combat, combatant.actor.id, changed.initiative);
  }
});

Hooks.on("updateCombat", async (combat, changed) => {
  if (!game.user.isGM) return;
  if (!("turn" in changed) && !("round" in changed)) return;

  const prevActor = combat.previous?.combatantId
    ? combat.combatants.get(combat.previous.combatantId)?.actor
    : null;
  if (prevActor && hasFielLameClass(prevActor)) {
    await handleFielLameTurnEnd(prevActor);
  }

  const currActor = combat.combatant?.actor ?? null;
  if (currActor && hasFielLameClass(currActor)) {
    await handleFielLameTurnStart(currActor);
  }
  if (currActor && hasCroupierClass(currActor)) {
    await handleCroupierTurnStart(currActor);
  }
});

/**
 * Détection automatique des pertes de PV du Fiel-Lame (+1 rune DT + JS CON pour limiter la chute de Style).
 */
Hooks.on("preUpdateActor", (actor, changes, options) => {
  const newHp = foundry.utils.getProperty(changes, "system.attributes.hp.value");
  const oldHp = actor.system?.attributes?.hp?.value;
  if (typeof newHp !== "number" || typeof oldHp !== "number") return;

  if (hasFielLameClass(actor) && newHp < oldHp) {
    options._fielLameDamageTaken = oldHp - newHp;
  }

  const summonKind = actor.getFlag(MODULE_ID, "summonKind");
  if ((summonKind === "npcFlOmbre000001" || summonKind === "npcFlFoudre00001") && oldHp > 0 && newHp <= 0) {
    options._flFamiliarDied = true;
  }
});

/**
 * Hooks Repos court / long (Croupier + Fiel-Lame).
 */
Hooks.on("dnd5e.restCompleted", async (actor, result) => {
  const isLongRest = Boolean(result?.longRest || result?.type === "long");

  if (actor?.getFlag(MODULE_ID, FLAG_KEY)) {
    const updated = await handleCroupierRest(actor, isLongRest);
    if (updated) {
      const restMsg = isLongRest
        ? `🃏 ${actor.name} (Repos long) : 52 cartes récupérées et remélangées, Jokers nettoyés, Charges de Deck ${updated.deckCharges.value}/${updated.deckCharges.max}.`
        : `🃏 ${actor.name} (Repos court) : Charges de Deck ${updated.deckCharges.value}/${updated.deckCharges.max}.`;
      ui.notifications.info(restMsg);
    }
  }

  if (hasFielLameClass(actor)) {
    const fl = await handleFielLameRest(actor, isLongRest);
    if (fl) {
      const flMsg = isLongRest
        ? `🔥 ${actor.name} (Repos long) : ${fl.dtCurrent}/${fl.dtMax} runes DT récupérées (2 charges sur ${fl.dtMax}).`
        : `🔥 ${actor.name} (Repos court) : +2 runes DT récupérées (${fl.dtCurrent}/${fl.dtMax}).`;
      ui.notifications.info(flMsg);
    }
  }
});

/**
 * Rafraîchit tous les HUD ouverts et applique la chute de Style sur perte de PV.
 */
Hooks.on("updateActor", async (actor, changes, options, userId) => {
  const cHud = activeCroupierHuds.get(actor.id);
  if (cHud?.rendered && foundry.utils.hasProperty(changes, `flags.${MODULE_ID}.${FLAG_KEY}`)) {
    cHud.render({ force: false });
  }

  const hasFlChange = foundry.utils.hasProperty(changes, `flags.${MODULE_ID}.${FL_FLAG_KEY}`);
  if (hasFlChange) {
    const sHud = activeFielLameStyleHuds.get(actor.id);
    if (sHud?.rendered) sHud.render({ force: false });
    const dHud = activeFielLameDtHuds.get(actor.id);
    if (dHud?.rendered) dHud.render({ force: false });
    if (getOverlayActorId() === actor.id || game.user?.character?.id === actor.id || actor.isOwner) {
      renderStyleOverlay(actor);
    }
    syncActorLightningAura(actor);
  }

  if (options?._fielLameDamageTaken > 0 && game.user.id === userId) {
    await handleFielLameDamageTaken(actor, options._fielLameDamageTaken);
  }

  if (options?._flFamiliarDied && game.user.id === userId) {
    await handleFamiliarDestroyed(actor);
  }

  if (foundry.utils.hasProperty(changes, "system.attributes.hp.value")) {
    refreshGrimoireCheckmateIndicators();
  }

  if (game.user.id === userId && hasFielLameClass(actor) && foundry.utils.hasProperty(changes, "system.abilities.cha.value")) {
    await syncOwnedSummonsScaling(actor);
  }
});

/**
 * Synchronisation bidirectionnelle : si le joueur/MJ modifie manuellement les charges sur la fiche
 * (Concentration, Exceed, Libération Royale, Devil Trigger), met à jour le HUD & l'overlay immédiatement.
 * Re-scale aussi automatiquement les invocations si le niveau de classe Fiel-Lame change.
 */
Hooks.on("updateItem", async (item, changes, _options, userId) => {
  if (game.user.id !== userId) return;
  const actor = item?.parent;
  if (!actor || actor.documentName !== "Actor" || !actor.isOwner || !hasFielLameClass(actor)) return;

  if (item.type === "class" && foundry.utils.hasProperty(changes, "system.levels")) {
    await syncOwnedSummonsScaling(actor);
    return;
  }

  if (!foundry.utils.hasProperty(changes, "system.uses.spent")) return;

  const id = item.system?.identifier ?? "";
  const name = item.name ?? "";
  const max = Number(item.system?.uses?.max) || 0;
  const spent = Number(item.system?.uses?.spent) || 0;
  const remaining = Math.max(0, max - spent);

  const state = foundry.utils.deepClone(await getOrInitFielLameState(actor));
  let dirty = false;

  if ((id === "neant-concentration" || /concentration/i.test(name)) && state.concentration !== remaining) {
    state.concentration = Math.min(3, remaining);
    dirty = true;
  } else if ((id === "catalyseur-exceed" || /exceed|surcharge/i.test(name)) && state.exceedLevel !== remaining) {
    state.exceedLevel = Math.min(3, remaining);
    dirty = true;
  } else if ((id === "virtuose-liberation" || /lib[eé]ration royale/i.test(name)) && state.royalGuardCharges !== remaining) {
    state.royalGuardCharges = Math.min(3, remaining);
    dirty = true;
  } else if ((id === "devil-trigger-fl" || /^devil trigger/i.test(name)) && state.dtCurrent !== remaining) {
    state.dtCurrent = Math.min(state.dtMax, remaining);
    dirty = true;
  }

  if (dirty) {
    await actor.setFlag(MODULE_ID, FL_FLAG_KEY, state);
  }
});
