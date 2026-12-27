/**
 * Moteur logique pur de la classe Haut Sceptre (High Scepter — Dragon's Dogma Online / D&D 5.5).
 * Aucune dépendance Foundry requise — testable directement sous Node.js.
 */

export const HIGH_SCEPTER_PATHS = Object.freeze({
  none: { id: "none", name: "Aucune Voie (Niv. 1–2)", shortName: "Base" },
  ruine: { id: "ruine", name: "Voie de la Ruine", shortName: "Ruine" },
  eclipse: { id: "eclipse", name: "Voie de l'Éclipse", shortName: "Éclipse" },
  mirage: { id: "mirage", name: "Voie du Mirage", shortName: "Mirage" },
  siphon: { id: "siphon", name: "Voie du Siphon", shortName: "Siphon" }
});

export const ECLIPSE_COST = 8;

/**
 * Retourne la progression D&D 5.5 (niveaux 1 à 20) du Haut Sceptre.
 * @param {number} level
 */
export function getHighScepterProgression(level) {
  const lvl = Math.max(1, Math.min(20, Number(level) || 1));

  // Jauge Magique max : 6 (niv 1-4), 8 (niv 5-10), 10 (niv 11-20)
  let magickMax = 6;
  if (lvl >= 11) magickMax = 10;
  else if (lvl >= 5) magickMax = 8;

  // Dé de Ruine : 1d6 (niv 1-4), 1d8 (niv 5-10), 1d10 (niv 11-16), 1d12 (niv 17-20)
  let ruinDie = "1d6";
  if (lvl >= 17) ruinDie = "1d12";
  else if (lvl >= 11) ruinDie = "1d10";
  else if (lvl >= 5) ruinDie = "1d8";

  // Stacks max de Ruin Blade : 2 (niv 1-4), 3 (niv 5-10), 4 (niv 11-16), 5 (niv 17-20)
  let maxRuinStacks = 2;
  if (lvl >= 17) maxRuinStacks = 5;
  else if (lvl >= 11) maxRuinStacks = 4;
  else if (lvl >= 5) maxRuinStacks = 3;

  // Portée de Mirage Shift (en ft) : 10 ft (niv 1-10), 15 ft (niv 11-20)
  const mirageRangeFt = lvl >= 11 ? 15 : 10;

  // Plancher Magique après Repos court : 0 (niv 1-4), 2 (niv 5-10), 3 (niv 11-16), 4 (niv 17-20)
  let shortRestFloor = 0;
  if (lvl >= 17) shortRestFloor = 4;
  else if (lvl >= 11) shortRestFloor = 3;
  else if (lvl >= 5) shortRestFloor = 2;

  // Bottes d'arme (Weapon Masteries 5.5)
  let weaponMasteries = 2;
  if (lvl >= 17) weaponMasteries = 4;
  else if (lvl >= 5) weaponMasteries = 3;

  return {
    level: lvl,
    magickMax,
    ruinDie,
    maxRuinStacks,
    mirageRangeFt,
    shortRestFloor,
    weaponMasteries,
    hasEclipse: lvl >= 11
  };
}

/**
 * Construit l'état initial du Haut Sceptre.
 */
export function buildInitialHighScepterState(level = 1, selectedPath = "none") {
  const prog = getHighScepterProgression(level);
  return {
    magickCurrent: 0,
    magickMax: prog.magickMax,
    shortRestMagickReady: false,
    ruinMarks: {}, // { [targetTokenUuid]: { name, stacks } }
    maxRuinStacks: prog.maxRuinStacks,
    mirageUsedThisRound: false,
    eclipseState: {
      active: false,
      templateId: null,
      turnsLeft: 0,
      lockedGeneration: false
    },
    selectedPath
  };
}

/**
 * Ajoute des points de Jauge Magique (bloqué si le verrou post-Éclipse est actif).
 */
export function computeAddMagick(state, amount) {
  if (state.eclipseState?.lockedGeneration) {
    return { nextState: state, gained: 0, locked: true };
  }
  const next = { ...state };
  const add = Math.max(0, Number(amount) || 0);
  const before = next.magickCurrent ?? 0;
  next.magickCurrent = Math.min(next.magickMax, before + add);
  return {
    nextState: next,
    gained: next.magickCurrent - before,
    locked: false
  };
}

/**
 * Dépense des points de Jauge Magique.
 */
export function computeSpendMagick(state, cost) {
  const current = state.magickCurrent ?? 0;
  if (current < cost) {
    return {
      ok: false,
      reason: `Jauge Magique insuffisante (${current}/${cost} requis).`,
      nextState: state
    };
  }
  return {
    ok: true,
    nextState: { ...state, magickCurrent: current - cost },
    spent: cost
  };
}

/**
 * Ajoute `stacksToAdd` marque(s) de Ruin Blade sur une cible (plafonné à maxRuinStacks).
 */
export function computeApplyRuinStack(state, targetUuid, targetName, stacksToAdd = 1) {
  const marks = { ...(state.ruinMarks ?? {}) };
  const prev = marks[targetUuid]?.stacks ?? 0;
  const maxStacks = state.maxRuinStacks ?? 2;
  const nextStacks = Math.min(maxStacks, prev + Math.max(1, Number(stacksToAdd) || 1));

  marks[targetUuid] = { name: targetName || "Cible", stacks: nextStacks };
  return {
    nextState: { ...state, ruinMarks: marks },
    prevStacks: prev,
    stacks: nextStacks,
    added: nextStacks - prev,
    maxStacks
  };
}

/**
 * Détonne les marques de Ruin Blade sur une cible donnée et retourne la formule cumulée (`stacks * ruinDie`).
 */
export function computeDetonateRuin(state, targetUuid, ruinDie = "1d6") {
  const marks = { ...(state.ruinMarks ?? {}) };
  const entry = marks[targetUuid];
  if (!entry || entry.stacks <= 0) {
    return { ok: false, reason: "Aucune marque de Ruin Blade sur cette cible.", nextState: state };
  }

  delete marks[targetUuid];
  const match = String(ruinDie).match(/^(\d+)d(\d+)$/i);
  const diceCount = (match ? Number(match[1]) : 1) * entry.stacks;
  const diceFaces = match ? Number(match[2]) : 6;
  const formula = `${diceCount}d${diceFaces}`;

  return {
    ok: true,
    nextState: { ...state, ruinMarks: marks },
    targetName: entry.name,
    stacks: entry.stacks,
    formula
  };
}

/**
 * Arme l'Éclipse (niv. 11+, consomme 8 pts ou toute la jauge >= 8, arme compte à rebours 1 tour + verrou).
 */
export function computeCastEclipse(state, level = 11) {
  if (level < 11) {
    return { ok: false, reason: "Éclipse se débloque au niveau 11.", nextState: state };
  }
  const current = state.magickCurrent ?? 0;
  if (current < ECLIPSE_COST) {
    return { ok: false, reason: `Éclipse requiert au moins ${ECLIPSE_COST} pts de Jauge Magique (actuel : ${current}).`, nextState: state };
  }

  const next = {
    ...state,
    magickCurrent: 0,
    eclipseState: {
      active: true,
      templateId: null,
      turnsLeft: 1,
      lockedGeneration: true
    }
  };
  return { ok: true, nextState: next, spent: current };
}

/**
 * Traitement de début de tour du Haut Sceptre :
 * - Réinitialise `mirageUsedThisRound`
 * - Si une Éclipse est active, décrémente `turnsLeft` et signale sa détonation à 0
 * - Lève le verrou post-Éclipse une fois l'Éclipse détonée au tour suivant.
 */
export function computeHighScepterTurnStart(state) {
  const ecl = { ...(state.eclipseState ?? { active: false, templateId: null, turnsLeft: 0, lockedGeneration: false }) };
  let eclipseDetonated = false;
  let unlockedGeneration = false;

  if (ecl.active) {
    ecl.turnsLeft = Math.max(0, (ecl.turnsLeft ?? 1) - 1);
    if (ecl.turnsLeft === 0) {
      ecl.active = false;
      eclipseDetonated = true;
    }
  } else if (ecl.lockedGeneration) {
    ecl.lockedGeneration = false;
    unlockedGeneration = true;
  }

  return {
    nextState: {
      ...state,
      mirageUsedThisRound: false,
      eclipseState: ecl
    },
    eclipseDetonated,
    unlockedGeneration
  };
}
