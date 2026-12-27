/**
 * Moteur logique pur de la classe Archer Magique (Magick Archer — Dragon's Dogma 1/2/DDON / D&D 5.5).
 * Aucune dépendance Foundry requise — testable directement sous Node.js.
 */

export const MAGICK_ARCHER_PATHS = Object.freeze({
  none: { id: "none", name: "Aucune Voie (Niv. 1–2)", shortName: "Base" },
  ricochet: { id: "ricochet", name: "Voie du Ricochet", shortName: "Ricochet" },
  rivet: { id: "rivet", name: "Voie du Rivet Ardent", shortName: "Rivet Ardent" },
  elementaliste: { id: "elementaliste", name: "Voie de l'Élémentaliste", shortName: "Élémentaliste" },
  martyr: { id: "martyr", name: "Voie du Martyr", shortName: "Martyr" }
});

export const MA_ELEMENTS = Object.freeze({
  cold: { id: "cold", label: "Froid", icon: "❄️", color: "#38bdf8" },
  fire: { id: "fire", label: "Feu", icon: "🔥", color: "#ef4444" },
  lightning: { id: "lightning", label: "Foudre", icon: "⚡", color: "#eab308" },
  radiant: { id: "radiant", label: "Radiant", icon: "☀️", color: "#fbbf24" }
});

/**
 * Retourne la progression D&D 5.5 (niveaux 1 à 20) de l'Archer Magique.
 * @param {number} level
 */
export function getMagickArcherProgression(level) {
  const lvl = Math.max(1, Math.min(20, Number(level) || 1));

  // Verrous max par salve : 2 (niv 1-4), 3 (niv 5-10), 4 (niv 11-16), 5 (niv 17-20)
  let maxLocks = 2;
  if (lvl >= 17) maxLocks = 5;
  else if (lvl >= 11) maxLocks = 4;
  else if (lvl >= 5) maxLocks = 3;

  // Dé de Trait Magique par verrou : 1d6 (niv 1-4), 1d8 (niv 5-10), 1d10 (niv 11-20)
  let boltDie = "1d6";
  if (lvl >= 11) boltDie = "1d10";
  else if (lvl >= 5) boltDie = "1d8";

  // Charges d'Éther Max (rechargées au Repos court)
  let etherMax = 4;
  if (lvl >= 17) etherMax = 10;
  else if (lvl >= 11) etherMax = 8;
  else if (lvl >= 5) etherMax = 6;

  // Bottes d'arme (Weapon Masteries 5.5)
  let weaponMasteries = 2;
  if (lvl >= 17) weaponMasteries = 4;
  else if (lvl >= 5) weaponMasteries = 3;

  return {
    level: lvl,
    maxLocks,
    boltDie,
    etherMax,
    weaponMasteries,
    hasMartyrBolt: lvl >= 11
  };
}

/**
 * Construit l'état initial de l'Archer Magique.
 */
export function buildInitialMagickArcherState(level = 1, selectedPath = "none") {
  const prog = getMagickArcherProgression(level);
  return {
    etherCurrent: prog.etherMax,
    etherMax: prog.etherMax,
    perfectSalvoRegenUsedThisTurn: false,
    selectedElement: "cold",
    maxLocks: prog.maxLocks,
    currentLocks: {}, // { [targetTokenUuid]: { name, locks } }
    explosiveRivets: {}, // { [targetTokenUuid]: { name, stacks } }
    martyrMaxHpPenalty: 0, // entier négatif (ex: -16) jusqu'au Repos long
    selectedPath
  };
}

export function getTotalLocksCount(state) {
  return Object.values(state?.currentLocks ?? {}).reduce((sum, entry) => sum + (entry.locks ?? 0), 0);
}

/**
 * Ajoute 1 Verrou sur une cible (plafonné au total `maxLocks`).
 */
export function computeAddLock(state, targetUuid, targetName) {
  const total = getTotalLocksCount(state);
  const maxLocks = state.maxLocks ?? 2;
  if (total >= maxLocks) {
    return { ok: false, reason: `Tous vos Verrous sont placés (${total}/${maxLocks}).`, nextState: state };
  }
  const locks = { ...(state.currentLocks ?? {}) };
  const prev = locks[targetUuid]?.locks ?? 0;
  locks[targetUuid] = { name: targetName || "Cible", locks: prev + 1 };
  return {
    ok: true,
    nextState: { ...state, currentLocks: locks },
    totalLocks: total + 1,
    maxLocks
  };
}

/**
 * Retire 1 Verrou d'une cible.
 */
export function computeRemoveLock(state, targetUuid) {
  const locks = { ...(state.currentLocks ?? {}) };
  const entry = locks[targetUuid];
  if (!entry || entry.locks <= 0) return { ok: false, nextState: state };
  if (entry.locks === 1) delete locks[targetUuid];
  else locks[targetUuid] = { ...entry, locks: entry.locks - 1 };
  return { ok: true, nextState: { ...state, currentLocks: locks } };
}

/**
 * Dépense des Charges d'Éther.
 */
export function computeSpendEther(state, cost) {
  const current = state.etherCurrent ?? 0;
  if (current < cost) {
    return { ok: false, reason: `Charges d'Éther insuffisantes (${current}/${cost}).`, nextState: state };
  }
  return { ok: true, nextState: { ...state, etherCurrent: current - cost }, spent: cost };
}

/**
 * Plante un Rivet Explosif sur une cible (max 3 stacks, ou 5 sur Voie du Rivet Ardent).
 */
export function computePlantRivet(state, targetUuid, targetName, stacksToAdd = 1) {
  const rivets = { ...(state.explosiveRivets ?? {}) };
  const maxRivets = state.selectedPath === "rivet" ? 5 : 3;
  const prev = rivets[targetUuid]?.stacks ?? 0;
  const nextStacks = Math.min(maxRivets, prev + Math.max(1, Number(stacksToAdd) || 1));
  rivets[targetUuid] = { name: targetName || "Cible", stacks: nextStacks };
  return {
    nextState: { ...state, explosiveRivets: rivets },
    stacks: nextStacks,
    maxRivets
  };
}

/**
 * Détonne les Rivets Explosifs sur une cible (`stacks * 2d6` Feu).
 */
export function computeDetonateRivets(state, targetUuid) {
  const rivets = { ...(state.explosiveRivets ?? {}) };
  const entry = rivets[targetUuid];
  if (!entry || entry.stacks <= 0) {
    return { ok: false, reason: "Aucun Rivet Explosif sur cette cible.", nextState: state };
  }
  delete rivets[targetUuid];
  const dicePerRivet = state.selectedPath === "rivet" ? 2 : 1;
  const formula = `${entry.stacks * dicePerRivet}d8`;
  return {
    ok: true,
    nextState: { ...state, explosiveRivets: rivets },
    targetName: entry.name,
    stacks: entry.stacks,
    formula
  };
}

/**
 * Calcule le sacrifice de PV max pour Trait du Martyr (niv. 11+) :
 * Chaque tranche de 8 PV sacrifiés (1 Dé de vie d8) ajoute `2d10` dégâts Radiants/Force (3d10 Voie du Martyr).
 */
export function computeMartyrBolt(state, level, hpSacrificed) {
  if (level < 11) {
    return { ok: false, reason: "Trait du Martyr se débloque au niveau 11.", nextState: state };
  }
  const sac = Math.max(0, Math.floor(Number(hpSacrificed) || 0));
  if (sac < 5) {
    return { ok: false, reason: "Vous devez sacrifier au moins 5 PV max pour armer Trait du Martyr.", nextState: state };
  }
  const tiers = Math.max(1, Math.min(6, Math.floor(sac / 8) || 1));
  const dicePerTier = state.selectedPath === "martyr" ? 3 : 2;
  const formula = `${tiers * dicePerTier}d10`;

  const next = {
    ...state,
    martyrMaxHpPenalty: (state.martyrMaxHpPenalty ?? 0) - sac
  };
  return {
    ok: true,
    nextState: next,
    sacrificed: sac,
    totalPenalty: next.martyrMaxHpPenalty,
    formula
  };
}
