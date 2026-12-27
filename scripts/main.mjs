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
import {
  SL_FLAG_KEY,
  hasSpiritLancerClass,
  detectSpiritLancerPath,
  getOrInitSpiritLancerState,
  syncSpiritItemUses,
  addSpirit,
  consumeSpirit,
  triggerBoost,
  deployGroundOrb,
  attachOrbToTarget,
  triggerOrbPulse,
  recallOrb,
  triggerBackstep,
  handleSpiritLancerCombatStart,
  handleSpiritLancerCombatEnd,
  handleSpiritLancerTurnStart,
  handleSpiritLancerRest
} from "./spirit-lancer/sl-state.mjs";
import { getSpiritLancerProgression, SPIRIT_LANCER_PATHS } from "./spirit-lancer/sl-engine.mjs";
import { SpiritLancerHUD } from "./spirit-lancer/sl-hud.mjs";
import {
  HS_FLAG_KEY,
  hasHighScepterClass,
  detectHighScepterPath,
  getOrInitHighScepterState,
  syncMagickItemUses,
  addMagick,
  spendMagick,
  applyRuinStack,
  detonateRuinBlades,
  detonateAllRuinBlades,
  triggerMirageShift,
  castEclipse,
  handleHighScepterCombatStart,
  handleHighScepterCombatEnd,
  handleHighScepterTurnStart,
  handleHighScepterRest
} from "./high-scepter/hs-state.mjs";
import { getHighScepterProgression, HIGH_SCEPTER_PATHS } from "./high-scepter/hs-engine.mjs";
import { HighScepterHUD } from "./high-scepter/hs-hud.mjs";
import {
  ALC_FLAG_KEY,
  hasAlchemistClass,
  detectAlchemistPath,
  getOrInitAlchemistState,
  syncCrystalItemUses,
  setActiveElement,
  applyElixirStack,
  detonateAlchemBurst,
  triggerAlchemCounter,
  placeCrystalPillar,
  clearCrystalPillars,
  handleAlchemistCombatStart,
  handleAlchemistCombatEnd,
  handleAlchemistRest
} from "./alchemist/alc-state.mjs";
import { getAlchemistProgression, ALCHEMIST_PATHS, ALCHEM_ELEMENTS, computeSpendCrystal } from "./alchemist/alc-engine.mjs";
import { AlchemistHUD } from "./alchemist/alc-hud.mjs";
import {
  MA_FLAG_KEY,
  hasMagickArcherClass,
  detectMagickArcherPath,
  getOrInitMagickArcherState,
  syncEtherItemUses,
  setSelectedElement,
  addLock,
  removeLock,
  clearLocks,
  fireLockedSalvo,
  plantExplosiveRivet,
  detonateRivets,
  fireRicochet,
  fireRecoveryArrow,
  castMartyrBolt,
  handleMagickArcherTurnStart,
  handleMagickArcherTurnEnd,
  handleMagickArcherCombatEnd,
  handleMagickArcherRest
} from "./magick-archer/ma-state.mjs";
import { getMagickArcherProgression, MAGICK_ARCHER_PATHS, MA_ELEMENTS, computeSpendEther } from "./magick-archer/ma-engine.mjs";
import { MagickArcherHUD } from "./magick-archer/ma-hud.mjs";
import { renderDdonOverlay, refreshDdonOverlay, removeDdonOverlay } from "./ddon-overlay.mjs";

const activeCroupierHuds = new Map();
const activeFielLameStyleHuds = new Map();
const activeFielLameDtHuds = new Map();
const activeSpiritLancerHuds = new Map();
const activeHighScepterHuds = new Map();
const activeAlchemistHuds = new Map();
const activeMagickArcherHuds = new Map();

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

export function openSpiritLancerHUD(actor = null) {
  const targetActor = actor ?? canvas.tokens?.controlled?.[0]?.actor ?? game.user?.character;
  if (!targetActor) {
    ui.notifications.warn("Sélectionnez un token ou assignez un personnage pour ouvrir le HUD Lance-Esprit.");
    return null;
  }
  let hud = activeSpiritLancerHuds.get(targetActor.id);
  if (!hud) {
    hud = new SpiritLancerHUD(targetActor);
    activeSpiritLancerHuds.set(targetActor.id, hud);
  }
  hud.render({ force: true });
  return hud;
}

export function openHighScepterHUD(actor = null) {
  const targetActor = actor ?? canvas.tokens?.controlled?.[0]?.actor ?? game.user?.character;
  if (!targetActor) {
    ui.notifications.warn("Sélectionnez un token ou assignez un personnage pour ouvrir le HUD Haut Sceptre.");
    return null;
  }
  let hud = activeHighScepterHuds.get(targetActor.id);
  if (!hud) {
    hud = new HighScepterHUD(targetActor);
    activeHighScepterHuds.set(targetActor.id, hud);
  }
  hud.render({ force: true });
  return hud;
}

export function openAlchemistHUD(actor = null) {
  const targetActor = actor ?? canvas.tokens?.controlled?.[0]?.actor ?? game.user?.character;
  if (!targetActor) {
    ui.notifications.warn("Sélectionnez un token ou assignez un personnage pour ouvrir le HUD Alchimiste.");
    return null;
  }
  let hud = activeAlchemistHuds.get(targetActor.id);
  if (!hud) {
    hud = new AlchemistHUD(targetActor);
    activeAlchemistHuds.set(targetActor.id, hud);
  }
  hud.render({ force: true });
  return hud;
}

export function openMagickArcherHUD(actor = null) {
  const targetActor = actor ?? canvas.tokens?.controlled?.[0]?.actor ?? game.user?.character;
  if (!targetActor) {
    ui.notifications.warn("Sélectionnez un token ou assignez un personnage pour ouvrir le HUD Archer Magique.");
    return null;
  }
  let hud = activeMagickArcherHuds.get(targetActor.id);
  if (!hud) {
    hud = new MagickArcherHUD(targetActor);
    activeMagickArcherHuds.set(targetActor.id, hud);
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
      spiritLancer: {
        openHUD: openSpiritLancerHUD,
        getOrInitState: getOrInitSpiritLancerState,
        addSpirit,
        consumeSpirit,
        triggerBoost,
        deployGroundOrb,
        attachOrbToTarget,
        triggerOrbPulse,
        recallOrb,
        triggerBackstep,
        getSpiritLancerProgression,
        SPIRIT_LANCER_PATHS,
        SpiritLancerHUD
      },
      highScepter: {
        openHUD: openHighScepterHUD,
        getOrInitState: getOrInitHighScepterState,
        addMagick,
        spendMagick,
        applyRuinStack,
        detonateRuinBlades,
        detonateAllRuinBlades,
        triggerMirageShift,
        castEclipse,
        getHighScepterProgression,
        HIGH_SCEPTER_PATHS,
        HighScepterHUD
      },
      alchemist: {
        openHUD: openAlchemistHUD,
        getOrInitState: getOrInitAlchemistState,
        setActiveElement,
        applyElixirStack,
        detonateAlchemBurst,
        triggerAlchemCounter,
        placeCrystalPillar,
        clearCrystalPillars,
        getAlchemistProgression,
        ALCHEMIST_PATHS,
        ALCHEM_ELEMENTS,
        AlchemistHUD
      },
      magickArcher: {
        openHUD: openMagickArcherHUD,
        getOrInitState: getOrInitMagickArcherState,
        setSelectedElement,
        addLock,
        removeLock,
        clearLocks,
        fireLockedSalvo,
        plantExplosiveRivet,
        detonateRivets,
        fireRicochet,
        fireRecoveryArrow,
        castMartyrBolt,
        getMagickArcherProgression,
        MAGICK_ARCHER_PATHS,
        MA_ELEMENTS,
        MagickArcherHUD
      },
      openCroupierHUD,
      openFielLameHUD,
      openFielLameDTHUD,
      openSpiritLancerHUD,
      openHighScepterHUD,
      openAlchemistHUD,
      openMagickArcherHUD
    };
  }
  console.log(`${MODULE_ID} | API prête (game.modules.get("${MODULE_ID}").api)`);

  // Affiche automatiquement l'overlay flottant DMC si le personnage assigné est un Fiel-Lame
  if (game.user?.character && hasFielLameClass(game.user.character)) {
    renderStyleOverlay(game.user.character);
  }
  refreshDdonOverlay();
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
  if (actor && (hasMagickArcherClass(actor) || hasSpiritLancerClass(actor) || hasHighScepterClass(actor) || hasAlchemistClass(actor))) {
    renderDdonOverlay(actor);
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

  if (hasSpiritLancerClass(actor) && !controls.some(c => c.action === "openSpiritLancerHud")) {
    controls.push({
      icon: "fa-solid fa-sun",
      label: "Lance-Esprit",
      action: "openSpiritLancerHud",
      onClick: () => openSpiritLancerHUD(actor)
    });
  }

  if (hasHighScepterClass(actor) && !controls.some(c => c.action === "openHighScepterHud")) {
    controls.push({
      icon: "fa-solid fa-wand-sparkles",
      label: "Haut Sceptre",
      action: "openHighScepterHud",
      onClick: () => openHighScepterHUD(actor)
    });
  }

  if (hasAlchemistClass(actor) && !controls.some(c => c.action === "openAlchemistHud")) {
    controls.push({
      icon: "fa-solid fa-flask",
      label: "Alchimiste",
      action: "openAlchemistHud",
      onClick: () => openAlchemistHUD(actor)
    });
  }

  if (hasMagickArcherClass(actor) && !controls.some(c => c.action === "openMagickArcherHud")) {
    controls.push({
      icon: "fa-solid fa-bow-arrow",
      label: "Archer Magique",
      action: "openMagickArcherHud",
      onClick: () => openMagickArcherHUD(actor)
    });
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
  if (hasSpiritLancerClass(actor)) {
    buttons.unshift({
      label: "Lance-Esprit",
      class: "spirit-lancer-open-hud",
      icon: "fas fa-sun",
      onclick: () => openSpiritLancerHUD(actor)
    });
  }
  if (hasHighScepterClass(actor)) {
    buttons.unshift({
      label: "Haut Sceptre",
      class: "high-scepter-open-hud",
      icon: "fas fa-wand-sparkles",
      onclick: () => openHighScepterHUD(actor)
    });
  }
  if (hasAlchemistClass(actor)) {
    buttons.unshift({
      label: "Alchimiste",
      class: "alchemist-open-hud",
      icon: "fas fa-flask",
      onclick: () => openAlchemistHUD(actor)
    });
  }
  if (hasMagickArcherClass(actor)) {
    buttons.unshift({
      label: "Archer Magique",
      class: "magick-archer-open-hud",
      icon: "fas fa-crosshairs",
      onclick: () => openMagickArcherHUD(actor)
    });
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

    // Attraction Dorée (Alchimiste) : si l'attaquant porte 2+ Charges d'Élixir et attaque une cible autre que l'Alchimiste → Désavantage !
    const elixirEff = actor.effects?.find(e => !e.disabled && e.getFlag(MODULE_ID, "alcEffectTag") === "elixir-mark");
    if (elixirEff) {
      const stacks = Number(elixirEff.getFlag(MODULE_ID, "elixirStacks") ?? 0);
      const alcOwnerId = elixirEff.getFlag(MODULE_ID, "elixirOwnerId");
      if (stacks >= 2 && alcOwnerId && targetActor.id !== alcOwnerId) {
        rollConfig.disadvantage = true;
        if (Array.isArray(rollConfig.rolls) && rollConfig.rolls[0]?.options) {
          rollConfig.rolls[0].options.disadvantage = true;
        }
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

    // Lance-Esprit : si la cible touchée porte une Orbe Spirituelle attachée, déclenche automatiquement une Pulsation de Soin (dans la limite du plafond/round)
    if (isHit) {
      const tgtUuid = targetToken?.document?.uuid ?? targetActor.uuid;
      for (const sl of game.actors ?? []) {
        if (!sl.isOwner || !hasSpiritLancerClass(sl)) continue;
        const slState = sl.getFlag(MODULE_ID, SL_FLAG_KEY);
        if (slState?.orbState?.mode === "target" &&
            (slState.orbState.targetUuid === tgtUuid || slState.orbState.targetUuid === targetActor.uuid) &&
            slState.orbState.pulsesUsedThisRound < slState.orbState.maxPulsesPerRound) {
          await triggerOrbPulse(sl, actor.name);
        }
      }
    }
  }

  // Lance-Esprit : génération automatique d'Esprit sur attaque réussie (+1 attaque, +2 critique / plongée, +3 plongée Voie du Faucon)
  if (hasSpiritLancerClass(actor) && isHit) {
    const slState = await getOrInitSpiritLancerState(actor);
    const actId = Array.isArray(arg1) ? arg2?.subject?._id : null;
    const isDive = actId === "actSlVaultDv0001" || actId === "actSlArtAlba0001";
    let gain = 1;
    if (isDive) gain = slState.selectedPath === "faucon" ? 3 : 2;
    else if (isCrit) gain = 2;
    await addSpirit(actor, gain, isDive ? "Attaque Plongeante" : (isCrit ? "Coup Critique" : (item.name ?? "Attaque")));
  }

  // Haut Sceptre : génération automatique de Jauge Magique sur coup d'épée réussi (+1, +2 sur critique)
  // + renforcement automatique (+1 stack) si la cible porte déjà une Lame de Ruine ou sur Ruin Fang !
  if (hasHighScepterClass(actor) && isHit) {
    const actId = Array.isArray(arg1) ? arg2?.subject?._id : null;
    if (item.type === "weapon") {
      await addMagick(actor, isCrit ? 2 : 1, isCrit ? "Coup Critique à l'épée" : (item.name ?? "Épée"));
      if (targetToken?.actor) {
        const hsState = await getOrInitHighScepterState(actor);
        const tgtUuid = targetToken.document?.uuid ?? targetToken.actor.uuid;
        const safeKey = String(tgtUuid).replace(/\./g, "_");
        if (hsState.ruinMarks?.[safeKey] || hsState.ruinMarks?.[tgtUuid]) {
          await applyRuinStack(actor, targetToken, 1, { free: true });
        }
      }
    } else if (actId === "actHsArtFng00001" && targetToken?.actor) {
      await applyRuinStack(actor, targetToken, 1, { free: true });
    }
  }

  // Alchimiste : implante automatiquement +1 Charge d'Élixir sur touche aux Gantelets / arme / Reckless (+2 sur Stake ou Riposte Aérienne)
  if (hasAlchemistClass(actor) && isHit && targetToken?.actor) {
    const actId = Array.isArray(arg1) ? arg2?.subject?._id : null;
    if (actId === "actAlcStake00001" || actId === "actAlcArtStk0001" || actId === "actAlcVifRip0001") {
      await applyElixirStack(actor, targetToken, 2);
    } else if (item.type === "weapon" || actId === "actAlcArtRck0001") {
      await applyElixirStack(actor, targetToken, 1);
    }
  }

  // Archer Magique : Flamefang Arrow plante +1 Rivet Explosif gratuit sur touche ; critique à l'Arc Magique régénère +1 Éther (1×/tour)
  if (hasMagickArcherClass(actor) && isHit) {
    const actId = Array.isArray(arg1) ? arg2?.subject?._id : null;
    if (actId === "actMaArtFlm00001" && targetToken?.actor) {
      await plantExplosiveRivet(actor, targetToken, { free: true });
    }
    if (isCrit) {
      const maState = foundry.utils.deepClone(await getOrInitMagickArcherState(actor));
      if (!maState.perfectSalvoRegenUsedThisTurn && maState.etherCurrent < maState.etherMax) {
        maState.etherCurrent = Math.min(maState.etherMax, maState.etherCurrent + 1);
        maState.perfectSalvoRegenUsedThisTurn = true;
        await actor.setFlag(MODULE_ID, MA_FLAG_KEY, maState);
        await syncEtherItemUses(actor, maState);
        ui.notifications.info(`✨ Critique Archer Magique : +1 Charge d'Éther (${maState.etherCurrent}/${maState.etherMax}) !`);
      }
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

  if (!actor.isOwner) return;

  // Fiel-Lame Sous-classes
  if (hasFielLameClass(actor)) {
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
  }

  // Lance-Esprit (Spirit Lancer)
  if (hasSpiritLancerClass(actor)) {
    if (actId === "actSlHudOpen0001") return openSpiritLancerHUD(actor);
    if (actId === "actSlHealBst0001") return triggerBoost(actor, "heal");
    if (actId === "actSlAtkBst00001") return triggerBoost(actor, "attack");
    if (actId === "actSlOrbGrnd0001") return deployGroundOrb(actor);
    if (actId === "actSlOrbTgt00001") return attachOrbToTarget(actor, targetToken);
    if (actId === "actSlOrbPuls0001") return triggerOrbPulse(actor, actor.name);
    if (actId === "actSlOrbRcl00001") return recallOrb(actor);
    if (actId === "actSlBackstp0001") return triggerBackstep(actor, false);
    if (actId === "actSlArtThrs0001") {
      return consumeSpirit(actor, 1, activity.name ?? "Spirit Lance Thrust");
    }
    if (["actSlArtColP0001", "actSlArtWall0001", "actSlArtCure0001", "actSlArtAlba0001", "actSlArtAegi0001", "actSlSanPurg0001", "actSlAssFur00001", "actSlRevBrk00001", "actSlFauPlg00001"].includes(actId)) {
      return consumeSpirit(actor, 2, activity.name ?? "Art de la Lance");
    }
    if (["actSlArtZone0001", "actSlArtSpir0001", "actSlAssPer00001"].includes(actId)) {
      return consumeSpirit(actor, 3, activity.name ?? "Art de la Lance");
    }
    if (actId === "actSlRevDet00001") {
      const paid = await consumeSpirit(actor, 3, "Détonation de l'Orbe");
      if (paid) await recallOrb(actor, { silent: true });
      return;
    }
    if (["actSlSanBast0001", "actSlAssTmp00001", "actSlFauMet00001"].includes(actId)) {
      return consumeSpirit(actor, 4, activity.name ?? "Art de la Lance");
    }
    if (actId === "actSlAvatar00001") {
      const sl = foundry.utils.deepClone(await getOrInitSpiritLancerState(actor));
      sl.spiritCurrent = sl.spiritMax;
      await actor.setFlag(MODULE_ID, SL_FLAG_KEY, sl);
      await syncSpiritItemUses(actor, sl);
      await triggerBoost(actor, "heal");
      await triggerBoost(actor, "attack");
      return;
    }
  }

  // Haut Sceptre (High Scepter)
  if (hasHighScepterClass(actor)) {
    if (actId === "actHsHudOpen0001") return openHighScepterHUD(actor);
    if (actId === "actHsRuinBld0001") return applyRuinStack(actor, targetToken);
    if (actId === "actHsRuinDet0001") return detonateAllRuinBlades(actor);
    if (actId === "actHsMirage00001") return triggerMirageShift(actor, false);
    if (actId === "actHsEclipse0001") return castEclipse(actor);
    if (actId === "actHsRuinSht0001" || actId === "actHsArtRSh00001") return spendMagick(actor, 1, "Tir de Ruine");
    if (["actHsBlkVenm0001", "actHsArtVnm00001", "actHsArtFng00001", "actHsArtAby00001", "actHsArtAet00001", "actHsEdenGrc0001", "actHsMirAss00001", "actHsSipRen00001"].includes(actId)) {
      return spendMagick(actor, 2, activity.name ?? "Art Magique");
    }
    if (["actHsLumWave0001", "actHsDrkMist0001", "actHsArtLum00001", "actHsArtDrk00001", "actHsArtCrm00001", "actHsEclGrav0001", "actHsEclPil00001", "actHsSipBrk00001"].includes(actId)) {
      return spendMagick(actor, 3, activity.name ?? "Art Magique");
    }
    if (actId === "actHsRuiExec0001") {
      const paid = await spendMagick(actor, 3, "Exécution de Ruine");
      if (paid && targetToken) {
        await applyRuinStack(actor, targetToken, 2, { free: true });
        await detonateRuinBlades(actor, targetToken.document?.uuid ?? targetToken.actor?.uuid);
      }
      return;
    }
    if (["actHsRuiCata0001", "actHsMirMil00001", "actHsSipVor00001"].includes(actId)) {
      return spendMagick(actor, 4, activity.name ?? "Art Magique");
    }
    if (actId === "actHsSipAbs00001") return addMagick(actor, 2, "Absorption d'Éther");
    if (actId === "actHsSouver00001") {
      const hs = foundry.utils.deepClone(await getOrInitHighScepterState(actor));
      hs.magickCurrent = hs.magickMax;
      hs.eclipseState.lockedGeneration = false;
      await actor.setFlag(MODULE_ID, HS_FLAG_KEY, hs);
      await syncMagickItemUses(actor, hs);
      ui.notifications.info(`👑 Tissage Souverain : Jauge Magique remplie (${hs.magickCurrent}/${hs.magickMax}) !`);
      return;
    }
  }

  // Alchimiste (Alchemist DDON)
  if (hasAlchemistClass(actor)) {
    if (actId === "actAlcHudOpn0001") return openAlchemistHUD(actor);
    if (actId === "actAlcElixAd0001") return applyElixirStack(actor, targetToken, 1);
    if (actId === "actAlcBurst00001") return detonateAlchemBurst(actor, "all", { includePillars: true });
    if (actId === "actAlcCountr0001") return triggerAlchemCounter(actor, targetToken);
    if (actId === "actAlcPillar0001") return placeCrystalPillar(actor);
    if (["actAlcDolis00001", "actAlcClust00001", "actAlcArtDol0001", "actAlcArtClu0001", "actAlcArtWll0001", "actAlcArtWav0001", "actAlcArtGrp0001", "actAlcArtAeg0001", "actAlcRemFor0001", "actAlcCatSur0001", "actAlcScuMur0001", "actAlcVifRip0001"].includes(actId)) {
      const st = await getOrInitAlchemistState(actor);
      const sp = computeSpendCrystal(st, 1);
      if (!sp.ok) return ui.notifications.warn(sp.reason);
      await actor.setFlag(MODULE_ID, ALC_FLAG_KEY, sp.nextState);
      await syncCrystalItemUses(actor, sp.nextState);
      return;
    }
    if (["actAlcRemCol0001", "actAlcCatNov0001", "actAlcScuCat0001", "actAlcVifMet0001"].includes(actId)) {
      const st = await getOrInitAlchemistState(actor);
      const sp = computeSpendCrystal(st, 2);
      if (!sp.ok) return ui.notifications.warn(sp.reason);
      await actor.setFlag(MODULE_ID, ALC_FLAG_KEY, sp.nextState);
      await syncCrystalItemUses(actor, sp.nextState);
      return;
    }
    if (actId === "actAlcPhilo00001") {
      const st = foundry.utils.deepClone(await getOrInitAlchemistState(actor));
      st.crystalCharges = st.crystalChargesMax;
      await actor.setFlag(MODULE_ID, ALC_FLAG_KEY, st);
      await syncCrystalItemUses(actor, st);
      if (actor.isOwner) {
        const curTemp = actor.system?.attributes?.hp?.temp ?? 0;
        await actor.update({ "system.attributes.hp.temp": Math.max(curTemp, 30) });
      }
      ui.notifications.info(`👑 Pierre Philosophale : Charges Cristallines pleines (${st.crystalCharges}/${st.crystalChargesMax}) + 30 PV temp. !`);
      return;
    }
  }

  // Archer Magique (Magick Archer)
  if (hasMagickArcherClass(actor)) {
    if (actId === "actMaHudOpen0001") return openMagickArcherHUD(actor);
    if (actId === "actMaLockAdd0001") return addLock(actor, targetToken);
    if (actId === "actMaFireSlv0001") return fireLockedSalvo(actor);
    if (actId === "actMaRivetPl0001") return plantExplosiveRivet(actor, targetToken);
    if (actId === "actMaRecovAr0001") return fireRecoveryArrow(actor, targetToken);
    if (actId === "actMaRicoche0001") return fireRicochet(actor, false);
    if (actId === "actMaMartyr00001") return openMagickArcherHUD(actor);
    if (["actMaFrostHt0001", "actMaArtFrs00001", "actMaArtWrd00001", "actMaEleEgd00001"].includes(actId)) {
      const st = await getOrInitMagickArcherState(actor);
      const sp = computeSpendEther(st, 1);
      if (!sp.ok) return ui.notifications.warn(sp.reason);
      await actor.setFlag(MODULE_ID, MA_FLAG_KEY, sp.nextState);
      await syncEtherItemUses(actor, sp.nextState);
      return;
    }
    if (["actMaSoporif0001", "actMaArtSop00001", "actMaArtSix00001", "actMaArtFlm00001", "actMaArtVrt00001", "actMaArtScn00001", "actMaArtShk00001", "actMaRicCag00001", "actMaRivFlm00001", "actMaEleVul00001", "actMaMarSun00001"].includes(actId)) {
      const st = await getOrInitMagickArcherState(actor);
      const sp = computeSpendEther(st, 2);
      if (!sp.ok) return ui.notifications.warn(sp.reason);
      await actor.setFlag(MODULE_ID, MA_FLAG_KEY, sp.nextState);
      await syncEtherItemUses(actor, sp.nextState);
      return;
    }
    if (["actMaAvalanc0001", "actMaRicOrg00001", "actMaRivPlu00001", "actMaEleBen00001"].includes(actId)) {
      const st = await getOrInitMagickArcherState(actor);
      const sp = computeSpendEther(st, 3);
      if (!sp.ok) return ui.notifications.warn(sp.reason);
      await actor.setFlag(MODULE_ID, MA_FLAG_KEY, sp.nextState);
      await syncEtherItemUses(actor, sp.nextState);
      return;
    }
    if (actId === "actMaMarImm00001") {
      const hp = actor.system?.attributes?.hp;
      if (hp && hp.value > 5 && actor.isOwner) {
        await actor.update({ "system.attributes.hp.value": hp.value - 5 });
      }
      const st = foundry.utils.deepClone(await getOrInitMagickArcherState(actor));
      st.etherCurrent = Math.min(st.etherMax, (st.etherCurrent ?? 0) + 2);
      await actor.setFlag(MODULE_ID, MA_FLAG_KEY, st);
      await syncEtherItemUses(actor, st);
      ui.notifications.info(`🔥 Immolation (-5 PV) : +2 Charges d'Éther (${st.etherCurrent}/${st.etherMax}) !`);
      return;
    }
    if (actId === "actMaSouver00001") {
      const st = foundry.utils.deepClone(await getOrInitMagickArcherState(actor));
      st.etherCurrent = st.etherMax;
      await actor.setFlag(MODULE_ID, MA_FLAG_KEY, st);
      await syncEtherItemUses(actor, st);
      ui.notifications.info(`👑 Arc Souverain : Charges d'Éther restaurées (${st.etherCurrent}/${st.etherMax}) !`);
      return;
    }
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
    } else if (detectSpiritLancerPath(actor)) {
      await getOrInitSpiritLancerState(actor);
      ui.notifications.info(`✨ Sous-classe détectée : ${item.name} activée sur le HUD Lance-Esprit.`);
    }
  } else if (item.type === "class" && (item.system?.identifier === "spirit-lancer" || /lance[- ]?esprit|spirit[- ]?lancer/i.test(item.name ?? ""))) {
    const sl = await getOrInitSpiritLancerState(actor);
    await syncSpiritItemUses(actor, sl);
    ui.notifications.info(`✨ Jauge d'Esprit initialisée pour ${actor.name} (0/${sl.spiritMax}).`);
  } else if (item.type === "subclass" && item.system?.classIdentifier === "spirit-lancer") {
    if (detectSpiritLancerPath(actor)) {
      await getOrInitSpiritLancerState(actor);
      ui.notifications.info(`✨ Sous-classe détectée : ${item.name} activée sur le HUD Lance-Esprit.`);
    }
  } else if (item.type === "class" && (item.system?.identifier === "high-scepter" || /haut[- ]?sceptre|high[- ]?scepter/i.test(item.name ?? ""))) {
    const hs = await getOrInitHighScepterState(actor);
    await syncMagickItemUses(actor, hs);
    ui.notifications.info(`🔮 Jauge Magique initialisée pour ${actor.name} (0/${hs.magickMax}).`);
  } else if (item.type === "subclass" && item.system?.classIdentifier === "high-scepter") {
    if (detectHighScepterPath(actor)) {
      await getOrInitHighScepterState(actor);
      ui.notifications.info(`🔮 Sous-classe détectée : ${item.name} activée sur le HUD Haut Sceptre.`);
    }
  } else if (item.type === "class" && (item.system?.identifier === "alchemist-ddon" || /alchimiste|alchemist/i.test(item.name ?? ""))) {
    const alc = await getOrInitAlchemistState(actor);
    await syncCrystalItemUses(actor, alc);
    ui.notifications.info(`🧪 Alchimiste initialisé pour ${actor.name} (${alc.crystalCharges}/${alc.crystalChargesMax} Cristaux).`);
  } else if (item.type === "subclass" && item.system?.classIdentifier === "alchemist-ddon") {
    if (detectAlchemistPath(actor)) {
      await getOrInitAlchemistState(actor);
      ui.notifications.info(`🧪 Sous-classe détectée : ${item.name} activée sur le HUD Alchimiste.`);
    }
  } else if (item.type === "class" && (item.system?.identifier === "magick-archer" || /archer magique|magick[- ]?archer/i.test(item.name ?? ""))) {
    const ma = await getOrInitMagickArcherState(actor);
    await syncEtherItemUses(actor, ma);
    ui.notifications.info(`🏹 Archer Magique initialisé pour ${actor.name} (${ma.etherCurrent}/${ma.etherMax} Éther, ${ma.maxLocks} Verrous).`);
  } else if (item.type === "subclass" && item.system?.classIdentifier === "magick-archer") {
    if (detectMagickArcherPath(actor)) {
      await getOrInitMagickArcherState(actor);
      ui.notifications.info(`🏹 Sous-classe détectée : ${item.name} activée sur le HUD Archer Magique.`);
    }
  }
});

/**
 * Hooks de combat (Croupier + Fiel-Lame + Lance-Esprit + Haut Sceptre + Alchimiste).
 */
Hooks.on("combatStart", async (combat) => {
  if (!game.user.isGM) return;
  for (const combatant of combat.combatants) {
    if (combatant.actor && hasFielLameClass(combatant.actor)) {
      await handleFielLameCombatStart(combatant.actor);
    }
    if (combatant.actor && hasSpiritLancerClass(combatant.actor)) {
      await handleSpiritLancerCombatStart(combatant.actor);
    }
    if (combatant.actor && hasHighScepterClass(combatant.actor)) {
      await handleHighScepterCombatStart(combatant.actor);
    }
    if (combatant.actor && hasAlchemistClass(combatant.actor)) {
      await handleAlchemistCombatStart(combatant.actor);
    }
  }
});

Hooks.on("deleteCombat", async (combat) => {
  if (!game.user.isGM) return;
  for (const combatant of combat.combatants) {
    if (combatant.actor && hasFielLameClass(combatant.actor)) {
      await handleFielLameCombatEnd(combatant.actor);
    }
    if (combatant.actor && hasSpiritLancerClass(combatant.actor)) {
      await handleSpiritLancerCombatEnd(combatant.actor);
    }
    if (combatant.actor && hasHighScepterClass(combatant.actor)) {
      await handleHighScepterCombatEnd(combatant.actor);
    }
    if (combatant.actor && hasAlchemistClass(combatant.actor)) {
      await handleAlchemistCombatEnd(combatant.actor);
    }
    if (combatant.actor && hasMagickArcherClass(combatant.actor)) {
      await handleMagickArcherCombatEnd(combatant.actor);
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
  if (prevActor && hasMagickArcherClass(prevActor)) {
    await handleMagickArcherTurnEnd(prevActor);
  }

  const currActor = combat.combatant?.actor ?? null;
  if (currActor && hasFielLameClass(currActor)) {
    await handleFielLameTurnStart(currActor);
  }
  if (currActor && hasCroupierClass(currActor)) {
    await handleCroupierTurnStart(currActor);
  }
  if (currActor && hasSpiritLancerClass(currActor)) {
    await handleSpiritLancerTurnStart(currActor);
  }
  if (currActor && hasHighScepterClass(currActor)) {
    await handleHighScepterTurnStart(currActor);
  }
  if (currActor && hasMagickArcherClass(currActor)) {
    await handleMagickArcherTurnStart(currActor);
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

  if (hasSpiritLancerClass(actor)) {
    const sl = await handleSpiritLancerRest(actor, isLongRest);
    if (sl) {
      ui.notifications.info(`✨ ${actor.name} (${isLongRest ? "Repos long" : "Repos court"}) : plancher d'Esprit prêt pour le prochain combat.`);
    }
  }

  if (hasHighScepterClass(actor)) {
    const hs = await handleHighScepterRest(actor, isLongRest);
    if (hs) {
      ui.notifications.info(`🔮 ${actor.name} (${isLongRest ? "Repos long" : "Repos court"}) : plancher Magique prêt pour le prochain combat.`);
    }
  }

  if (hasAlchemistClass(actor)) {
    const alc = await handleAlchemistRest(actor);
    if (alc) {
      ui.notifications.info(`🧪 ${actor.name} : Charges Cristallines restaurées (${alc.crystalCharges}/${alc.crystalChargesMax}).`);
    }
  }

  if (hasMagickArcherClass(actor)) {
    const ma = await handleMagickArcherRest(actor, isLongRest);
    if (ma) {
      ui.notifications.info(`🏹 ${actor.name} : Charges d'Éther restaurées (${ma.etherCurrent}/${ma.etherMax})${isLongRest ? " et pénalité Trait du Martyr levée" : ""}.`);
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

  if (foundry.utils.hasProperty(changes, `flags.${MODULE_ID}.${SL_FLAG_KEY}`)) {
    const slHud = activeSpiritLancerHuds.get(actor.id);
    if (slHud?.rendered) slHud.render({ force: false });
    refreshDdonOverlay(actor);
  }

  if (foundry.utils.hasProperty(changes, `flags.${MODULE_ID}.${HS_FLAG_KEY}`)) {
    const hsHud = activeHighScepterHuds.get(actor.id);
    if (hsHud?.rendered) hsHud.render({ force: false });
    refreshDdonOverlay(actor);
  }

  if (foundry.utils.hasProperty(changes, `flags.${MODULE_ID}.${ALC_FLAG_KEY}`)) {
    const alcHud = activeAlchemistHuds.get(actor.id);
    if (alcHud?.rendered) alcHud.render({ force: false });
    refreshDdonOverlay(actor);
  }

  if (foundry.utils.hasProperty(changes, `flags.${MODULE_ID}.${MA_FLAG_KEY}`)) {
    const maHud = activeMagickArcherHuds.get(actor.id);
    if (maHud?.rendered) maHud.render({ force: false });
    refreshDdonOverlay(actor);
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