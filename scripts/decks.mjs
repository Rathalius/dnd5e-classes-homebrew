/**
 * Progression D&D 5.5 (niveaux 1 à 20) et définitions des 4 Decks (sous-classes).
 */

export const MAGIC_SUIT_DAMAGE = Object.freeze({
  spades: { type: "necrotic", label: "Nécrotique", rider: "La cible ne peut pas récupérer de PV jusqu'à votre prochain tour (1 Charge)." },
  hearts: { type: "fire", label: "Feu", rider: "Brûlure : subit +Mod. CHA dégâts de feu au début de son prochain tour (1 Charge)." },
  diamonds: { type: "lightning", label: "Foudre", rider: "Électrocutée : ne peut pas prendre de réaction jusqu'au début de son prochain tour (1 Charge)." },
  clubs: { type: "force", label: "Force", rider: "Onde de choc : repoussée de 10 ft en ligne droite (1 Charge)." }
});

export const DECKS = Object.freeze({
  none: {
    id: "none",
    name: "Sans Deck (Niv. 1–2)",
    shortName: "Base",
    role: "Dégâts bonus de Force ou d'arme",
    icon: "fa-cards"
  },
  melee: {
    id: "melee",
    name: "Deck Mêlée (Lames / Fer)",
    shortName: "Mêlée",
    role: "Frontline, dégâts physiques d'arme, contrôle rapproché / cleave",
    icon: "fa-swords"
  },
  magie: {
    id: "magie",
    name: "Deck Magie (Arcane / Chaos)",
    shortName: "Magie",
    role: "Burst élémentaire selon l'enseigne dominante (♠ Nécrotique, ♥ Feu, ♦ Foudre, ♣ Force)",
    icon: "fa-wand-magic-sparkles"
  },
  support: {
    id: "support",
    name: "Deck Support (Atouts / Contrôle)",
    shortName: "Support",
    role: "Buffs d'alliés (CA temporaire, Avantage), malus ennemis, repositionnement",
    icon: "fa-shield-halved"
  },
  soins: {
    id: "soins",
    name: "Deck Soins (Cœurs / Grâce)",
    shortName: "Soins",
    role: "Soins en PV / PV temporaires et retrait d'états sur grosses mains",
    icon: "fa-heart-pulse"
  }
});

/**
 * Calcule les paliers de progression D&D 5.5 pour un niveau de Croupier donné (1–20).
 * @param {number} level
 */
export function getProgressionForLevel(level) {
  const lvl = Math.max(1, Math.min(20, Number(level) || 1));

  let multCap = 2;
  if (lvl >= 17) multCap = 5;
  else if (lvl >= 11) multCap = 4;
  else if (lvl >= 5) multCap = 3;

  let discardMax = 2;
  if (lvl >= 17) discardMax = 6;
  else if (lvl >= 13) discardMax = 5;
  else if (lvl >= 9) discardMax = 4;
  else if (lvl >= 5) discardMax = 3;

  let jokerSlots = 0;
  if (lvl >= 18) jokerSlots = 5;
  else if (lvl >= 15) jokerSlots = 4;
  else if (lvl >= 11) jokerSlots = 3;
  else if (lvl >= 6) jokerSlots = 2;
  else if (lvl >= 2) jokerSlots = 1;

  let deckChargesMax = 0;
  if (lvl >= 18) deckChargesMax = 6;
  else if (lvl >= 14) deckChargesMax = 5;
  else if (lvl >= 10) deckChargesMax = 4;
  else if (lvl >= 6) deckChargesMax = 3;
  else if (lvl >= 3) deckChargesMax = 2;

  return {
    level: lvl,
    multCap,
    discardMax,
    jokerSlots,
    deckChargesMax
  };
}

/**
 * Résout la description mécanique et la catégorie d'effet selon le Deck actif.
 * @param {object} params
 * @param {string} params.selectedDeck
 * @param {object} params.handEval
 * @param {Array} params.playedCards
 * @param {number} params.effectiveMult
 * @param {number} params.totalBonus
 * @param {number} params.chaMod
 * @param {number} params.level
 */
export function resolveDeckEffect({
  selectedDeck,
  handEval,
  playedCards,
  effectiveMult,
  totalBonus,
  chaMod,
  level
}) {
  const deck = DECKS[selectedDeck] ?? DECKS.none;

  switch (deck.id) {
    case "melee": {
      const hasSpade = playedCards.some(c => c.suit === "spades");
      const hasFace = playedCards.some(c => c.rank >= 11);
      const notes = [`Ajoute **+${totalBonus}** dégâts physiques (type de l'arme) à votre attaque.`];
      if (handEval.tier >= 2) {
        notes.push(`*Enchaînement* : 1 Charge de Deck pour infliger **+${Math.floor(totalBonus / 2)}** à un 2e ennemi à 5 ft.`);
      }
      if (level >= 6 && hasSpade) {
        notes.push(`*Frappe d'Acier (♠)* : Vitesse cible -10 ft et Désavantage aux attaques contre vos alliés.`);
      }
      if (level >= 14 && hasFace && handEval.tier >= 3) {
        notes.push(`*Exécution Royale* : Ignore les résistances physiques ; JS FOR ou *À terre*.`);
      }
      return {
        mode: "damage",
        damageType: "weapon",
        amount: totalBonus,
        summary: `+${totalBonus} dégâts d'arme`,
        notes
      };
    }

    case "magie": {
      const suitInfo = MAGIC_SUIT_DAMAGE[handEval.dominantSuit] ?? MAGIC_SUIT_DAMAGE.clubs;
      const notes = [`Inflige **+${totalBonus}** dégâts de **${suitInfo.label}** (enseigne dominante).`];
      if (level >= 6) {
        notes.push(`*Surcharge (${suitInfo.label})* : ${suitInfo.rider}`);
      }
      if (level >= 10 && (handEval.id === "flush" || handEval.id === "straight" || handEval.tier >= 7)) {
        notes.push(`*Cascade Arcanique* : Étendez les dégâts à 2 autres cibles à 20 ft (JS DEX pour moitié).`);
      }
      return {
        mode: "damage",
        damageType: suitInfo.type,
        amount: totalBonus,
        summary: `+${totalBonus} dégâts (${suitInfo.label})`,
        notes
      };
    }

    case "support": {
      const acBonus = Math.min(effectiveMult, 4);
      const malusDie = effectiveMult >= 4 ? "1d8" : effectiveMult >= 3 ? "1d6" : "1d4";
      const notes = [
        `Allié (60 ft) : **+${acBonus} CA** jusqu'au début de votre prochain tour + **Avantage** au prochain jet d'attaque/sauvegarde (valeur d'atout : ${totalBonus}).`,
        `OU Ennemi (60 ft) : **-${malusDie}** au prochain jet d'attaque ou sauvegarde.`
      ];
      if (level >= 6) {
        notes.push(`*Redistribution* : 1 Charge de Deck pour déplacer jusqu'à ${effectiveMult} allié(s) de moitié vitesse sans attaque d'opportunité.`);
      }
      if (level >= 10 && handEval.tier >= 3) {
        notes.push(`*Coup de Bluff* : Appliquez simultanément le buff allié ET le malus ennemi.`);
      }
      return {
        mode: "support",
        acBonus,
        malusDie,
        amount: totalBonus,
        summary: `+${acBonus} CA & Avantage / -${malusDie} ennemi`,
        notes
      };
    }

    case "soins": {
      const heartsCount = playedCards.filter(c => c.suit === "hearts").length;
      const notes = [`Soigne une cible alliée à 60 ft de **+${totalBonus} PV** (excédent ou cible pleine : PV temporaires).`];
      if (level >= 6 && handEval.tier >= 4) {
        notes.push(`*Purification Cardiaque* : Retire gratuitement 1 état (Aveuglé, Assourdi, Charmé, Effrayé, Empoisonné ou Paralysé).`);
      } else if (level >= 6 && handEval.tier >= 2) {
        notes.push(`*Purification Cardiaque* : 1 Charge de Deck pour retirer 1 état préjudiciable.`);
      }
      if (level >= 10 && heartsCount > 0) {
        notes.push(`*Battement Partagé (${heartsCount}×♥)* : +${heartsCount * Math.max(1, chaMod)} PV temporaires à un 2e allié à 30 ft.`);
      }
      return {
        mode: "heal",
        amount: totalBonus,
        summary: `+${totalBonus} PV soignés`,
        notes
      };
    }

    default:
      return {
        mode: "damage",
        damageType: "force",
        amount: totalBonus,
        summary: `+${totalBonus} dégâts de Force`,
        notes: [`Ajoute **+${totalBonus}** dégâts de Force à votre attaque.`]
      };
  }
}
