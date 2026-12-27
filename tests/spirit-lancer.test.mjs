import assert from "node:assert/strict";
import {
  getSpiritLancerProgression,
  buildInitialSpiritLancerState,
  computeAddSpirit,
  computeTriggerBoost,
  computeOrbPulse,
  computeSpiritTurnStart
} from "../scripts/spirit-lancer/sl-engine.mjs";

// 1. Progression 1-20
assert.equal(getSpiritLancerProgression(1).spiritMax, 6);
assert.equal(getSpiritLancerProgression(1).spiritDie, "1d4");
assert.equal(getSpiritLancerProgression(1).maxPulsesPerRound, 2);
assert.equal(getSpiritLancerProgression(5).spiritMax, 8);
assert.equal(getSpiritLancerProgression(5).spiritDie, "1d6");
assert.equal(getSpiritLancerProgression(5).shortRestFloor, 2);
assert.equal(getSpiritLancerProgression(11).spiritMax, 10);
assert.equal(getSpiritLancerProgression(11).spiritDie, "1d8");
assert.equal(getSpiritLancerProgression(11).maxPulsesPerRound, 4);
assert.equal(getSpiritLancerProgression(17).spiritDie, "1d10");
assert.equal(getSpiritLancerProgression(17).maxPulsesPerRound, 5);

// 2. Génération d'Esprit plafonnée
let state = buildInitialSpiritLancerState(3, "sanctuaire");
let r1 = computeAddSpirit(state, 2);
assert.equal(r1.gained, 2);
assert.equal(r1.nextState.spiritCurrent, 2);

// Boost refusé si Esprit < 4
let failBoost = computeTriggerBoost(r1.nextState, "heal");
assert.equal(failBoost.ok, false);

// Montée à 6 (plafond niv. 3) puis Heal Boost (coûte 4 -> reste 2)
let r2 = computeAddSpirit(r1.nextState, 10);
assert.equal(r2.nextState.spiritCurrent, 6);
let okBoost = computeTriggerBoost(r2.nextState, "heal");
assert.equal(okBoost.ok, true);
assert.equal(okBoost.nextState.spiritCurrent, 2);
assert.equal(okBoost.nextState.activeBoost, "heal");
assert.equal(okBoost.nextState.boostTurnsRemaining, 3);

// 3. Plafond strict de pulsations d'Orbe attachée par round (2 max au niv. 3)
let orbState = {
  ...okBoost.nextState,
  orbState: { ...okBoost.nextState.orbState, mode: "target", targetUuid: "Actor.123", targetName: "Gobelin" }
};
let p1 = computeOrbPulse(orbState);
assert.equal(p1.ok, true);
assert.equal(p1.pulsesUsed, 1);

let p2 = computeOrbPulse(p1.nextState);
assert.equal(p2.ok, true);
assert.equal(p2.pulsesUsed, 2);

let p3 = computeOrbPulse(p2.nextState);
assert.equal(p3.ok, false); // Bloqué au plafond 2/2 !

// 4. Début de tour : reset pulsations à 0 + tick HoT Heal Boost + décompte durée
let t1 = computeSpiritTurnStart(p2.nextState);
assert.equal(t1.nextState.orbState.pulsesUsedThisRound, 0);
assert.equal(t1.triggerHealTick, true);
assert.equal(t1.boostExpired, false);
assert.equal(t1.nextState.boostTurnsRemaining, 2);

let t2 = computeSpiritTurnStart(t1.nextState);
let t3 = computeSpiritTurnStart(t2.nextState);
assert.equal(t3.triggerHealTick, true);
assert.equal(t3.boostExpired, true);
assert.equal(t3.expiredBoostType, "heal");
assert.equal(t3.nextState.activeBoost, null);

console.log("✅ Tous les tests du moteur Spirit Lancer (Jauge d'Esprit, Boosts, Orbe & Pulsations, Début de tour) ont réussi !");
