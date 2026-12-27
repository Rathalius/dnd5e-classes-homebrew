import assert from "node:assert/strict";
import {
  getHighScepterProgression,
  buildInitialHighScepterState,
  computeAddMagick,
  computeSpendMagick,
  computeApplyRuinStack,
  computeDetonateRuin,
  computeCastEclipse,
  computeHighScepterTurnStart
} from "../scripts/high-scepter/hs-engine.mjs";

// 1. Progression 1-20
assert.equal(getHighScepterProgression(1).magickMax, 6);
assert.equal(getHighScepterProgression(1).ruinDie, "1d6");
assert.equal(getHighScepterProgression(1).maxRuinStacks, 2);
assert.equal(getHighScepterProgression(5).magickMax, 8);
assert.equal(getHighScepterProgression(5).ruinDie, "1d8");
assert.equal(getHighScepterProgression(5).maxRuinStacks, 3);
assert.equal(getHighScepterProgression(11).magickMax, 10);
assert.equal(getHighScepterProgression(11).ruinDie, "1d10");
assert.equal(getHighScepterProgression(11).maxRuinStacks, 4);
assert.equal(getHighScepterProgression(11).mirageRangeFt, 15);
assert.equal(getHighScepterProgression(17).ruinDie, "1d12");
assert.equal(getHighScepterProgression(17).maxRuinStacks, 5);

// 2. Génération Magique + Ruin Blade stacks + Détonation
let state = buildInitialHighScepterState(5, "ruine");
let r1 = computeAddMagick(state, 5);
assert.equal(r1.gained, 5);
assert.equal(r1.nextState.magickCurrent, 5);

let s1 = computeSpendMagick(r1.nextState, 2);
assert.equal(s1.ok, true);
assert.equal(s1.nextState.magickCurrent, 3);

let m1 = computeApplyRuinStack(s1.nextState, "Token.1", "Ogre", 2);
assert.equal(m1.stacks, 2);
let m2 = computeApplyRuinStack(m1.nextState, "Token.1", "Ogre", 5);
assert.equal(m2.stacks, 3); // Plafonné à 3 au niv. 5

let det = computeDetonateRuin(m2.nextState, "Token.1", "1d8");
assert.equal(det.ok, true);
assert.equal(det.formula, "3d8");
assert.equal(det.nextState.ruinMarks["Token.1"], undefined);

// 3. Éclipse (niv. 11+) + verrou de génération + détonation au début du tour suivant
let hiState = buildInitialHighScepterState(11, "eclipse");
hiState = computeAddMagick(hiState, 10).nextState;
let ecl = computeCastEclipse(hiState, 11);
assert.equal(ecl.ok, true);
assert.equal(ecl.nextState.magickCurrent, 0);
assert.equal(ecl.nextState.eclipseState.active, true);
assert.equal(ecl.nextState.eclipseState.lockedGeneration, true);

// Génération bloquée pendant le verrou post-Éclipse
let blocked = computeAddMagick(ecl.nextState, 3);
assert.equal(blocked.locked, true);
assert.equal(blocked.gained, 0);

// Début tour suivant : Éclipse détone !
let t1 = computeHighScepterTurnStart(ecl.nextState);
assert.equal(t1.eclipseDetonated, true);
assert.equal(t1.nextState.eclipseState.active, false);

// Tour d'après : verrou levé !
let t2 = computeHighScepterTurnStart(t1.nextState);
assert.equal(t2.unlockedGeneration, true);
assert.equal(t2.nextState.eclipseState.lockedGeneration, false);

console.log("✅ Tous les tests du moteur High Scepter (Jauge Magique, Ruin Blade, Détonation, Éclipse & Verrou) ont réussi !");
