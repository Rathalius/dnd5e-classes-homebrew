/**
 * Moteur logique pur de la classe Fiel-Lame (D&D 5.5 / inspirée de Devil May Cry).
 * Aucune dépendance Foundry requise — testable directement sous Node.js.
 */

export const STYLE_RANKS = Object.freeze([
  { index: 0, letter: "D", name: "Dismal", color: "#64748b", die: null, speedBonus: 0, critRange: 20, dtGain: 1 },
  { index: 1, letter: "C", name: "Crazy", color: "#3b82f6", die: "1d4", speedBonus: 0, critRange: 20, dtGain: 1 },
  { index: 2, letter: "B", name: "Badass", color: "#10b981", die: "1d6", speedBonus: 5, critRange: 20, dtGain: 1 },
  { index: 3, letter: "A", name: "Apocalyptic", color: "#eab308", die: "1d8", speedBonus: 10, critRange: 20, dtGain: 2 },
  { index: 4, letter: "S", name: "Savage", color: "#f97316", die: "1d10", speedBonus: 10, critRange: 19, dtGain: 2 },
  { index: 5, letter: "SS", name: "Sick Skills", color: "#ef4444", die: "1d12", speedBonus: 15, critRange: 19, dtGain: 3 },
  { index: 6, letter: "SSS", name: "Smokin' Sexy Style", color: "#a855f7", die: "2d6", speedBonus: 20, critRange: 19, dtGain: 3 }
]);

export const FIEL_LAME_PATHS = Object.freeze({
  none: { id: "none", name: "Aucune Voie (Niv. 1–2)", shortName: "Base" },
  virtuose: { id: "virtuose", name: "Voie du Virtuose (Dante)", shortName: "Virtuose" },
  neant: { id: "neant", name: "Voie du Néant (Vergil)", shortName: "Néant" },
  catalyseur: { id: "catalyseur", name: "Voie du Catalyseur (Nero)", shortName: "Catalyseur" },
  grimoire: { id: "grimoire", name: "Voie du Grimoire (V)", shortName: "Grimoire" }
});

export const VIRTUOSE_STANCES = Object.freeze({
  trickster: { id: "trickster", name: "Faucon (Mobilité / Téléportation)", desc: "Action Bonus : téléportation 15 ft ou Esquive partielle." },
  royalguard: { id: "royalguard", name: "Garde Royale (Parade / Stockage)", desc: "Réaction : réduit dégâts de 1d8 + Mod. CHA et stocke 1 charge (max 3)." },
  swordmaster: { id: "swordmaster", name: "Maître d'Armes (Enchaînement)", desc: "Ajoute une frappe d'arme supplémentaire à 1d6 ou étend la Botte d'arme." },
  gunslinger: { id: "gunslinger", name: "Flingueur (Pression à distance)", desc: "Ignore le rechargement/désavantage à 5 ft ; tir ricochet sur 2e cible." }
});

/**
 * Retourne les plafonds et ressources de progression D&D 5.5 pour un niveau de Fiel-Lame (1–20).
 * @param {number} level
 */
export function getFielLameProgression(level) {
  const lvl = Math.max(1, Math.min(20, Number(level) || 1));

  // Plafond de Style : B (2) niv 1-4, S (4) niv 5-10, SS (5) niv 11-16, SSS (6) niv 17-20
  let styleCap = 2;
  if (lvl >= 17) styleCap = 6;
  else if (lvl >= 11) styleCap = 5;
  else if (lvl >= 5) styleCap = 4;

  // Runes de DT max : 0 au niv 1, 4 niv 2-4, 6 niv 5-10, 8 niv 11-16, 10 niv 17-20
  let dtMax = 0;
  if (lvl >= 17) dtMax = 10;
  else if (lvl >= 11) dtMax = 8;
  else if (lvl >= 5) dtMax = 6;
  else if (lvl >= 2) dtMax = 4;

  // Changements d'arme gratuits / tour : 2 (niv 1-4), 3 (niv 5-10), Infinity (niv 11+)
  let freeSwaps = 2;
  if (lvl >= 11) freeSwaps = Infinity;
  else if (lvl >= 5) freeSwaps = 3;

  // Bottes d'arme (Weapon Masteries 5.5) : 3 (niv 1), 4 (niv 5), 5 (niv 11), 6 (niv 17)
  let weaponMasteries = 3;
  if (lvl >= 17) weaponMasteries = 6;
  else if (lvl >= 11) weaponMasteries = 5;
  else if (lvl >= 5) weaponMasteries = 4;

  return {
    level: lvl,
    styleCap,
    styleCapLetter: STYLE_RANKS[styleCap].letter,
    dtMax,
    freeSwaps,
    weaponMasteries,
    hasSdt: lvl >= 17
  };
}

/**
 * Calcule le résultat d'une attaque stylée (anti-spam + synergie critique + gain Style & DT).
 * Ne mute pas l'objet d'entrée.
 */
export function computeStyledAttack(state, { weaponId, weaponName = "", actionType = "weapon", isCrit = false }) {
  const next = { ...state };
  const weaponKey = String(weaponId || actionType || "unknown");
  const isStale = Boolean(next.lastWeaponId && next.lastWeaponId === weaponKey);

  // Vérifie si l'avantage post-critique est consommé (arme différente de la source)
  let consumedCritAdvantage = false;
  if (next.critAdvantageSourceWeaponId && next.critAdvantageSourceWeaponId !== weaponKey) {
    consumedCritAdvantage = true;
    next.critAdvantageSourceWeaponId = null;
    next.critAdvantageSourceWeaponName = null;
  }

  // Enregistre l'avantage post-critique si cette attaque est un coup critique
  let grantedCritAdvantage = false;
  if (isCrit) {
    next.critAdvantageSourceWeaponId = weaponKey;
    next.critAdvantageSourceWeaponName = weaponName || weaponKey;
    grantedCritAdvantage = true;
  }

  const prevRank = next.styleRank ?? 0;
  let styleDelta = 0;
  if (!isStale) {
    next.styleRank = Math.min(next.styleCap, prevRank + 1);
    styleDelta = next.styleRank - prevRank;
  }

  // Génération de DT (bloquée pendant le DT actif, le SDT actif ou le tour de contrecoup SDT)
  let dtGain = 0;
  if (!isStale && !next.dtActive && !next.sdtBacklash && (next.sdtTurnsRemaining ?? 0) === 0 && next.dtMax > 0) {
    const rankInfo = STYLE_RANKS[next.styleRank];
    const beforeDt = next.dtCurrent ?? 0;
    next.dtCurrent = Math.min(next.dtMax, beforeDt + rankInfo.dtGain);
    dtGain = next.dtCurrent - beforeDt;
  }

  next.lastWeaponId = weaponKey;
  next.lastWeaponName = weaponName || weaponKey;
  next.lastActionType = actionType;
  next.lastAttackWasCrit = Boolean(isCrit);
  next.actedThisTurn = true;

  // Voie du Néant : +1 Concentration sur touche réussie (max 3)
  if (next.selectedPath === "neant") {
    next.concentration = Math.min(3, (next.concentration ?? 0) + 1);
  }

  return {
    nextState: next,
    isStale,
    styleDelta,
    dtGain,
    consumedCritAdvantage,
    grantedCritAdvantage,
    rankInfo: STYLE_RANKS[next.styleRank]
  };
}

/**
 * Calcule une Provocation (Taunt) : +1 rang de Style (+2 si >= 2 ennemis en mêlée).
 */
export function computeTaunt(state, enemyCount = 1) {
  const next = { ...state };
  const gain = Number(enemyCount) >= 2 ? 2 : 1;
  const prevRank = next.styleRank ?? 0;
  next.styleRank = Math.min(next.styleCap, prevRank + gain);
  next.actedThisTurn = true;

  let dtGain = 0;
  if (!next.dtActive && !next.sdtBacklash && (next.sdtTurnsRemaining ?? 0) === 0 && next.dtMax > 0) {
    const beforeDt = next.dtCurrent ?? 0;
    next.dtCurrent = Math.min(next.dtMax, beforeDt + 1);
    dtGain = next.dtCurrent - beforeDt;
  }

  return {
    nextState: next,
    styleGain: next.styleRank - prevRank,
    dtGain,
    rankInfo: STYLE_RANKS[next.styleRank]
  };
}

/**
 * Calcule la perte de Style et le gain de DT lorsque le Fiel-Lame subit des dégâts.
 */
export function computeDamageTaken(state, damageAmount, conSaveSucceeded = false) {
  const next = { ...state };
  const dmg = Math.max(0, Number(damageAmount) || 0);
  const dc = Math.max(10, Math.floor(dmg / 2));

  const drop = conSaveSucceeded ? 1 : 2;
  const prevRank = next.styleRank ?? 0;
  next.styleRank = Math.max(0, prevRank - drop);

  let dtGain = 0;
  if (!next.dtActive && !next.sdtBacklash && (next.sdtTurnsRemaining ?? 0) === 0 && next.dtMax > 0) {
    const before = next.dtCurrent ?? 0;
    next.dtCurrent = Math.min(next.dtMax, before + 1);
    dtGain = next.dtCurrent - before;
  }

  // Voie du Néant : subir des dégâts réduit la Concentration de 1
  if (next.selectedPath === "neant") {
    next.concentration = Math.max(0, (next.concentration ?? 0) - 1);
  }

  return {
    nextState: next,
    dc,
    styleDrop: prevRank - next.styleRank,
    dtGain,
    rankInfo: STYLE_RANKS[next.styleRank]
  };
}

/**
 * Traitement de début de tour (drain DT de 2 runes / régénération / décompte SDT & contrecoup).
 */
export function computeTurnStart(state, regenAmount = 0) {
  const next = { ...state };
  next.styleDieUsedThisTurn = false;
  next.lastAttackWasCrit = false;
  let healed = 0;
  let dtEnded = false;
  let sdtEndedWithBacklash = false;

  // Fin du contrecoup SDT d'un tour
  if (next.sdtBacklash) {
    next.sdtBacklash = false;
  }

  // SDT actif (2 tours)
  if ((next.sdtTurnsRemaining ?? 0) > 0) {
    next.sdtTurnsRemaining -= 1;
    healed = Math.max(0, regenAmount);
    if (next.sdtTurnsRemaining === 0) {
      sdtEndedWithBacklash = true;
      next.dtCurrent = 0;
      next.styleRank = 0;
      next.sdtBacklash = true;
    }
    return { nextState: next, healed, dtEnded, sdtEndedWithBacklash };
  }

  // DT normal actif : consomme 2 runes en début de tour
  if (next.dtActive) {
    if ((next.dtCurrent ?? 0) >= 2) {
      next.dtCurrent -= 2;
      healed = Math.max(0, regenAmount);
    } else {
      next.dtActive = false;
      dtEnded = true;
    }
  }

  return { nextState: next, healed, dtEnded, sdtEndedWithBacklash };
}

/**
 * Traitement de fin de tour : -1 rang de Style si aucune attaque/provocation effectuée.
 */
export function computeTurnEnd(state) {
  const next = { ...state };
  let decayed = false;

  if (!next.actedThisTurn && (next.styleRank ?? 0) > 0) {
    next.styleRank = Math.max(0, next.styleRank - 1);
    decayed = true;
  }
  next.actedThisTurn = false;

  return {
    nextState: next,
    decayed,
    rankInfo: STYLE_RANKS[next.styleRank]
  };
}
