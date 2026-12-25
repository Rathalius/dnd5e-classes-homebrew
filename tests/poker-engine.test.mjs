import assert from "node:assert/strict";
import {
  createStandardDeck,
  fisherYatesShuffle,
  evaluatePokerHand,
  discardAndDrawFromDeck,
  returnShuffleAndRedraw,
  resetFullDeck
} from "../scripts/poker-engine.mjs";
import { evaluateJokers } from "../scripts/jokers.mjs";
import { getProgressionForLevel, resolveDeckEffect } from "../scripts/decks.mjs";

const card = (rank, suit, label = String(rank)) => ({
  id: `${label}-${suit}`,
  rank,
  suit,
  label,
  symbol: { spades: "♠", hearts: "♥", diamonds: "♦", clubs: "♣" }[suit],
  color: suit === "hearts" || suit === "diamonds" ? "red" : "black"
});

// 1. Test des 9 catégories de mains de poker
assert.equal(evaluatePokerHand([card(2, "spades"), card(7, "hearts"), card(10, "clubs")]).id, "high_card");
assert.equal(evaluatePokerHand([card(8, "spades"), card(8, "hearts"), card(3, "clubs")]).id, "one_pair");
assert.equal(evaluatePokerHand([card(8, "spades"), card(8, "hearts"), card(11, "clubs"), card(11, "diamonds")]).id, "two_pair");
assert.equal(evaluatePokerHand([card(5, "spades"), card(5, "hearts"), card(5, "clubs")]).id, "three_of_a_kind");
assert.equal(evaluatePokerHand([
  card(14, "spades", "A"), card(2, "hearts"), card(3, "clubs"), card(4, "diamonds"), card(5, "spades")
]).id, "straight", "La suite basse A-2-3-4-5 doit être reconnue");
assert.equal(evaluatePokerHand([
  card(2, "hearts"), card(6, "hearts"), card(9, "hearts"), card(11, "hearts"), card(14, "hearts")
]).id, "flush");
assert.equal(evaluatePokerHand([
  card(12, "spades"), card(12, "hearts"), card(12, "clubs"), card(4, "diamonds"), card(4, "spades")
]).id, "full_house");
assert.equal(evaluatePokerHand([
  card(13, "spades"), card(13, "hearts"), card(13, "clubs"), card(13, "diamonds"), card(2, "spades")
]).id, "four_of_a_kind");
assert.equal(evaluatePokerHand([
  card(10, "spades"), card(11, "spades"), card(12, "spades"), card(13, "spades"), card(14, "spades")
]).id, "straight_flush");

// 2. Test Défausse tactique (retour sabot + shuffle) vs Main jouée (retirée en défausse jusqu'au Repos long)
let { deck, hand, discardPile } = resetFullDeck(5);
assert.equal(hand.length, 5);
assert.equal(deck.length, 47);
assert.equal(discardPile.length, 0);

// Défausse tactique : les cartes défaussées retournent dans le sabot + shuffle, discardPile reste à 0
const discRes = returnShuffleAndRedraw(deck, hand, [hand[0].id, hand[1].id], 5);
deck = discRes.nextDeck;
hand = discRes.nextHand;
assert.equal(hand.length, 5, "Main complétée à 5 après défausse");
assert.equal(deck.length, 47, "Sabot conserve ses 47 cartes après défausse + shuffle");
assert.equal(discardPile.length, 0, "La défausse tactique ne retire pas de cartes en discardPile");

// Mains jouées : les cartes jouées partent en discardPile jusqu'au Repos long
while (hand.length > 0) {
  const toPlay = hand.slice(0, Math.min(3, hand.length)).map(c => c.id);
  const res = discardAndDrawFromDeck(deck, hand, discardPile, toPlay, 5);
  deck = res.nextDeck;
  hand = res.nextHand;
  discardPile = res.nextDiscardPile;
  assert.equal(deck.length + hand.length + discardPile.length, 52, "Invariant 52 cartes respecté");
  const allIds = new Set([...hand, ...deck, ...discardPile].map(c => c.id));
  assert.equal(allIds.size, 52, "Les 52 cartes doivent rester uniques sans doublon");
}
assert.equal(discardPile.length, 52, "Toutes les 52 cartes jouées finissent en défausse avant le Repos long");

// Repos long : récupération complète des 52 cartes
const afterLongRest = resetFullDeck(5);
assert.equal(afterLongRest.hand.length, 5);
assert.equal(afterLongRest.deck.length, 47);
assert.equal(afterLongRest.discardPile.length, 0);

// 3. Test des Jokers (gauche -> droite) et sécurité anti-boucle infinie
const pairHand = [card(12, "hearts", "D"), card(12, "spades", "D"), card(6, "hearts", "6")];
const handEval = evaluatePokerHand(pairHand);

// Plan (slot 0) copie Joker Joyeux (slot 1) ; Remue-méninges (slot 2) copie slot 0 -> slot 1
const jRes = evaluateJokers(["joker-plan", "joker-joyeux", "joker-remue-meninges"], {
  handEval,
  playedCards: pairHand,
  selectedDeck: "soins",
  discardChargesRemaining: 1
});
assert.equal(jRes.multBonus, 3, "Plan copie Joyeux (+1), Joyeux (+1), Remue-méninges copie Plan->Joyeux (+1)");

// Boucle directe : Plan (0) -> Remue-méninges (1) -> Plan (0) ne doit PAS boucler à l'infini
const loopRes = evaluateJokers(["joker-plan", "joker-remue-meninges"], {
  handEval,
  playedCards: pairHand,
  selectedDeck: "melee",
  discardChargesRemaining: 0
});
assert.equal(loopRes.multBonus, 0, "Une boucle Plan <-> Remue-méninges doit être neutralisée sans crash");
assert.equal(loopRes.flatBonus, 0);

// 4. Test des plafonds de progression (niveaux 1, 5, 11, 17, 20) et effets des 4 Decks
assert.equal(getProgressionForLevel(1).multCap, 2);
assert.equal(getProgressionForLevel(5).multCap, 3);
assert.equal(getProgressionForLevel(11).multCap, 4);
assert.equal(getProgressionForLevel(17).multCap, 5);
assert.equal(getProgressionForLevel(18).jokerSlots, 5);

for (const deckId of ["melee", "magie", "support", "soins"]) {
  const eff = resolveDeckEffect({
    selectedDeck: deckId,
    handEval,
    playedCards: pairHand,
    effectiveMult: 3,
    totalBonus: 12,
    chaMod: 4,
    level: 10
  });
  assert.ok(eff.summary.length > 0, `Le Deck ${deckId} doit produire un résumé d'effet`);
}

console.log("✅ Tous les tests du moteur Croupier (Poker, Sabot 52 anti-triche, Jokers anti-boucle, 4 Decks) ont réussi !");
