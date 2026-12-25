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
  handleCroupierTurnStart,
  handleCroupierRest
} from "./croupier-state.mjs";
import { evaluatePokerHand, fisherYatesShuffle, createStandardDeck } from "./poker-engine.mjs";
import { JOKER_CATALOG, evaluateJokers } from "./jokers.mjs";
import { DECKS, getProgressionForLevel } from "./decks.mjs";
import { CroupierHUD } from "./croupier-hud.mjs";

import {
  FL_FLAG_KEY,
  hasFielLameClass,
  detectFielLamePath,
  getOrInitFielLameState,
  syncDevilTriggerItemUses,
  registerStyledAttack,
  triggerTaunt,
  toggleDevilTrigger,
  activateSinDevilTrigger,
  handleFielLameCombatStart,
  handleFielLameTurnStart,
  handleFielLameTurnEnd,
  handleFielLameDamageTaken,
  handleFielLameRest
} from "./fiel-lame/fl-state.mjs";
import { STYLE_RANKS, FIEL_LAME_PATHS, getFielLameProgression } from "./fiel-lame/fl-engine.mjs";
import { FielLameHUD, FielLameDTHUD, openWeaponMasteryPicker } from "./fiel-lame/fl-hud.mjs";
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
        FielLameDTHUD,
        openWeaponMasteryPicker
      },
      openCroupierHUD,
      openFielLameHUD,
      openFielLameDTHUD
    };
  }
  console.log(`${MODULE_ID} | API prête (game.modules.get("${MODULE_ID}").api)`);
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
  if (!actor || !actor.isOwner || !hasFielLameClass(actor)) return;

  const isCrit = Boolean(roll?.isCritical);
  await registerStyledAttack(actor, item.id, item.type ?? "weapon", isCrit, item.name ?? "Attaque");
});

/**
 * Ouverture automatique des HUD lorsqu'on utilise les capacités signatures sur la fiche.
 */
Hooks.on("dnd5e.postUseActivity", (activity) => {
  const item = activity?.item;
  const actor = item?.actor;
  if (!item || !actor) return;

  const id = item.system?.identifier ?? "";
  const name = item.name ?? "";

  if (id === "sabot-du-croupier" || /sabot du croupier/i.test(name)) {
    openCroupierHUD(actor);
  } else if (activity._id === "actFlStyleHud001") {
    openFielLameHUD(actor);
  } else if (id === "provocation-fl" || activity._id === "actFlTaunt000001") {
    if (hasFielLameClass(actor)) triggerTaunt(actor, 1);
  } else if (id === "devil-trigger-fl" || activity._id === "actFlDevTrig0001") {
    if (hasFielLameClass(actor)) openFielLameDTHUD(actor);
  } else if (activity._id === "actFlSinDevT0001") {
    if (hasFielLameClass(actor)) activateSinDevilTrigger(actor);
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
    setTimeout(() => openWeaponMasteryPicker(actor), 600);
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
  if (!hasFielLameClass(actor)) return;
  const newHp = foundry.utils.getProperty(changes, "system.attributes.hp.value");
  const oldHp = actor.system?.attributes?.hp?.value;
  if (typeof newHp === "number" && typeof oldHp === "number" && newHp < oldHp) {
    options._fielLameDamageTaken = oldHp - newHp;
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
        : `⚔️ ${actor.name} (Repos court) : Étincelle Démoniaque prête (prochain combat à 2 runes DT).`;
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
  }

  if (options?._fielLameDamageTaken > 0 && game.user.id === userId) {
    await handleFielLameDamageTaken(actor, options._fielLameDamageTaken);
  }
});
