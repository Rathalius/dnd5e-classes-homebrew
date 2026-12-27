import assert from "node:assert/strict";
import {
  getAlchemistProgression,
  buildInitialAlchemistState,
  computeApplyElixirStack,
  computeAlchemBurst,
  computeSpendCrystal
} from "../scripts/alchemist/alc-engine.mjs";

// 1. Progression 1-20
assert.equal(getAlchemistProgression(1).maxElixirStacks, 3);
assert.equal(getAlchemistProgression(1).elixirDie, "1d6");
assert.equal(getAlchemistProgression(1).crystalChargesMax, 3);
assert.equal(getAlchemistProgression(5).maxElixirStacks, 4);
assert.equal(getAlchemistProgression(5).elixirDie, "1d8");
assert.equal(getAlchemistProgression(5).unlockedElements.includes("acid"), true);
assert.equal(getAlchemistProgression(11).maxElixirStacks, 5);
assert.equal(getAlchemistProgression(11).unlockedElements.includes("force"), true);
assert.equal(getAlchemistProgression(17).maxElixirStacks, 6);
assert.equal(getAlchemistProgression(17).elixirDie, "1d12");

// 2. Charges d'Élixir, Attraction Dorée (2+) et Choc (3+)
let state = buildInitialAlchemistState(3, "rempart");
let e1 = computeApplyElixirStack(state, "Token.A", "Troll", 1, "fire");
assert.equal(e1.stacks, 1);
assert.equal(e1.hasAggro, false);

let e2 = computeApplyElixirStack(e1.nextState, "Token.A", "Troll", 1, "fire");
assert.equal(e2.stacks, 2);
assert.equal(e2.hasAggro, true);
assert.equal(e2.hasStaggerThreshold, false);

let e3 = computeApplyElixirStack(e2.nextState, "Token.A", "Troll", 5, "lightning");
assert.equal(e3.stacks, 3); // Plafonné à 3 au niv. 3
assert.equal(e3.hasStaggerThreshold, true);

// 3. Dépense de Charge Cristalline + Alchem Burst (3+ stacks rend 1 Charge Cristalline)
let spent = computeSpendCrystal(e3.nextState, 1);
assert.equal(spent.ok, true);
assert.equal(spent.nextState.crystalCharges, 2);

let burst = computeAlchemBurst(spent.nextState, "all", "1d6");
assert.equal(burst.ok, true);
assert.equal(burst.detonations.length, 1);
assert.equal(burst.detonations[0].formula, "3d6");
assert.equal(burst.detonations[0].triggersStagger, true);
assert.equal(burst.regainedCrystal, 1);
assert.equal(burst.nextState.crystalCharges, 3);
assert.equal(Object.keys(burst.nextState.elixirMarks).length, 0);

console.log("✅ Tous les tests du moteur Alchimiste (Éléments, Élixir, Attraction Dorée, Alchem Burst & Cristaux) ont réussi !");
