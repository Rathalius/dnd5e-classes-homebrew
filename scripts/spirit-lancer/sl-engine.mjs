/**
 * Moteur logique pur de la classe Lance-Esprit (Spirit Lancer — Dragon's Dogma Online / D&D 5.5).
 * Aucune dépendance Foundry requise — testable directement sous Node.js.
 */

export const SPIRIT_LANCER_PATHS = Object.freeze({
  none: { id: "none", name: "Aucune Voie (Niv. 1–2)", shortName: "Base" },
  sanctuaire: { id: "sanctuaire", name: "Voie du Sanctuaire", shortName: "Sanctuaire" },
  assaut: { id: "assaut", name: "Voie de l'Assaut", shortName: "Assaut" },
  revelateur: { id: "revelateur", name: "Voie du Révélateur", shortName: "Révélateur" },
  faucon: { id: "faucon", name: "Voie du Faucon", shortName: "Faucon" }
});

export const BOOST_COST = 4;
export const BOOST_DURATION_TURNS = 3;

/**
 * Retourne la progression D&D 5.5 (niveaux 1 à 20) du Lance-Esprit.
 * @param {number} level
 */
export function getSpiritLancerProgression(level) {
  const lvl = Math.max(1, Math.min(20, Number(level) || 1));

  // Jauge d'Esprit max : 6 (niv 1-4), 8 (niv 5-10), 10 (niv 11-20)
  let spiritMax = 6;
  if (lvl >= 11) spiritMax = 10;
  else if (lvl >= 5) spiritMax = 8;

  // Dé d'Esprit : 1d4 (niv 1-4), 1d6 (niv 5-10), 1d8 (niv 11-16), 1d10 (niv 17-20)
  let spiritDie = "1d4";
  if (lvl >= 17) spiritDie = "1d10";
  else if (lvl >= 11) spiritDie = "1d8";
  else if (lvl >= 5) spiritDie = "1d6";

  // Pulsations max de l'Orbe par round : 2 (niv 1-4), 3 (niv 5-10), 4 (niv 11-16), 5 (niv 17-20)
  let maxPulsesPerRound = 2;
  if (lvl >= 17) maxPulsesPerRound = 5;
  else if (lvl >= 11) maxPulsesPerRound = 4;
  else if (lvl >= 5) maxPulsesPerRound = 3;

  // Plancher d'Esprit au démarrage du combat après un Repos court (0 niv 1-4, 2 niv 5-10, 3 niv 11-16, 4 niv 17-20)
  let shortRestFloor = 0;
  if (lvl >= 17) shortRestFloor = 4;
  else if (lvl >= 11) shortRestFloor = 3;
  else if (lvl >= 5) shortRestFloor = 2;

  // Bottes d'arme (Weapon Masteries 5.5)
  let weaponMasteries = 2;
  if (lvl >= 17) weaponMasteries = 5;
  else if (lvl >= 11) weaponMasteries = 4;
  else if (lvl >= 5) weaponMasteries = 3;

  return {
    level: lvl,
    spiritMax,
    spiritDie,
    maxPulsesPerRound,
    shortRestFloor,
    weaponMasteries,
    canPurgeCondition: lvl >= 9,
    orbRadiusFt: 10
  };
}

/**
 * Construit l'état initial du Lance-Esprit.
 */
export function buildInitialSpiritLancerState(level = 1, selectedPath = "none") {
  const prog = getSpiritLancerProgression(level);
  return {
    spiritCurrent: 0,
    spiritMax: prog.spiritMax,
    shortRestSpiritReady: false,
    activeBoost: null, // null | "heal" | "attack"
    boostTurnsRemaining: 0,
    orbState: {
      mode: "none", // "none" | "ground" | "target"
      targetUuid: null,
      targetName: null,
      templateId: null,
      pulsesUsedThisRound: 0,
      maxPulsesPerRound: prog.maxPulsesPerRound
    },
    selectedPath,
    airborneThisTurn: false,
    backstepUsedThisRound: false
  };
}

/**
 * Ajoute des points d'Esprit à la jauge (plafonnée à spiritMax).
 */
export function computeAddSpirit(state, amount) {
  const next = { ...state };
  const add = Math.max(0, Number(amount) || 0);
  const before = next.spiritCurrent ?? 0;
  next.spiritCurrent = Math.min(next.spiritMax, before + add);
  return {
    nextState: next,
    gained: next.spiritCurrent - before
  };
}

/**
 * Déclenche Heal Boost ou Attack Boost (coûte 4 pts d'Esprit, dure 3 tours).
 */
export function computeTriggerBoost(state, type, { cost = BOOST_COST, duration = BOOST_DURATION_TURNS } = {}) {
  if (type !== "heal" && type !== "attack") {
    return { ok: false, reason: "Type de Boost invalide (heal ou attack attendu).", nextState: state };
  }
  const current = state.spiritCurrent ?? 0;
  if (current < cost) {
    return {
      ok: false,
      reason: `Esprit insuffisant (${current}/${cost} requis).`,
      nextState: state
    };
  }

  const next = {
    ...state,
    spiritCurrent: current - cost,
    activeBoost: type,
    boostTurnsRemaining: duration
  };

  return {
    ok: true,
    nextState: next,
    spent: cost,
    duration
  };
}

/**
 * Tente une pulsation de soin de l'Orbe attachée en respectant strictement le plafond par round.
 */
export function computeOrbPulse(state) {
  const orb = state.orbState ?? { mode: "none", pulsesUsedThisRound: 0, maxPulsesPerRound: 2 };
  if (orb.mode !== "target") {
    return { ok: false, reason: "L'Orbe Spirituelle n'est pas attachée à une cible.", nextState: state };
  }
  if (orb.pulsesUsedThisRound >= orb.maxPulsesPerRound) {
    return {
      ok: false,
      reason: `Plafond de pulsations atteint ce round (${orb.pulsesUsedThisRound}/${orb.maxPulsesPerRound}).`,
      nextState: state
    };
  }

  const next = {
    ...state,
    orbState: {
      ...orb,
      pulsesUsedThisRound: orb.pulsesUsedThisRound + 1
    }
  };
  return {
    ok: true,
    nextState: next,
    pulsesUsed: next.orbState.pulsesUsedThisRound,
    maxPulses: next.orbState.maxPulsesPerRound
  };
}

/**
 * Traitement de début de tour du Lance-Esprit :
 * - Réinitialise `pulsesUsedThisRound` à 0 et `backstepUsedThisRound` à false
 * - Décrémente `boostTurnsRemaining`, signale un tick de soin HoT si `activeBoost === "heal"`,
 *   ou l'expiration du Boost si le compteur atteint 0.
 */
export function computeSpiritTurnStart(state) {
  const next = {
    ...state,
    airborneThisTurn: false,
    backstepUsedThisRound: false,
    orbState: {
      ...(state.orbState ?? {}),
      pulsesUsedThisRound: 0
    }
  };

  let triggerHealTick = false;
  let boostExpired = false;
  let expiredBoostType = null;

  if (next.activeBoost && (next.boostTurnsRemaining ?? 0) > 0) {
    if (next.activeBoost === "heal") {
      triggerHealTick = true;
    }
    next.boostTurnsRemaining -= 1;
    if (next.boostTurnsRemaining <= 0) {
      boostExpired = true;
      expiredBoostType = next.activeBoost;
      next.activeBoost = null;
      next.boostTurnsRemaining = 0;
    }
  }

  return {
    nextState: next,
    triggerHealTick,
    boostExpired,
    expiredBoostType
  };
}
