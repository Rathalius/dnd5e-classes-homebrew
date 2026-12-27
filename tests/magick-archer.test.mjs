import assert from "node:assert/strict";
import {
  getMagickArcherProgression,
  buildInitialMagickArcherState,
  getTotalLocksCount,
  computeAddLock,
  computeRemoveLock,
  computeSpendEther,
  computePlantRivet,
  computeDetonateRivets,
  computeMartyrBolt
} from "../scripts/magick-archer/ma-engine.mjs";

// 1. Progression 1-20
assert.equal(getMagickArcherProgression(1).maxLocks, 2);
assert.equal(getMagickArcherProgression(1).boltDie, "1d6");
assert.equal(getMagickArcherProgression(1).etherMax, 4);
assert.equal(getMagickArcherProgression(5).maxLocks, 3);
assert.equal(getMagickArcherProgression(5).boltDie, "1d8");
assert.equal(getMagickArcherProgression(11).maxLocks, 4);
assert.equal(getMagickArcherProgression(11).boltDie, "1d10");
assert.equal(getMagickArcherProgression(11).hasMartyrBolt, true);
assert.equal(getMagickArcherProgression(17).maxLocks, 5);
assert.equal(getMagickArcherProgression(17).etherMax, 10);

// 2. Verrous dispersés / concentrés plafonnés à maxLocks
let state = buildInitialMagickArcherState(5, "rivet");
let l1 = computeAddLock(state, "Token.1", "Cyclope");
assert.equal(l1.ok, true);
let l2 = computeAddLock(l1.nextState, "Token.1", "Cyclope");
let l3 = computeAddLock(l2.nextState, "Token.2", "Gobelin");
assert.equal(getTotalLocksCount(l3.nextState), 3);
let l4 = computeAddLock(l3.nextState, "Token.2", "Gobelin");
assert.equal(l4.ok, false); // Plafond 3/3 atteint !

let rem = computeRemoveLock(l3.nextState, "Token.2");
assert.equal(rem.ok, true);
assert.equal(getTotalLocksCount(rem.nextState), 2);

// 3. Rivets Explosifs & Détonation (Voie du Rivet Ardent : 2d8/rivet)
let spent = computeSpendEther(rem.nextState, 1);
assert.equal(spent.ok, true);
let rv = computePlantRivet(spent.nextState, "Token.1", "Cyclope", 2);
assert.equal(rv.stacks, 2);
let det = computeDetonateRivets(rv.nextState, "Token.1");
assert.equal(det.ok, true);
assert.equal(det.formula, "4d8");

// 4. Trait du Martyr (niv. 11+) : pénalité de PV max cumulée
let mState = buildInitialMagickArcherState(11, "martyr");
let mb = computeMartyrBolt(mState, 11, 24);
assert.equal(mb.ok, true);
assert.equal(mb.totalPenalty, -24);
assert.equal(mb.formula, "9d10"); // 3 tranches * 3d10 (Voie du Martyr)

console.log("✅ Tous les tests du moteur Magick Archer (Verrous, Éther, Rivets Explosifs, Trait du Martyr) ont réussi !");
