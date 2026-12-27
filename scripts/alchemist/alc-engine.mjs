/**
 * Moteur logique pur de la classe Alchimiste (Alchemist — Dragon's Dogma Online / D&D 5.5).
 * Aucune dépendance Foundry requise — testable directement sous Node.js.
 */

export const ALCHEMIST_PATHS = Object.freeze({
  none: { id: "none", name: "Aucune Voie (Niv. 1–2)", shortName: "Base" },
  rempart: { id: "rempart", name: "Voie du Rempart Doré", shortName: "Rempart Doré" },
  catalyseur: { id: "catalyseur", name: "Voie du Catalyseur Alchimique", shortName: "Catalyseur" },
  sculpteur: { id: "sculpteur", name: "Voie du Sculpteur", shortName: "Sculpteur" },
  vifargent: { id: "vifargent", name: "Voie du Vif-Argent", shortName: "Vif-Argent" }
});

export const ALCHEM_ELEMENTS = Object.freeze({
  fire: { id: "fire", label: "Feu", icon: "🔥", color: "#ef4444", minLevel: 1 },
  lightning: { id: "lightning", label: "Foudre", icon: "⚡", color: "#eab308", minLevel: 1 },
  cold: { id: "cold", label: "Froid", icon: "❄️", color: "#38bdf8", minLevel: 1 },
  acid: { id: "acid", label: "Acide", icon: "🧪", color: "#22c55e", minLevel: 5 },
  force: { id: "force", label: "Force", icon: "✨", color: "#c084fc", minLevel: 11 }
});

/**
 * Retourne la progression D&D 5.5 (niveaux 1 à 20) de l'Alchimiste.
 * @param {number} level
 */
export function getAlchemistProgression(level) {
  const lvl = Math.max(1, Math.min(20, Number(level) || 1));

  // Charges d'Élixir Max par cible : 3 (niv 1-4), 4 (niv 5-10), 5 (niv 11-16), 6 (niv 17-20)
  let maxElixirStacks = 3;
  if (lvl >= 17) maxElixirStacks = 6;
  else if (lvl >= 11) maxElixirStacks = 5;
  else if (lvl >= 5) maxElixirStacks = 4;

  // Dé d'Élixir : 1d6 (niv 1-4), 1d8 (niv 5-10), 1d10 (niv 11-16), 1d12 (niv 17-20)
  let elixirDie = "1d6";
  if (lvl >= 17) elixirDie = "1d12";
  else if (lvl >= 11) elixirDie = "1d10";
  else if (lvl >= 5) elixirDie = "1d8";

  // Charges Cristallines Max (Contre Alchimique & Piliers, rechargées Repos court)
  let crystalChargesMax = 3;
  if (lvl >= 17) crystalChargesMax = 6;
  else if (lvl >= 11) crystalChargesMax = 5;
  else if (lvl >= 5) crystalChargesMax = 4;

  // Bottes d'arme (Weapon Masteries 5.5)
  let weaponMasteries = 2;
  if (lvl >= 17) weaponMasteries = 4;
  else if (lvl >= 5) weaponMasteries = 3;

  const unlockedElements = Object.values(ALCHEM_ELEMENTS)
    .filter(el => lvl >= el.minLevel)
    .map(el => el.id);

  return {
    level: lvl,
    maxElixirStacks,
    elixirDie,
    crystalChargesMax,
    weaponMasteries,
    unlockedElements,
    aggroRangeFt: 30,
    burstRangeFt: 60
  };
}

/**
 * Construit l'état initial de l'Alchimiste.
 */
export function buildInitialAlchemistState(level = 1, selectedPath = "none") {
  const prog = getAlchemistProgression(level);
  return {
    activeElement: "fire",
    elixirMarks: {}, // { [targetTokenUuid]: { name, stacks, element } }
    maxElixirStacks: prog.maxElixirStacks,
    crystalCharges: prog.crystalChargesMax,
    crystalChargesMax: prog.crystalChargesMax,
    activePillars: [], // tableau d'IDs de MeasuredTemplate
    selectedPath
  };
}

/**
 * Implante `count` Charge(s) d'Élixir sur une cible (plafonnée à maxElixirStacks).
 */
export function computeApplyElixirStack(state, targetUuid, targetName, count = 1, elementOverride = null) {
  const marks = { ...(state.elixirMarks ?? {}) };
  const prev = marks[targetUuid]?.stacks ?? 0;
  const maxStacks = state.maxElixirStacks ?? 3;
  const nextStacks = Math.min(maxStacks, prev + Math.max(1, Number(count) || 1));
  const element = elementOverride || state.activeElement || "fire";

  marks[targetUuid] = {
    name: targetName || "Cible",
    stacks: nextStacks,
    element
  };

  return {
    nextState: { ...state, elixirMarks: marks },
    prevStacks: prev,
    stacks: nextStacks,
    added: nextStacks - prev,
    maxStacks,
    hasAggro: nextStacks >= 2,
    hasStaggerThreshold: nextStacks >= 3,
    element
  };
}

/**
 * Calcule la détonation Alchem Burst sur une cible (ou toutes) :
 * - Formule : `stacks * elixirDie`
 * - `triggersStagger = stacks >= 3`
 * - Recharge +1 charge cristalline si au moins 1 cible avait 3+ stacks.
 */
export function computeAlchemBurst(state, targetUuidOrAll, elixirDie = "1d6") {
  const marks = { ...(state.elixirMarks ?? {}) };
  const uuids = targetUuidOrAll === "all"
    ? Object.keys(marks)
    : (marks[targetUuidOrAll] ? [targetUuidOrAll] : []);

  if (!uuids.length) {
    return { ok: false, reason: "Aucune cible marquée d'Élixir à détoner.", nextState: state, detonations: [] };
  }

  const match = String(elixirDie).match(/^(\d+)d(\d+)$/i);
  const baseNum = match ? Number(match[1]) : 1;
  const baseFaces = match ? Number(match[2]) : 6;

  const detonations = [];
  let regainedCrystal = 0;

  for (const uuid of uuids) {
    const entry = marks[uuid];
    if (!entry || entry.stacks <= 0) continue;
    const triggersStagger = entry.stacks >= 3;
    if (triggersStagger) regainedCrystal = 1;
    detonations.push({
      uuid,
      name: entry.name,
      stacks: entry.stacks,
      element: entry.element || state.activeElement || "fire",
      formula: `${baseNum * entry.stacks}d${baseFaces}`,
      triggersStagger
    });
    delete marks[uuid];
  }

  const nextCharges = Math.min(state.crystalChargesMax ?? 3, (state.crystalCharges ?? 0) + regainedCrystal);

  return {
    ok: true,
    nextState: {
      ...state,
      elixirMarks: marks,
      crystalCharges: nextCharges
    },
    detonations,
    regainedCrystal
  };
}

/**
 * Dépense 1 Charge Cristalline (Contre Alchimique ou Pilier d'Or).
 */
export function computeSpendCrystal(state, cost = 1) {
  const current = state.crystalCharges ?? 0;
  if (current < cost) {
    return { ok: false, reason: `Charges Cristallines insuffisantes (${current}/${cost}).`, nextState: state };
  }
  return {
    ok: true,
    nextState: { ...state, crystalCharges: current - cost },
    spent: cost
  };
}
