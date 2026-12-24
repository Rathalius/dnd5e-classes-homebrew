/**
 * Point d'entrée principal du module Foundry VTT `croupier-dnd5e`.
 * - Expose l'API publique `game.modules.get("croupier-dnd5e").api`
 * - Enregistre les hooks de repos dnd5e (`dnd5e.restCompleted`)
 * - Synchronise automatiquement le HUD ouvert lorsque l'acteur est mis à jour
 */

import {
  MODULE_ID,
  FLAG_KEY,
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
  console.log(`${MODULE_ID} | Initialisation du module Croupier (D&D 5.5)`);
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
 * Hook dnd5e v4+ / v6+ : Restauration des charges tactiques sur Repos court / Repos long.
 * Le sabot de 52 cartes n'est jamais "épuisé" grâce au reshuffle automatique.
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
 * Met à jour le HUD si les flags de l'acteur changent (ex. après un repos ou action MJ).
 */
Hooks.on("updateActor", (actor, changes) => {
  const hud = activeHuds.get(actor.id);
  if (hud?.rendered && foundry.utils.hasProperty(changes, `flags.${MODULE_ID}`)) {
    hud.render({ force: false });
  }
});
