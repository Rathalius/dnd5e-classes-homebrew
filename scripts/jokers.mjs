/**
 * Catalogue des 12 Jokers du Croupier et moteur d'évaluation gauche -> droite
 * avec garde anti-boucle infinie sur les Jokers de copie (Plan / Remue-méninges).
 */

export const JOKER_CATALOG = Object.freeze({
  "joker-classique": {
    id: "joker-classique",
    name: "Joker Classique",
    rarity: "Commun",
    description: "+2 au bonus final (jetons fixes).",
    apply(ctx) {
      ctx.flatBonus += 2;
      ctx.logs.push(`${this.name} (+2 plat)`);
    }
  },
  "joker-joyeux": {
    id: "joker-joyeux",
    name: "Joker Joyeux",
    rarity: "Commun",
    description: "+1 au multiplicateur si la main est au moins une Paire.",
    apply(ctx) {
      if (ctx.handEval.tier >= 2) {
        ctx.multBonus += 1;
        ctx.logs.push(`${this.name} (+1 mult)`);
      }
    }
  },
  "joker-ruse": {
    id: "joker-ruse",
    name: "Joker Rusé",
    rarity: "Commun",
    description: "+4 au bonus final si la main est au moins une Double Paire.",
    apply(ctx) {
      if (ctx.handEval.tier >= 3) {
        ctx.flatBonus += 4;
        ctx.logs.push(`${this.name} (+4 plat)`);
      }
    }
  },
  "joker-pique": {
    id: "joker-pique",
    name: "Joker de Pique",
    rarity: "Commun",
    description: "+2 au bonus final pour chaque carte ♠ Pique jouée.",
    apply(ctx) {
      const count = ctx.playedCards.filter(c => c.suit === "spades").length;
      if (count > 0) {
        const gain = count * 2;
        ctx.flatBonus += gain;
        ctx.logs.push(`${this.name} (+${gain} plat, ${count}×♠)`);
      }
    }
  },
  "joker-coeur": {
    id: "joker-coeur",
    name: "Joker de Cœur",
    rarity: "Commun",
    description: "+2 au bonus final par carte ♥ Cœur jouée (+3 si Deck Soins).",
    apply(ctx) {
      const count = ctx.playedCards.filter(c => c.suit === "hearts").length;
      if (count > 0) {
        const perCard = ctx.selectedDeck === "soins" ? 3 : 2;
        const gain = count * perCard;
        ctx.flatBonus += gain;
        ctx.logs.push(`${this.name} (+${gain} plat, ${count}×♥)`);
      }
    }
  },
  "joker-pair": {
    id: "joker-pair",
    name: "Joker Pair",
    rarity: "Peu commun",
    description: "+2 au bonus final pour chaque carte paire (2, 4, 6, 8, 10) jouée.",
    apply(ctx) {
      const count = ctx.playedCards.filter(c => c.rank <= 10 && c.rank % 2 === 0).length;
      if (count > 0) {
        const gain = count * 2;
        ctx.flatBonus += gain;
        ctx.logs.push(`${this.name} (+${gain} plat, ${count} paires)`);
      }
    }
  },
  "joker-impair": {
    id: "joker-impair",
    name: "Joker Impair",
    rarity: "Peu commun",
    description: "+2 au bonus final pour chaque carte impaire (3, 5, 7, 9, As) jouée.",
    apply(ctx) {
      const oddRanks = new Set([3, 5, 7, 9, 14]);
      const count = ctx.playedCards.filter(c => oddRanks.has(c.rank)).length;
      if (count > 0) {
        const gain = count * 2;
        ctx.flatBonus += gain;
        ctx.logs.push(`${this.name} (+${gain} plat, ${count} impaires)`);
      }
    }
  },
  "joker-visage": {
    id: "joker-visage",
    name: "Visage Effrayant",
    rarity: "Peu commun",
    description: "+3 au bonus final pour chaque Figure (V, D, R) jouée.",
    apply(ctx) {
      const count = ctx.playedCards.filter(c => c.rank >= 11 && c.rank <= 13).length;
      if (count > 0) {
        const gain = count * 3;
        ctx.flatBonus += gain;
        ctx.logs.push(`${this.name} (+${gain} plat, ${count} figures)`);
      }
    }
  },
  "joker-acrobate": {
    id: "joker-acrobate",
    name: "Joker Acrobate",
    rarity: "Peu commun",
    description: "+1 au multiplicateur si vous n'avez pas utilisé de Défausse durant ce tour.",
    apply(ctx) {
      if (!ctx.discardedThisTurn) {
        ctx.multBonus += 1;
        ctx.logs.push(`${this.name} (+1 mult, sans défausse ce tour)`);
      }
    }
  },
  "joker-demi-main": {
    id: "joker-demi-main",
    name: "Demi-Main",
    rarity: "Peu commun",
    description: "+1 au multiplicateur si vous jouez 3 cartes ou moins.",
    apply(ctx) {
      if (ctx.playedCards.length <= 3) {
        ctx.multBonus += 1;
        ctx.logs.push(`${this.name} (+1 mult, ≤3 cartes)`);
      }
    }
  },
  "joker-plan": {
    id: "joker-plan",
    name: "Plan (Blueprint)",
    rarity: "Rare",
    isCopy: true,
    description: "Copie l'effet du Joker immédiatement à sa droite (protégé contre les boucles).",
    getCopyTargetIndex(index, equippedIds) {
      return index + 1 < equippedIds.length ? index + 1 : -1;
    }
  },
  "joker-remue-meninges": {
    id: "joker-remue-meninges",
    name: "Remue-méninges (Brainstorm)",
    rarity: "Rare",
    isCopy: true,
    description: "Copie l'effet du Joker le plus à gauche (slot 1, protégé contre les boucles).",
    getCopyTargetIndex(_index, equippedIds) {
      return equippedIds.length > 0 ? 0 : -1;
    }
  }
});

/**
 * Évalue les Jokers équipés strictement de gauche à droite.
 * Sécurité anti-boucle infinie : suit `visitedIndices` pour chaque chaîne de copie.
 *
 * @param {string[]} equippedJokerIds
 * @param {object} baseContext
 * @returns {{ multBonus: number, flatBonus: number, logs: string[] }}
 */
export function evaluateJokers(equippedJokerIds, baseContext) {
  const ctx = {
    ...baseContext,
    multBonus: 0,
    flatBonus: 0,
    logs: []
  };

  if (!Array.isArray(equippedJokerIds) || equippedJokerIds.length === 0) {
    return { multBonus: 0, flatBonus: 0, logs: [] };
  }

  /**
   * Résout le Joker à `index` avec suivi anti-cycle.
   * @param {number} index
   * @param {Set<number>} visitedIndices
   * @param {string|null} copiedByLabel
   */
  const resolveAt = (index, visitedIndices, copiedByLabel = null) => {
    if (index < 0 || index >= equippedJokerIds.length) return;
    if (visitedIndices.has(index)) {
      ctx.logs.push(`Sécurité anti-boucle : copie ignorée au slot ${index + 1}`);
      return;
    }

    const joker = JOKER_CATALOG[equippedJokerIds[index]];
    if (!joker) return;

    visitedIndices.add(index);

    if (joker.isCopy && typeof joker.getCopyTargetIndex === "function") {
      const targetIdx = joker.getCopyTargetIndex(index, equippedJokerIds);
      if (targetIdx === -1 || targetIdx === index || visitedIndices.has(targetIdx)) {
        ctx.logs.push(`${joker.name} (aucune cible copiable / cycle évité)`);
        return;
      }
      const nextLabel = copiedByLabel ? `${copiedByLabel} → ${joker.name}` : joker.name;
      resolveAt(targetIdx, visitedIndices, nextLabel);
      return;
    }

    const prevLogLen = ctx.logs.length;
    joker.apply(ctx);
    if (copiedByLabel && ctx.logs.length > prevLogLen) {
      ctx.logs[ctx.logs.length - 1] = `${copiedByLabel} copie ${ctx.logs[ctx.logs.length - 1]}`;
    }
  };

  for (let i = 0; i < equippedJokerIds.length; i++) {
    resolveAt(i, new Set());
  }

  return {
    multBonus: ctx.multBonus,
    flatBonus: ctx.flatBonus,
    logs: ctx.logs
  };
}
