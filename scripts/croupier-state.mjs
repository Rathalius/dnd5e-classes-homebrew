/**
 * Gestion de l'état Croupier sur les flags d'Acteur Foundry VTT (`flags.croupier-dnd5e.state`),
 * résolution de `playHand`, `discardAndRedraw` et hooks de Repos Court / Long.
 */

import {
  evaluatePokerHand,
  discardAndDrawFromDeck,
  returnShuffleAndRedraw,
  resetFullDeck
} from "./poker-engine.mjs";
import { evaluateJokers } from "./jokers.mjs";
import { getProgressionForLevel, resolveDeckEffect, DECKS } from "./decks.mjs";

export const MODULE_ID = "dnd5e-classes-homebrew";
export const FLAG_KEY = "croupierState";
export const HAND_SIZE = 5;

/**
 * Vérifie si l'acteur possède la classe Croupier.
 * @param {Actor} actor
 * @returns {boolean}
 */
export function hasCroupierClass(actor) {
  return Boolean(
    actor?.items?.find(
      i => i.type === "class" && (i.system?.identifier === "croupier" || /croupier|joker/i.test(i.name ?? ""))
    )
  );
}

/**
 * Détecte automatiquement le Deck actif à partir de la sous-classe équipée sur l'acteur.
 * @param {Actor} actor
 * @returns {string|null} "melee" | "magie" | "support" | "soins" | null
 */
export function detectDeckFromSubclass(actor) {
  const sub = actor?.items?.find(
    i => i.type === "subclass" && (i.system?.classIdentifier === "croupier" || /deck/i.test(i.name ?? ""))
  );
  if (!sub) return null;
  const id = (sub.system?.identifier || sub.name || "").toLowerCase();
  if (id.includes("melee") || id.includes("mêlée") || id.includes("lames")) return "melee";
  if (id.includes("magie") || id.includes("arcane") || id.includes("chaos")) return "magie";
  if (id.includes("support") || id.includes("atout") || id.includes("contrôle")) return "support";
  if (id.includes("soin") || id.includes("cœur") || id.includes("coeur") || id.includes("grâce")) return "soins";
  return null;
}

/**
 * Détermine le niveau de Croupier de l'acteur (ou niveau global par défaut).
 * @param {Actor} actor
 * @returns {number}
 */
export function getActorCroupierLevel(actor) {
  const croupierClass = actor?.items?.find(
    i => i.type === "class" && (i.system?.identifier === "croupier" || /croupier|joker/i.test(i.name ?? ""))
  );
  if (croupierClass?.system?.levels) return croupierClass.system.levels;
  return actor?.system?.details?.level ?? 1;
}

/**
 * Retourne le modificateur de Charisme (minimum 1 pour les calculs de multiplicateur).
 * @param {Actor} actor
 * @returns {number}
 */
export function getActorChaMod(actor) {
  const raw = actor?.system?.abilities?.cha?.mod ?? 0;
  return Math.max(1, Number(raw) || 1);
}

/**
 * Construit un état Croupier neuf : 52 cartes mélangées, 5 cartes en main, 47 dans le sabot, 0 en défausse.
 * @param {number} [level=1]
 * @param {string} [selectedDeck="none"]
 */
export function buildInitialState(level = 1, selectedDeck = "none") {
  const prog = getProgressionForLevel(level);
  const { deck, hand, discardPile } = resetFullDeck(HAND_SIZE);

  return {
    deck,
    hand,
    discardPile,
    discardedThisTurn: false,
    discardCharges: { value: prog.discardMax, max: prog.discardMax },
    deckCharges: { value: prog.deckChargesMax, max: prog.deckChargesMax },
    jokerSlots: prog.jokerSlots,
    equippedJokers: [],
    multCap: prog.multCap,
    selectedDeck: level >= 3 && selectedDeck === "none" ? "melee" : selectedDeck
  };
}

/**
 * Récupère l'état Croupier d'un acteur ou l'initialise proprement s'il n'existe pas encore.
 * @param {Actor} actor
 */
export async function getOrInitState(actor) {
  let state = actor.getFlag(MODULE_ID, FLAG_KEY);
  const level = getActorCroupierLevel(actor);
  const prog = getProgressionForLevel(level);

  const detectedDeck = detectDeckFromSubclass(actor);
  const totalKnown = (state?.hand?.length ?? 0) + (state?.deck?.length ?? 0) + (state?.discardPile?.length ?? 0);

  if (!state || !Array.isArray(state.hand) || !Array.isArray(state.deck) || totalKnown !== 52) {
    state = buildInitialState(level, detectedDeck ?? state?.selectedDeck ?? "none");
    await actor.setFlag(MODULE_ID, FLAG_KEY, state);
    return state;
  }

  // Synchronise les plafonds, la pile de défausse et la sous-classe (Deck) si le personnage a pris un niveau
  const needsSync =
    !Array.isArray(state.discardPile) ||
    state.multCap !== prog.multCap ||
    state.jokerSlots !== prog.jokerSlots ||
    state.discardCharges.max !== prog.discardMax ||
    state.deckCharges.max !== prog.deckChargesMax ||
    (detectedDeck && state.selectedDeck !== detectedDeck);

  if (needsSync) {
    state = foundry.utils.deepClone(state);
    if (!Array.isArray(state.discardPile)) state.discardPile = [];
    state.multCap = prog.multCap;
    state.jokerSlots = prog.jokerSlots;
    state.discardCharges.max = prog.discardMax;
    state.discardCharges.value = Math.min(state.discardCharges.value, prog.discardMax);
    state.deckCharges.max = prog.deckChargesMax;
    state.deckCharges.value = Math.min(state.deckCharges.value, prog.deckChargesMax);
    if (detectedDeck) state.selectedDeck = detectedDeck;
    if (state.equippedJokers.length > prog.jokerSlots) {
      state.equippedJokers = state.equippedJokers.slice(0, prog.jokerSlots);
    }
    await actor.setFlag(MODULE_ID, FLAG_KEY, state);
  }

  return state;
}

/**
 * Calcule l'aperçu complet d'une sélection de cartes sans modifier l'état de l'acteur.
 * Utilisé à la fois par le HUD (aperçu en direct) et par `playHand`.
 */
export function previewHandResult(actor, state, selectedCardIds, { breakCap = false } = {}) {
  const idSet = new Set(selectedCardIds);
  const playedCards = state.hand.filter(c => idSet.has(c.id));
  if (playedCards.length === 0 || playedCards.length > 5) return null;

  const level = getActorCroupierLevel(actor);
  const chaMod = getActorChaMod(actor);
  const handEval = evaluatePokerHand(playedCards);

  const jokerResult = evaluateJokers(state.equippedJokers, {
    handEval,
    playedCards,
    selectedDeck: state.selectedDeck,
    discardedThisTurn: Boolean(state.discardedThisTurn),
    level,
    chaMod
  });

  // Aucun plafond artificiel : chaque main de poker récompense sa rareté (×1 à ×8) + Jokers
  const effectiveMult = handEval.baseMult + jokerResult.multBonus;
  const chaBonus = effectiveMult * chaMod;
  const totalBonus = chaBonus + jokerResult.flatBonus;

  const deckEffect = resolveDeckEffect({
    selectedDeck: state.selectedDeck,
    handEval,
    playedCards,
    effectiveMult,
    totalBonus,
    chaMod,
    level
  });

  return {
    playedCards,
    handEval,
    jokerResult,
    chaMod,
    effectiveMult,
    chaBonus,
    totalBonus,
    deckEffect
  };
}

/**
 * Joue une main de 1 à 5 cartes :
 * 1) Évalue la main + Jokers de gauche à droite
 * 2) Calcule multEffectif * Mod. CHA (plafonné par niveau) + bonus plats
 * 3) Applique l'effet du Deck (dégâts / soin sur cible si autorisé + carte de chat détaillée)
 * 4) Remet immédiatement les cartes jouées dans le sabot + Fisher-Yates shuffle
 * 5) Repioche jusqu'à 5 cartes.
 *
 * @param {Actor} actor
 * @param {string[]} selectedCardIds
 * @param {Token|null} [targetToken=null]
 * @param {{ breakCap?: boolean, autoApplyHp?: boolean }} [options={}]
 */
export async function playHand(actor, selectedCardIds, targetToken = null, options = {}) {
  const state = await getOrInitState(actor);
  const preview = previewHandResult(actor, state, selectedCardIds, options);
  if (!preview) {
    ui?.notifications?.warn("Sélectionnez entre 1 et 5 cartes à jouer.");
    return null;
  }

  // 4 & 5) Retrait des cartes jouées vers la pile de défausse (jusqu'au Repos long) + pioche dans le sabot restant
  const { drawnCards, nextHand, nextDeck, nextDiscardPile } = discardAndDrawFromDeck(
    state.deck,
    state.hand,
    state.discardPile ?? [],
    selectedCardIds,
    HAND_SIZE
  );

  const updatedState = {
    ...foundry.utils.deepClone(state),
    hand: nextHand,
    deck: nextDeck,
    discardPile: nextDiscardPile
  };
  await actor.setFlag(MODULE_ID, FLAG_KEY, updatedState);

  // Application directe aux PV de la cible (ou via socket GM si le joueur cible un ennemi)
  let hpAppliedText = "";
  const targetActor = targetToken?.actor ?? null;
  if (options.autoApplyHp && targetActor) {
    const hp = targetActor.system?.attributes?.hp;
    if (hp && (preview.deckEffect.mode === "damage" || preview.deckEffect.mode === "heal")) {
      if (targetActor.isOwner) {
        if (preview.deckEffect.mode === "damage") {
          const nextHp = Math.max(0, hp.value - preview.totalBonus);
          await targetActor.update({ "system.attributes.hp.value": nextHp });
          hpAppliedText = `<p><strong>Cible (${targetToken.name}) :</strong> -${preview.totalBonus} PV (${hp.value} → ${nextHp}).</p>`;
        } else if (preview.deckEffect.mode === "heal") {
          const healed = Math.min(hp.max - hp.value, preview.totalBonus);
          const overflow = preview.totalBonus - healed;
          const nextHp = hp.value + healed;
          const nextTemp = Math.max(hp.temp ?? 0, overflow);
          await targetActor.update({
            "system.attributes.hp.value": nextHp,
            "system.attributes.hp.temp": nextTemp
          });
          hpAppliedText = `<p><strong>Cible (${targetToken.name}) :</strong> +${healed} PV${overflow > 0 ? ` et ${overflow} PV temp.` : ""}.</p>`;
        }
      } else if (game.users?.activeGM) {
        game.socket?.emit(`module.${MODULE_ID}`, {
          type: "croupierApplyHp",
          sceneId: targetToken.scene?.id ?? canvas.scene?.id,
          tokenId: targetToken.id,
          actorId: targetActor.id,
          mode: preview.deckEffect.mode,
          amount: preview.totalBonus
        });
        hpAppliedText = preview.deckEffect.mode === "damage"
          ? `<p><strong>Cible (${targetToken.name}) :</strong> -${preview.totalBonus} PV appliqués automatiquement.</p>`
          : `<p><strong>Cible (${targetToken.name}) :</strong> +${preview.totalBonus} PV appliqués automatiquement.</p>`;
      }
    }
  }

  // Carte de chat riche
  const deckInfo = DECKS[state.selectedDeck] ?? DECKS.none;
  const cardsHtml = preview.playedCards
    .map(c => `<span class="croupier-chip ${c.color}">${c.label}${c.symbol}</span>`)
    .join(" ");

  const jokersHtml = preview.jokerResult.logs.length
    ? `<div class="croupier-chat-jokers"><strong>Jokers (G → D) :</strong> ${preview.jokerResult.logs.join(" • ")}</div>`
    : "";

  const notesHtml = preview.deckEffect.notes
    .map(n => `<li>${n.replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>").replace(/\*(.*?)\*/g, "<em>$1</em>")}</li>`)
    .join("");

  const content = `
    <div class="croupier-chat-card">
      <header>
        <h3>🃏 ${preview.handEval.name} — ${deckInfo.shortName}</h3>
        <div class="croupier-chat-cards">${cardsHtml}</div>
      </header>
      <div class="croupier-chat-math">
        <span>Mult. <strong>×${preview.effectiveMult}</strong>${preview.jokerResult.multBonus > 0 ? ` <em>(main ×${preview.handEval.baseMult} + Jokers +${preview.jokerResult.multBonus})</em>` : ""} × CHA <strong>+${preview.chaMod}</strong> = <strong>+${preview.chaBonus}</strong></span>
        ${preview.jokerResult.flatBonus > 0 ? `<span> + Jetons Jokers <strong>+${preview.jokerResult.flatBonus}</strong></span>` : ""}
        <div class="croupier-chat-total">${preview.deckEffect.summary}</div>
      </div>
      ${jokersHtml}
      <ul class="croupier-chat-notes">${notesHtml}</ul>
      ${hpAppliedText}
      <footer>
        <small>🗑️ ${preview.playedCards.length} carte(s) retirée(s) jusqu'au Repos long • ${drawnCards.length} piochée(s) • Sabot : ${updatedState.deck.length}/52 (Défausse : ${updatedState.discardPile.length}).</small>
      </footer>
    </div>
  `;

  if (typeof ChatMessage !== "undefined") {
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      content
    });
  }

  return { preview, state: updatedState, drawnCards };
}

/**
 * Défausse 1 à 5 cartes (illimitée — coûte 1 Action Bonus) : remet les cartes défaussées dans le sabot,
 * exécute un Fisher-Yates shuffle sur le sabot et repioche pour compléter la main jusqu'à 5 cartes.
 * (Ne modifie pas `discardPile`, qui contient uniquement les cartes jouées jusqu'au Repos long.)
 *
 * @param {Actor} actor
 * @param {string[]} selectedCardIds
 */
export async function discardAndRedraw(actor, selectedCardIds) {
  const state = await getOrInitState(actor);
  if (!Array.isArray(selectedCardIds) || selectedCardIds.length === 0) {
    ui?.notifications?.warn("Sélectionnez au moins 1 carte à défausser.");
    return null;
  }
  if (state.deck.length === 0) {
    ui?.notifications?.warn("Le sabot est vide : impossible de renouveler vos cartes avant un Repos long.");
    return null;
  }

  const { removedCards, drawnCards, nextHand, nextDeck } = returnShuffleAndRedraw(
    state.deck,
    state.hand,
    selectedCardIds,
    HAND_SIZE
  );

  const updatedState = {
    ...foundry.utils.deepClone(state),
    hand: nextHand,
    deck: nextDeck,
    discardedThisTurn: true
  };
  await actor.setFlag(MODULE_ID, FLAG_KEY, updatedState);

  if (typeof ChatMessage !== "undefined") {
    const discardedHtml = removedCards
      .map(c => `<span class="croupier-chip ${c.color}">${c.label}${c.symbol}</span>`)
      .join(" ");
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      content: `
        <div class="croupier-chat-card croupier-chat-discard">
          <h3>♻️ Défausse tactique (Action Bonus)</h3>
          <div class="croupier-chat-cards">${discardedHtml}</div>
          <p><small>🔀 Cartes remises dans le sabot, sabot remélangé (Fisher-Yates), ${drawnCards.length} nouvelle(s) carte(s) piochée(s) • Sabot : ${updatedState.deck.length} (Jouées en défausse : ${updatedState.discardPile.length}/52).</small></p>
        </div>
      `
    });
  }

  return { removedCards, drawnCards, state: updatedState };
}

/**
 * Défausse définitivement 1 carte de la main vers `discardPile` (jusqu'au Repos long)
 * et pioche 1 carte du sabot restant (utilisé par Esquive du Joueur).
 * @param {Actor} actor
 */
export async function burnOneCardForEvasion(actor) {
  const state = await getOrInitState(actor);
  if (!state.hand.length) {
    ui?.notifications?.warn("Aucune carte en main pour utiliser Esquive du Joueur.");
    return null;
  }
  const card = state.hand[0];
  const { drawnCards, nextHand, nextDeck, nextDiscardPile } = discardAndDrawFromDeck(
    state.deck,
    state.hand,
    state.discardPile ?? [],
    [card.id],
    HAND_SIZE
  );
  const updated = {
    ...foundry.utils.deepClone(state),
    hand: nextHand,
    deck: nextDeck,
    discardPile: nextDiscardPile
  };
  await actor.setFlag(MODULE_ID, FLAG_KEY, updated);
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p>🛡️ <strong>Esquive du Joueur :</strong> ${actor.name} défausse définitivement <span class="croupier-chip ${card.color}">${card.label}${card.symbol}</span> (pile de défausse jusqu'au Repos long, ${drawnCards.length} piochée) et réduit les dégâts de <strong>moitié</strong> !</p>`
  });
  return updated;
}

/**
 * Réinitialise l'indicateur de défausse du tour au début du tour du Croupier.
 * @param {Actor} actor
 */
export async function handleCroupierTurnStart(actor) {
  if (!hasCroupierClass(actor)) return null;
  const existing = actor.getFlag(MODULE_ID, FLAG_KEY);
  if (!existing || !existing.discardedThisTurn) return existing;
  const next = foundry.utils.deepClone(existing);
  next.discardedThisTurn = false;
  await actor.setFlag(MODULE_ID, FLAG_KEY, next);
  return next;
}

/**
 * Gère les Repos courts et longs :
 * - Repos court : restaure les charges tactiques (Défausses + 1 Charge de Deck) sans réinitialiser le sabot.
 * - Repos long : restaure toutes les charges tactiques ET récupère/remélange les 52 cartes (5 en main, 47 en sabot).
 *
 * @param {Actor} actor
 * @param {boolean} isLongRest
 */
export async function handleCroupierRest(actor, isLongRest) {
  const existing = actor.getFlag(MODULE_ID, FLAG_KEY);
  if (!existing) return null;

  const state = foundry.utils.deepClone(existing);
  const prog = getProgressionForLevel(getActorCroupierLevel(actor));

  state.multCap = prog.multCap;
  state.jokerSlots = prog.jokerSlots;
  state.discardCharges.max = prog.discardMax;
  state.deckCharges.max = prog.deckChargesMax;

  if (isLongRest) {
    state.discardCharges.value = prog.discardMax;
    state.deckCharges.value = prog.deckChargesMax;
    state.equippedJokers = [];
    state.discardedThisTurn = false;
    const fresh = resetFullDeck(HAND_SIZE);
    state.deck = fresh.deck;
    state.hand = fresh.hand;
    state.discardPile = fresh.discardPile;
  } else {
    // Repos court : récupère la moitié (arrondi sup., min 2) des Défausses et +1 Charge de Deck
    const discardGain = Math.max(2, Math.ceil(prog.discardMax / 2));
    state.discardCharges.value = Math.min(prog.discardMax, state.discardCharges.value + discardGain);
    state.deckCharges.value = Math.min(prog.deckChargesMax, state.deckCharges.value + 1);
  }

  await actor.setFlag(MODULE_ID, FLAG_KEY, state);
  return state;
}
