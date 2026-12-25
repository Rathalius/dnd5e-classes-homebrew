/**
 * Moteur de cartes et d'évaluation de mains de poker pour la classe Croupier (D&D 5.5).
 * Module ES pur (aucune dépendance Foundry requise) — testable directement sous Node.js.
 */

export const SUITS = Object.freeze([
  { id: "spades", symbol: "♠", label: "Pique", color: "black" },
  { id: "hearts", symbol: "♥", label: "Cœur", color: "red" },
  { id: "diamonds", symbol: "♦", label: "Carreau", color: "red" },
  { id: "clubs", symbol: "♣", label: "Trèfle", color: "black" }
]);

export const RANKS = Object.freeze([
  { value: 2, label: "2" },
  { value: 3, label: "3" },
  { value: 4, label: "4" },
  { value: 5, label: "5" },
  { value: 6, label: "6" },
  { value: 7, label: "7" },
  { value: 8, label: "8" },
  { value: 9, label: "9" },
  { value: 10, label: "10" },
  { value: 11, label: "V" },
  { value: 12, label: "D" },
  { value: 13, label: "R" },
  { value: 14, label: "A" }
]);

export const HAND_RANKS = Object.freeze({
  HIGH_CARD: { id: "high_card", name: "Carte haute", baseMult: 1, tier: 1 },
  ONE_PAIR: { id: "one_pair", name: "Paire", baseMult: 2, tier: 2 },
  TWO_PAIR: { id: "two_pair", name: "Double Paire", baseMult: 3, tier: 3 },
  THREE_OF_A_KIND: { id: "three_of_a_kind", name: "Brelan", baseMult: 3, tier: 4 },
  STRAIGHT: { id: "straight", name: "Suite", baseMult: 4, tier: 5 },
  FLUSH: { id: "flush", name: "Couleur", baseMult: 4, tier: 6 },
  FULL_HOUSE: { id: "full_house", name: "Full", baseMult: 4, tier: 7 },
  FOUR_OF_A_KIND: { id: "four_of_a_kind", name: "Carré", baseMult: 5, tier: 8 },
  STRAIGHT_FLUSH: { id: "straight_flush", name: "Quinte Flush", baseMult: 5, tier: 9 }
});

/**
 * Crée un sabot neuf standard de 52 cartes (sans doublons).
 * @returns {Array<{id: string, suit: string, symbol: string, color: string, rank: number, label: string}>}
 */
export function createStandardDeck() {
  const deck = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({
        id: `${rank.label}${suit.symbol}`,
        suit: suit.id,
        symbol: suit.symbol,
        color: suit.color,
        rank: rank.value,
        label: rank.label
      });
    }
  }
  return deck;
}

/**
 * Mélange un tableau en place ou en copie via l'algorithme Fisher-Yates uniforme.
 * @template T
 * @param {T[]} cards
 * @param {() => number} [rng=Math.random]
 * @returns {T[]} Nouvelle copie mélangée
 */
export function fisherYatesShuffle(cards, rng = Math.random) {
  const copy = cards.map(c => ({ ...c }));
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Détermine l'enseigne dominante parmi les cartes jouées.
 * En cas d'égalité, l'enseigne de la carte de plus haute valeur l'emporte.
 * @param {Array<{suit: string, rank: number}>} cards
 * @returns {string} "spades" | "hearts" | "diamonds" | "clubs"
 */
export function getDominantSuit(cards) {
  if (!cards?.length) return "clubs";
  const counts = { spades: 0, hearts: 0, diamonds: 0, clubs: 0 };
  const highestRank = { spades: 0, hearts: 0, diamonds: 0, clubs: 0 };

  for (const card of cards) {
    counts[card.suit] = (counts[card.suit] ?? 0) + 1;
    if (card.rank > (highestRank[card.suit] ?? 0)) {
      highestRank[card.suit] = card.rank;
    }
  }

  return Object.keys(counts).sort((a, b) => {
    if (counts[b] !== counts[a]) return counts[b] - counts[a];
    return highestRank[b] - highestRank[a];
  })[0];
}

/**
 * Évalue une main de poker composée de 1 à 5 cartes.
 * @param {Array<{id: string, suit: string, rank: number, label: string, symbol: string}>} cards
 * @returns {{
 *   id: string,
 *   name: string,
 *   baseMult: number,
 *   tier: number,
 *   dominantSuit: string,
 *   highCard: number,
 *   cardCount: number,
 *   isStraight: boolean,
 *   isFlush: boolean
 * }}
 */
export function evaluatePokerHand(cards) {
  if (!Array.isArray(cards) || cards.length === 0 || cards.length > 5) {
    throw new Error("Une main de poker doit contenir entre 1 et 5 cartes.");
  }

  const ranks = cards.map(c => c.rank).sort((a, b) => a - b);
  const rankCounts = new Map();
  const suitCounts = new Map();

  for (const c of cards) {
    rankCounts.set(c.rank, (rankCounts.get(c.rank) ?? 0) + 1);
    suitCounts.set(c.suit, (suitCounts.get(c.suit) ?? 0) + 1);
  }

  const counts = Array.from(rankCounts.values()).sort((a, b) => b - a);
  const isFlush = cards.length === 5 && suitCounts.size === 1;

  let isStraight = false;
  if (cards.length === 5 && rankCounts.size === 5) {
    const standardStraight = ranks[4] - ranks[0] === 4;
    const wheelStraight =
      ranks[0] === 2 && ranks[1] === 3 && ranks[2] === 4 && ranks[3] === 5 && ranks[4] === 14;
    isStraight = standardStraight || wheelStraight;
  }

  let handRank = HAND_RANKS.HIGH_CARD;
  if (isStraight && isFlush) {
    handRank = HAND_RANKS.STRAIGHT_FLUSH;
  } else if (counts[0] === 4) {
    handRank = HAND_RANKS.FOUR_OF_A_KIND;
  } else if (counts[0] === 3 && counts[1] === 2) {
    handRank = HAND_RANKS.FULL_HOUSE;
  } else if (isFlush) {
    handRank = HAND_RANKS.FLUSH;
  } else if (isStraight) {
    handRank = HAND_RANKS.STRAIGHT;
  } else if (counts[0] === 3) {
    handRank = HAND_RANKS.THREE_OF_A_KIND;
  } else if (counts[0] === 2 && counts[1] === 2) {
    handRank = HAND_RANKS.TWO_PAIR;
  } else if (counts[0] === 2) {
    handRank = HAND_RANKS.ONE_PAIR;
  }

  return {
    ...handRank,
    dominantSuit: getDominantSuit(cards),
    highCard: ranks[ranks.length - 1],
    cardCount: cards.length,
    isStraight,
    isFlush
  };
}

/**
 * Retire les cartes jouées/défaussées de la main vers `discardPile` (hors sabot jusqu'au Repos long)
 * et pioche depuis le sabot restant pour compléter la main jusqu'à `handSize` (5 max).
 * Garantit l'invariant : nextDeck.length + nextHand.length + nextDiscardPile.length === 52.
 *
 * @param {Array} deck
 * @param {Array} hand
 * @param {Array} discardPile
 * @param {string[]} selectedCardIds
 * @param {number} [handSize=5]
 */
export function discardAndDrawFromDeck(deck, hand, discardPile, selectedCardIds, handSize = 5) {
  const idSet = new Set(selectedCardIds);
  const removedCards = [];
  const remainingHand = [];

  for (const card of hand) {
    if (idSet.has(card.id)) {
      removedCards.push(card);
    } else {
      remainingHand.push(card);
    }
  }

  const nextDeck = deck.map(c => ({ ...c }));
  const nextDiscardPile = [...(discardPile ?? []), ...removedCards];

  const needed = Math.max(0, handSize - remainingHand.length);
  const drawnCards = nextDeck.splice(0, Math.min(needed, nextDeck.length));
  const nextHand = [...remainingHand, ...drawnCards];

  return {
    removedCards,
    drawnCards,
    nextHand,
    nextDeck,
    nextDiscardPile
  };
}

/**
 * Réinitialise et remélange l'intégralité du sabot de 52 cartes (utilisé au Repos long).
 * @param {number} [handSize=5]
 * @param {() => number} [rng=Math.random]
 */
export function resetFullDeck(handSize = 5, rng = Math.random) {
  const shuffled = fisherYatesShuffle(createStandardDeck(), rng);
  const hand = shuffled.splice(0, handSize);
  return {
    deck: shuffled,
    hand,
    discardPile: []
  };
}

/**
 * Remet les cartes utilisées dans le sabot, exécute un Fisher-Yates shuffle,
 * puis repioche pour compléter la main jusqu'à `handSize` (5 par défaut).
 * (Conservé pour compatibilité API.)
 */
export function returnShuffleAndRedraw(deck, hand, selectedCardIds, handSize = 5, rng = Math.random) {
  const idSet = new Set(selectedCardIds);
  const removedCards = [];
  const remainingHand = [];

  for (const card of hand) {
    if (idSet.has(card.id)) {
      removedCards.push(card);
    } else {
      remainingHand.push(card);
    }
  }

  // Retour immédiat au sabot + mélange Fisher-Yates
  const combinedDeck = [...deck, ...removedCards];
  const shuffledDeck = fisherYatesShuffle(combinedDeck, rng);

  // Repioche jusqu'à handSize
  const needed = Math.max(0, handSize - remainingHand.length);
  const drawnCards = shuffledDeck.splice(0, needed);
  const nextHand = [...remainingHand, ...drawnCards];

  return {
    removedCards,
    drawnCards,
    nextHand,
    nextDeck: shuffledDeck
  };
}
