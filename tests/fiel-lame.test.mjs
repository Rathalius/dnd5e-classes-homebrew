import assert from "node:assert/strict";
import {
  getFielLameProgression,
  computeStyledAttack,
  computeTaunt,
  computeDamageTaken,
  computeTurnStart,
  computeTurnEnd
} from "../scripts/fiel-lame/fl-engine.mjs";

// 1. Plafonds de progression D&D 5.5
assert.equal(getFielLameProgression(1).styleCapLetter, "B");
assert.equal(getFielLameProgression(5).styleCapLetter, "S");
assert.equal(getFielLameProgression(11).styleCapLetter, "SS");
assert.equal(getFielLameProgression(17).styleCapLetter, "SSS");
assert.equal(getFielLameProgression(2).dtMax, 4);
assert.equal(getFielLameProgression(5).dtMax, 6);
assert.equal(getFielLameProgression(11).dtMax, 8);
assert.equal(getFielLameProgression(17).dtMax, 10);

// 2. Anti-spam + Synergie Critique
let state = {
  styleRank: 0,
  styleCap: 6,
  lastWeaponId: null,
  actedThisTurn: false,
  critAdvantageSourceWeaponId: null,
  dtCurrent: 0,
  dtMax: 10,
  dtActive: false,
  sdtTurnsRemaining: 0,
  sdtBacklash: false,
  selectedPath: "virtuose"
};

// Attaque 1 : Épée longue (Critique !) -> Style C (+1), +1 DT, flag critique posé
let r1 = computeStyledAttack(state, { weaponId: "sword", weaponName: "Épée longue", isCrit: true });
assert.equal(r1.isStale, false);
assert.equal(r1.nextState.styleRank, 1);
assert.equal(r1.nextState.critAdvantageSourceWeaponId, "sword");
assert.equal(r1.dtGain, 1);

// Attaque 2 : MÊME arme (Épée longue) -> Stale (+0 Style, ne consomme pas le flag critique)
let r2 = computeStyledAttack(r1.nextState, { weaponId: "sword", weaponName: "Épée longue", isCrit: false });
assert.equal(r2.isStale, true);
assert.equal(r2.styleDelta, 0);
assert.equal(r2.consumedCritAdvantage, false);

// Attaque 3 : Autre arme (Pistolets) -> +1 Style (B), consomme l'Avantage post-critique !
let r3 = computeStyledAttack(r2.nextState, { weaponId: "guns", weaponName: "Pistolets", isCrit: false });
assert.equal(r3.isStale, false);
assert.equal(r3.nextState.styleRank, 2);
assert.equal(r3.consumedCritAdvantage, true);
assert.equal(r3.nextState.critAdvantageSourceWeaponId, null);

// 3. Provocation (2+ ennemis -> +2 Style -> S)
let rt = computeTaunt(r3.nextState, 2);
assert.equal(rt.nextState.styleRank, 4); // B (2) + 2 = S (4)

// 4. Dégâts subis -> JS CON raté (-2 Style) vs réussi (-1 Style) + 1 DT
let dmgFail = computeDamageTaken(rt.nextState, 24, false);
assert.equal(dmgFail.dc, 12);
assert.equal(dmgFail.nextState.styleRank, 2); // 4 - 2 = 2
assert.equal(dmgFail.dtGain, 1);

let dmgPass = computeDamageTaken(rt.nextState, 16, true);
assert.equal(dmgPass.dc, 10);
assert.equal(dmgPass.nextState.styleRank, 3); // 4 - 1 = 3

// 5. Pas de génération de DT tant que le DT est actif
let dtState = { ...rt.nextState, dtCurrent: 3, dtActive: true };
let atkInDt = computeStyledAttack(dtState, { weaponId: "dagger", weaponName: "Dague", isCrit: false });
assert.equal(atkInDt.dtGain, 0);
assert.equal(computeTaunt(dtState, 2).dtGain, 0);
assert.equal(computeDamageTaken(dtState, 20, true).dtGain, 0);

// 6. Début de tour DT (draine 2 runes + regen) & Fin de tour (decay -1 si inactif)
let ts = computeTurnStart(dtState, 4);
assert.equal(ts.nextState.dtCurrent, 1);
assert.equal(ts.healed, 4);
assert.equal(ts.dtEnded, false);

let ts2 = computeTurnStart(ts.nextState, 4);
assert.equal(ts2.dtEnded, true);
assert.equal(ts2.nextState.dtActive, false);

let te = computeTurnEnd({ ...rt.nextState, actedThisTurn: false });
assert.equal(te.decayed, true);
assert.equal(te.nextState.styleRank, 3);

console.log("✅ Tous les tests du moteur Fiel-Lame (Style, Anti-Spam, Critique, Taunt, DT/SDT, Decay) ont réussi !");
