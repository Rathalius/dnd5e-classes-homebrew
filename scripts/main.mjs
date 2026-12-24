/**
 * Point d'entrée principal du module Foundry VTT `dnd5e-classes-homebrew`.
 * - Expose l'API publique `game.modules.get("dnd5e-classes-homebrew").api`
 * - Ajoute automatiquement le bouton "Table du Croupier" sur la fiche de tout personnage Croupier
 * - Ouvre le HUD automatiquement quand on utilise la capacité "Sabot du Croupier"
 * - Synchronise automatiquement le Deck quand on glisse-dépose une sous-classe Deck
 * - Restaure les charges sur Repos court / Repos long (`dnd5e.restCompleted`)
 */

import {
  MODULE_ID,
  FLAG_KEY,
  hasCroupierClass,
  detectDeckFromSubclass,
  getOrInitState,
  playHand,
  discardAndRedraw,
  handleCroupierRest
} from "./croupier-state.mjs";
import { evaluatePokerHand, fisherYatesShuffle, createStandardDeck } from "./poker-engine.mjs";
import { JOKER_CATALOG, evaluateJokers } from "./jokers.mjs";
import { DECKS, getProgressionForLevel } from "./decks.mjs";
import { CroupierHUD } from "./croupier-hud.mjs";

const activeHuds = new Map();

/**
 * Ouvre (ou met au premier plan) le HUD Croupier pour un acteur donné.
 * @param {Actor} [actor]
 * @returns {CroupierHUD|null}
 */
export function openCroupierHUD(actor = null) {
  const targetActor = actor ?? canvas.tokens?.controlled?.[0]?.actor ?? game.user?.character;
  if (!targetActor) {
    ui.notifications.warn("Sélectionnez un token ou assignez un personnage pour ouvrir la Table du Croupier.");
    return null;
  }

  let hud = activeHuds.get(targetActor.id);
  if (!hud) {
    hud = new CroupierHUD(targetActor);
    activeHuds.set(targetActor.id, hud);
  }
  hud.render({ force: true });
  return hud;
}

Hooks.once("init", () => {
  console.log(`${MODULE_ID} | Initialisation du module Classes Homebrew D&D 5.5`);
});

Hooks.once("ready", () => {
  const mod = game.modules.get(MODULE_ID);
  if (mod) {
    const croupierApi = {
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
    };
    mod.api = {
      croupier: croupierApi,
      openCroupierHUD
    };
  }
  console.log(`${MODULE_ID} | API prête (game.modules.get("${MODULE_ID}").api)`);
});

/**
 * Ajoute un contrôle d'en-tête "Table du Croupier" sur les fiches ApplicationV2 (dnd5e v4+/v6+).
 */
Hooks.on("getHeaderControlsApplicationV2", (app, controls) => {
  const actor = app?.document;
  if (!actor || actor.documentName !== "Actor" || !hasCroupierClass(actor)) return;
  if (controls.some(c => c.action === "openCroupierHud")) return;
  controls.push({
    icon: "fa-solid fa-spade",
    label: "Table du Croupier",
    action: "openCroupierHud",
    onClick: () => openCroupierHUD(actor)
  });
});

/**
 * Fallback pour les fiches ActorSheet v1 éventuelles.
 */
Hooks.on("getActorSheetHeaderButtons", (sheet, buttons) => {
  const actor = sheet?.actor;
  if (!actor || !hasCroupierClass(actor)) return;
  buttons.unshift({
    label: "Croupier",
    class: "croupier-open-hud",
    icon: "fas fa-spade",
    onclick: () => openCroupierHUD(actor)
  });
});

/**
 * Ouvre automatiquement la Table du Croupier lorsque le joueur utilise la capacité "Sabot du Croupier".
 */
Hooks.on("dnd5e.postUseActivity", (activity) => {
  const item = activity?.item;
  const actor = item?.actor;
  if (!item || !actor) return;
  if (item.system?.identifier === "sabot-du-croupier" || /sabot du croupier/i.test(item.name ?? "")) {
    openCroupierHUD(actor);
  }
});

/**
 * Initialise automatiquement le sabot ou synchronise le Deck lors de l'ajout de la classe / sous-classe.
 */
Hooks.on("createItem", async (item) => {
  const actor = item?.parent;
  if (!actor || actor.documentName !== "Actor" || !actor.isOwner) return;

  if (item.type === "class" && (item.system?.identifier === "croupier" || /croupier/i.test(item.name ?? ""))) {
    await getOrInitState(actor);
    ui.notifications.info(`🃏 Sabot du Croupier initialisé pour ${actor.name} (52 cartes, 5 en main).`);
  } else if (item.type === "subclass" && (item.system?.classIdentifier === "croupier" || /deck/i.test(item.name ?? ""))) {
    const deck = detectDeckFromSubclass(actor);
    if (deck) {
      await getOrInitState(actor);
      ui.notifications.info(`🃏 Sous-classe détectée : ${item.name} activé sur la Table du Croupier.`);
    }
  }
});

/**
 * Hook dnd5e v4+ / v6+ : Restauration des charges tactiques sur Repos court / Repos long.
 */
Hooks.on("dnd5e.restCompleted", async (actor, result) => {
  if (!actor?.getFlag(MODULE_ID, FLAG_KEY)) return;
  const isLongRest = Boolean(result?.longRest || result?.type === "long");
  const updated = await handleCroupierRest(actor, isLongRest);
  if (updated) {
    ui.notifications.info(
      `🃏 ${actor.name} (${isLongRest ? "Repos long" : "Repos court"}) : Défausses ${updated.discardCharges.value}/${updated.discardCharges.max}, Charges de Deck ${updated.deckCharges.value}/${updated.deckCharges.max}.`
    );
  }
});

/**
 * Rafraîchit le HUD ouvert lorsque les flags de l'acteur changent.
 */
Hooks.on("updateActor", (actor, changes) => {
  const hud = activeHuds.get(actor.id);
  if (hud?.rendered && foundry.utils.hasProperty(changes, `flags.${MODULE_ID}`)) {
    hud.render({ force: false });
  }
});
