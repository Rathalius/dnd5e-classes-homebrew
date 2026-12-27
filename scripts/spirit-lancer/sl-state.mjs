/**
 * Gestion de l'état Foundry VTT du Lance-Esprit (`flags["dnd5e-classes-homebrew"].spiritLancerState`),
 * Active Effects v2 (Heal Boost, Attack Boost, Point Faible Révélé, Backstep),
 * MeasuredTemplate pour l'Orbe au sol, et automatisations des 4 Voies.
 */

import {
  SPIRIT_LANCER_PATHS,
  BOOST_COST,
  BOOST_DURATION_TURNS,
  getSpiritLancerProgression,
  buildInitialSpiritLancerState,
  computeAddSpirit,
  computeTriggerBoost,
  computeOrbPulse,
  computeSpiritTurnStart
} from "./sl-engine.mjs";
import { applyHealingToActor } from "../ddon-hp-utils.mjs";

export const MODULE_ID = "dnd5e-classes-homebrew";
export const SL_FLAG_KEY = "spiritLancerState";

export function hasSpiritLancerClass(actor) {
  return Boolean(
    actor?.items?.find(
      i => i.type === "class" && (i.system?.identifier === "spirit-lancer" || /lance[- ]?esprit|spirit[- ]?lancer/i.test(i.name ?? ""))
    )
  );
}

export function getActorSpiritLancerLevel(actor) {
  const cls = actor?.items?.find(
    i => i.type === "class" && (i.system?.identifier === "spirit-lancer" || /lance[- ]?esprit|spirit[- ]?lancer/i.test(i.name ?? ""))
  );
  if (cls?.system?.levels) return cls.system.levels;
  return actor?.system?.details?.level ?? 1;
}

export function detectSpiritLancerPath(actor) {
  const sub = actor?.items?.find(
    i => i.type === "subclass" && (i.system?.classIdentifier === "spirit-lancer" || /voie du sanctuaire|voie de l'assaut|voie du r[eé]v[eé]lateur|voie du faucon/i.test(i.name ?? ""))
  );
  if (!sub) return null;
  const id = (sub.system?.identifier || sub.name || "").toLowerCase();
  if (id.includes("sanctuaire")) return "sanctuaire";
  if (id.includes("assaut")) return "assaut";
  if (id.includes("revelateur") || id.includes("révélateur")) return "revelateur";
  if (id.includes("faucon")) return "faucon";
  return null;
}

function getWisMod(actor) {
  return actor?.system?.abilities?.wis?.mod ?? 0;
}

function getPrimaryToken(actor) {
  return actor?.getActiveTokens?.()?.[0] ?? canvas.tokens?.controlled?.find(t => t.actor?.id === actor?.id) ?? null;
}

export async function getOrInitSpiritLancerState(actor) {
  let state = actor.getFlag(MODULE_ID, SL_FLAG_KEY);
  const level = getActorSpiritLancerLevel(actor);
  const prog = getSpiritLancerProgression(level);
  const detectedPath = level >= 3 ? (detectSpiritLancerPath(actor) ?? "none") : "none";

  if (!state || typeof state.spiritCurrent !== "number") {
    state = buildInitialSpiritLancerState(level, detectedPath);
    await actor.setFlag(MODULE_ID, SL_FLAG_KEY, state);
    return state;
  }

  const orbMax = prog.maxPulsesPerRound + (detectedPath === "revelateur" && level >= 6 ? 1 : 0);
  const needsSync =
    state.spiritMax !== prog.spiritMax ||
    state.selectedPath !== detectedPath ||
    (state.orbState?.maxPulsesPerRound ?? 0) !== orbMax;

  if (needsSync) {
    state = foundry.utils.deepClone(state);
    state.spiritMax = prog.spiritMax;
    state.spiritCurrent = Math.min(state.spiritCurrent, prog.spiritMax);
    state.selectedPath = detectedPath;
    state.orbState = {
      mode: "none",
      targetUuid: null,
      targetName: null,
      templateId: null,
      pulsesUsedThisRound: 0,
      ...(state.orbState ?? {}),
      maxPulsesPerRound: orbMax
    };
    await actor.setFlag(MODULE_ID, SL_FLAG_KEY, state);
  }

  return state;
}

async function removeTaggedEffect(actor, flagTag) {
  if (!actor?.isOwner) return;
  const ids = actor.effects
    .filter(e => e.getFlag(MODULE_ID, "slEffectTag") === flagTag)
    .map(e => e.id);
  if (ids.length) {
    await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
  }
}

async function applyTimedEffect(actor, { flagTag, name, img, changes, rounds = 3 }) {
  if (!actor?.isOwner) return;
  await removeTaggedEffect(actor, flagTag);
  await actor.createEmbeddedDocuments("ActiveEffect", [{
    _id: foundry.utils.randomID(),
    name,
    img,
    type: "base",
    statuses: [],
    system: { changes },
    duration: { value: rounds, units: "rounds", expiry: "turnStart" },
    flags: { [MODULE_ID]: { slEffectTag: flagTag } }
  }]);
}

/**
 * Synchronise les charges visibles de l'item "Jauge d'Esprit" sur la fiche.
 */
export async function syncSpiritItemUses(actor, state) {
  if (!actor?.isOwner || !state) return;
  const item = actor.items?.find(
    i => i.type === "feat" && (i.system?.identifier === "jauge-esprit" || /jauge d'esprit/i.test(i.name ?? ""))
  );
  if (!item) return;
  const maxUses = Number(item.system?.uses?.max) || state.spiritMax;
  const targetSpent = Math.max(0, maxUses - Math.min(maxUses, state.spiritCurrent ?? 0));
  if ((item.system?.uses?.spent ?? 0) !== targetSpent) {
    await item.update({ "system.uses.spent": targetSpent });
  }
}

/**
 * Ajoute des points d'Esprit à la jauge.
 */
export async function addSpirit(actor, amount = 1, source = "Attaque à la lance") {
  const state = await getOrInitSpiritLancerState(actor);
  const { nextState, gained } = computeAddSpirit(state, amount);
  await actor.setFlag(MODULE_ID, SL_FLAG_KEY, nextState);
  await syncSpiritItemUses(actor, nextState);

  if (gained > 0) {
    ui?.notifications?.info(`✨ ${actor.name} : +${gained} Esprit (${nextState.spiritCurrent}/${nextState.spiritMax}) — ${source}`);
  }
  return { nextState, gained };
}

/**
 * Consomme des points d'Esprit (Arts de la Lance & capacités de Voie).
 */
export async function consumeSpirit(actor, amount, label = "Art de la Lance") {
  const state = foundry.utils.deepClone(await getOrInitSpiritLancerState(actor));
  if ((state.spiritCurrent ?? 0) < amount) {
    ui?.notifications?.warn(`${label} requiert ${amount} pt(s) d'Esprit (actuel : ${state.spiritCurrent ?? 0}/${state.spiritMax}).`);
    return false;
  }
  state.spiritCurrent = Math.max(0, state.spiritCurrent - amount);
  await actor.setFlag(MODULE_ID, SL_FLAG_KEY, state);
  await syncSpiritItemUses(actor, state);
  return true;
}

/**
 * Déclenche Heal Boost ou Attack Boost (Action Bonus, coûte 4 pts d'Esprit, dure 3 tours).
 */
export async function triggerBoost(actor, type) {
  const state = await getOrInitSpiritLancerState(actor);
  const level = getActorSpiritLancerLevel(actor);
  const prog = getSpiritLancerProgression(level);
  const wisMod = getWisMod(actor);

  const res = computeTriggerBoost(state, type, { cost: BOOST_COST, duration: BOOST_DURATION_TURNS });
  if (!res.ok) {
    ui?.notifications?.warn(res.reason);
    return null;
  }

  await actor.setFlag(MODULE_ID, SL_FLAG_KEY, res.nextState);
  await syncSpiritItemUses(actor, res.nextState);

  if (type === "heal") {
    const isSanctuaire = res.nextState.selectedPath === "sanctuaire";
    const healFormula = isSanctuaire ? `${prog.spiritDie} + ${prog.spiritDie} + @wis` : `${prog.spiritDie} + @wis`;
    const roll = await new Roll(healFormula, { wis: Math.max(1, wisMod) }).evaluate();
    const healVal = Math.max(1, roll.total);

    // Applique automatiquement le soin au Lance-Esprit + aux alliés ciblés
    const healedActors = new Map([[actor.id, actor]]);
    for (const t of game.user?.targets ?? []) {
      if (t?.actor) healedActors.set(t.actor.id, t.actor);
    }
    const healNotes = [];
    for (const a of healedActors.values()) {
      const hRes = await applyHealingToActor(a, healVal);
      if (hRes.applied) {
        healNotes.push(`💚 <strong>${foundry.utils.escapeHTML(a.name)}</strong> : +${hRes.healed} PV (${hRes.hpAfter}/${hRes.effMax})`);
      }
    }
    const healAppliedHtml = healNotes.length ? `<p><small>${healNotes.join(" • ")}</small></p>` : "";

    await applyTimedEffect(actor, {
      flagTag: "spirit-boost",
      name: `Heal Boost (${prog.spiritDie} + SAG / tour)`,
      img: "icons/magic/life/cross-area-circle-green-white.webp",
      changes: [],
      rounds: BOOST_DURATION_TURNS
    });

    const purgeNote = prog.canPurgeCondition
      ? `<p><small>✨ <strong>Purification (niv. 9+) :</strong> retire 1 altération d'état (Empoisonné, Effrayé, Charmé, Aveuglé ou Assourdi) aux alliés dans l'aura.</small></p>`
      : "";
    const sanctNote = isSanctuaire
      ? `<p><small>🛡️ <strong>Voie du Sanctuaire :</strong> dé de soin doublé + l'excédent est converti en <strong>PV temporaires</strong> !</small></p>`
      : "";

    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      content: `
        <div class="sl-chat-card is-heal">
          <h3>💚 HEAL BOOST — ${actor.name}</h3>
          <p>Vague de soin instantanée (15 ft + autour de l'Orbe) : <strong>+${healVal} PV</strong> (${healFormula.replace("@wis", String(Math.max(1, wisMod)))}).</p>
          ${healAppliedHtml}
          <p><small>Régénération continue pendant <strong>${BOOST_DURATION_TURNS} tours</strong> en début de tour • Esprit restant : <strong>${res.nextState.spiritCurrent}/${res.nextState.spiritMax}</strong>.</small></p>
          ${sanctNote}${purgeNote}
        </div>
      `
    });
  } else {
    const isAssaut = res.nextState.selectedPath === "assaut";
    const bonusFormula = isAssaut && level >= 6 ? `+${prog.spiritDie}[radiant] + 2` : `+${prog.spiritDie}[radiant]`;
    const changes = [
      { key: "system.bonuses.mwak.damage", type: "add", value: bonusFormula },
      { key: "system.bonuses.rwak.damage", type: "add", value: bonusFormula }
    ];
    if (isAssaut) {
      changes.push({ key: "system.attributes.movement.walk", type: "add", value: "10" });
    }

    await applyTimedEffect(actor, {
      flagTag: "spirit-boost",
      name: `Attack Boost (+${prog.spiritDie} Radiant${isAssaut ? ", +10 ft" : ""})`,
      img: "icons/magic/light/beams-rays-orange-purple-large.webp",
      changes,
      rounds: BOOST_DURATION_TURNS
    });

    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      content: `
        <div class="sl-chat-card is-attack">
          <h3>⚡ ATTACK BOOST — ${actor.name}</h3>
          <p>Aura offensive (15 ft + autour de l'Orbe) pendant <strong>${BOOST_DURATION_TURNS} tours</strong> : <strong>+${prog.spiritDie} dégâts Radiants</strong> sur chaque attaque d'arme${isAssaut ? " + <strong>+10 ft de vitesse</strong> (Voie de l'Assaut)" : ""} !</p>
          <p><small>Respect strict de la bounded accuracy (aucun bonus plat au toucher) • Esprit restant : <strong>${res.nextState.spiritCurrent}/${res.nextState.spiritMax}</strong>.</small></p>
        </div>
      `
    });
  }

  return res.nextState;
}

/**
 * Rappelle l'Orbe Spirituelle (supprime le MeasuredTemplate au sol ou l'Active Effect sur la cible).
 */
export async function recallOrb(actor, { silent = false } = {}) {
  const state = foundry.utils.deepClone(await getOrInitSpiritLancerState(actor));
  const prevOrb = state.orbState ?? { mode: "none" };

  if (prevOrb.templateId && canvas?.scene) {
    try {
      const tpl = canvas.scene.templates?.get(prevOrb.templateId);
      if (tpl) await canvas.scene.deleteEmbeddedDocuments("MeasuredTemplate", [prevOrb.templateId]);
    } catch { /* ignore */ }
  }

  if (prevOrb.targetUuid) {
    try {
      const doc = await fromUuid(prevOrb.targetUuid);
      const targetActor = doc?.actor ?? doc;
      if (targetActor?.isOwner) {
        await removeTaggedEffect(targetActor, "spirit-orb-weakpoint");
      }
    } catch { /* ignore */ }
  }

  state.orbState = {
    mode: "none",
    targetUuid: null,
    targetName: null,
    templateId: null,
    pulsesUsedThisRound: 0,
    maxPulsesPerRound: state.orbState?.maxPulsesPerRound ?? 2
  };
  await actor.setFlag(MODULE_ID, SL_FLAG_KEY, state);

  if (!silent && prevOrb.mode !== "none") {
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      content: `<p>🔮 <strong>${actor.name}</strong> rappelle son <strong>Orbe Spirituelle</strong> dans sa lance.</p>`
    });
  }
  return state;
}

/**
 * Déploie l'Orbe Spirituelle au sol : crée un MeasuredTemplate circulaire lumineux de 10 ft (15 ft Voie du Sanctuaire niv. 6+).
 */
export async function deployGroundOrb(actor) {
  if (!canvas?.scene) {
    ui?.notifications?.warn("Aucune scène active pour déployer l'Orbe Spirituelle.");
    return null;
  }

  const state = await recallOrb(actor, { silent: true });
  const level = getActorSpiritLancerLevel(actor);
  const prog = getSpiritLancerProgression(level);
  const radiusFt = (state.selectedPath === "sanctuaire" && level >= 6) ? 15 : 10;

  const casterTok = getPrimaryToken(actor);
  const targetTok = game.user?.targets?.first() ?? null;
  const originX = targetTok ? targetTok.center.x : (casterTok ? casterTok.center.x : 400);
  const originY = targetTok ? targetTok.center.y : (casterTok ? casterTok.center.y : 400);

  let templateId = null;
  try {
    const [created] = await canvas.scene.createEmbeddedDocuments("MeasuredTemplate", [{
      t: "circle",
      user: game.user.id,
      x: originX,
      y: originY,
      direction: 0,
      distance: radiusFt,
      borderColor: "#0ea5e9",
      fillColor: "#38bdf8",
      flags: { [MODULE_ID]: { spiritOrbOwnerId: actor.id } }
    }]);
    templateId = created?.id ?? null;
  } catch (err) {
    console.warn(`${MODULE_ID} | Impossible de créer le MeasuredTemplate de l'Orbe :`, err);
  }

  const next = foundry.utils.deepClone(state);
  next.orbState = {
    mode: "ground",
    targetUuid: null,
    targetName: null,
    templateId,
    pulsesUsedThisRound: 0,
    maxPulsesPerRound: next.orbState?.maxPulsesPerRound ?? prog.maxPulsesPerRound
  };
  await actor.setFlag(MODULE_ID, SL_FLAG_KEY, next);

  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `
      <div class="sl-chat-card is-orb">
        <h3>🔮 Orbe Spirituelle — Zone de Soin (${radiusFt} ft)</h3>
        <p><strong>${actor.name}</strong> ancre son Orbe au sol (rayon <strong>${radiusFt} ft</strong>). Les alliés qui débutent ou terminent leur tour dans la zone récupèrent <strong>${prog.spiritDie} + ${Math.max(1, getWisMod(actor))} PV</strong> (ou PV temporaires si pleins).</p>
      </div>
    `
  });

  return next;
}

/**
 * Attache l'Orbe Spirituelle sur un ennemi ciblé :
 * - Pose l'Active Effect "Point Faible Révélé"
 * - Révèle immédiatement ses Résistances / Immunités / Vulnérabilités dans le chat
 * - Permet les pulsations de soin au contact (plafonnées par round)
 */
export async function attachOrbToTarget(actor, targetToken = null) {
  const target = targetToken ?? game.user?.targets?.first() ?? null;
  if (!target?.actor) {
    ui?.notifications?.warn("Ciblez un ennemi avant d'attacher l'Orbe Spirituelle !");
    return null;
  }

  const state = await recallOrb(actor, { silent: true });
  const level = getActorSpiritLancerLevel(actor);
  const prog = getSpiritLancerProgression(level);
  const isRevelateur = state.selectedPath === "revelateur";

  if (target.actor.isOwner) {
    await applyTimedEffect(target.actor, {
      flagTag: "spirit-orb-weakpoint",
      name: `Orbe Spirituelle — Point Faible (${actor.name})`,
      img: "icons/magic/perception/eye-ringed-glow-angry-teal.webp",
      changes: [],
      rounds: 10
    });
  }

  const next = foundry.utils.deepClone(state);
  next.orbState = {
    mode: "target",
    targetUuid: target.document?.uuid ?? target.actor.uuid,
    targetName: target.name,
    templateId: null,
    pulsesUsedThisRound: 0,
    maxPulsesPerRound: next.orbState?.maxPulsesPerRound ?? prog.maxPulsesPerRound
  };
  await actor.setFlag(MODULE_ID, SL_FLAG_KEY, next);

  // Révélation des résistances / vulnérabilités / immunités
  const traits = target.actor.system?.traits ?? {};
  const fmtTrait = (t) => {
    const arr = Array.from(t?.value ?? []);
    if (t?.custom) arr.push(t.custom);
    return arr.length ? arr.join(", ") : "Aucune";
  };

  const failleParts = ["+1d4 Radiant (1×/round)"];
  if (level >= 5) failleParts.push("relance des 1 aux dégâts");
  if (level >= 11) failleParts.push("Crit 19–20");

  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `
      <div class="sl-chat-card is-orb">
        <h3>👁️ Orbe Attachée — Point Faible Révélé : ${foundry.utils.escapeHTML(target.name)}</h3>
        <ul>
          <li><strong>Vulnérabilités :</strong> ${fmtTrait(traits.dv)}</li>
          <li><strong>Résistances :</strong> ${fmtTrait(traits.dr)}${isRevelateur ? " <em>(Voie du Révélateur : 1 résistance ignorée !)</em>" : ""}</li>
          <li><strong>Immunités dégâts :</strong> ${fmtTrait(traits.di)}</li>
          <li><strong>Immunités états :</strong> ${fmtTrait(traits.ci)}</li>
        </ul>
        <p><small>💥 <strong>Faille exposée (Niv. ${level}) :</strong> ${failleParts.join(" + ")}. Chaque touche en mêlée déclenche une <strong>Pulsation de Soin</strong> (max <strong>${next.orbState.maxPulsesPerRound}/round</strong>).</small></p>
      </div>
    `
  });

  return next;
}

/**
 * Déclenche une pulsation de soin de l'Orbe attachée (respecte strictement le plafond par round).
 */
export async function triggerOrbPulse(actor, hitterName = "") {
  const state = await getOrInitSpiritLancerState(actor);
  const res = computeOrbPulse(state);
  if (!res.ok) {
    ui?.notifications?.warn(res.reason);
    return null;
  }

  await actor.setFlag(MODULE_ID, SL_FLAG_KEY, res.nextState);
  const level = getActorSpiritLancerLevel(actor);
  const prog = getSpiritLancerProgression(level);
  const wisMod = Math.max(1, getWisMod(actor));
  const isRevBonus = res.nextState.selectedPath === "revelateur" && level >= 6;
  const formula = isRevBonus ? `${prog.spiritDie} + ${wisMod * 2}` : `${prog.spiritDie} + ${wisMod}`;
  const roll = await new Roll(formula).evaluate();
  const healAmt = Math.max(1, roll.total);
  const selfHeal = await applyHealingToActor(actor, healAmt);
  const healTag = selfHeal.applied
    ? `<p><small>💚 <strong>${foundry.utils.escapeHTML(actor.name)}</strong> : +${selfHeal.healed} PV (${selfHeal.hpAfter}/${selfHeal.effMax})</small></p>`
    : "";

  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `
      <div class="sl-chat-card is-heal">
        <h4>💫 Pulsation de l'Orbe (${res.pulsesUsed}/${res.maxPulses} ce round)</h4>
        <p>${hitterName ? `Déclenchée par <strong>${foundry.utils.escapeHTML(hitterName)}</strong> sur <em>${foundry.utils.escapeHTML(res.nextState.orbState.targetName ?? "la cible")}</em> : ` : ""}les alliés à 10 ft de la cible récupèrent <strong>+${healAmt} PV</strong> (${formula}) !</p>
        ${healTag}
      </div>
    `
  });

  return { nextState: res.nextState, healAmt };
}

/**
 * Réaction Backstep (Esquive reculée de 10 ft sans AoO + bonus CA ; +2 Esprit si l'attaque rate).
 */
export async function triggerBackstep(actor, dodgedHit = false) {
  const state = foundry.utils.deepClone(await getOrInitSpiritLancerState(actor));
  const pb = actor.system?.attributes?.prof ?? 2;
  state.backstepUsedThisRound = true;
  await actor.setFlag(MODULE_ID, SL_FLAG_KEY, state);

  await applyTimedEffect(actor, {
    flagTag: "backstep-ac",
    name: `Backstep (+${pb} CA)`,
    img: "icons/skills/movement/figure-running-gray.webp",
    changes: [{ key: "system.attributes.ac.bonus", type: "add", value: String(pb) }],
    rounds: 1
  });

  let spiritNote = "";
  if (dodgedHit) {
    const added = await addSpirit(actor, 2, "Esquive Backstep réussie");
    spiritNote = ` • <strong>+${added.gained} Esprit</strong> (${added.nextState.spiritCurrent}/${added.nextState.spiritMax}) !`;
  }

  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p>💨 <strong>Backstep (Réaction) — ${actor.name} :</strong> +${pb} CA et recul de <strong>10 ft</strong> sans attaque d'opportunité${spiritNote}</p>`
  });
}

export async function handleSpiritLancerCombatStart(actor) {
  if (!hasSpiritLancerClass(actor)) return;
  const level = getActorSpiritLancerLevel(actor);
  const prog = getSpiritLancerProgression(level);
  const state = foundry.utils.deepClone(await recallOrb(actor, { silent: true }));
  state.spiritCurrent = state.shortRestSpiritReady ? prog.shortRestFloor : 0;
  state.shortRestSpiritReady = false;
  state.activeBoost = null;
  state.boostTurnsRemaining = 0;
  state.airborneThisTurn = false;
  state.backstepUsedThisRound = false;
  await actor.setFlag(MODULE_ID, SL_FLAG_KEY, state);
  await syncSpiritItemUses(actor, state);
  await removeTaggedEffect(actor, "spirit-boost");
  if (state.spiritCurrent > 0) {
    ui?.notifications?.info(`✨ ${actor.name} démarre le combat avec ${state.spiritCurrent} pts d'Esprit (Repos court) !`);
  }
}

export async function handleSpiritLancerCombatEnd(actor) {
  if (!hasSpiritLancerClass(actor)) return;
  const state = foundry.utils.deepClone(await recallOrb(actor, { silent: true }));
  state.spiritCurrent = 0;
  state.activeBoost = null;
  state.boostTurnsRemaining = 0;
  state.airborneThisTurn = false;
  state.backstepUsedThisRound = false;
  await actor.setFlag(MODULE_ID, SL_FLAG_KEY, state);
  await syncSpiritItemUses(actor, state);
  await removeTaggedEffect(actor, "spirit-boost");
  await removeTaggedEffect(actor, "backstep-ac");
}

export async function handleSpiritLancerTurnStart(actor) {
  if (!hasSpiritLancerClass(actor)) return;
  const state = await getOrInitSpiritLancerState(actor);
  const level = getActorSpiritLancerLevel(actor);
  const prog = getSpiritLancerProgression(level);
  const { nextState, triggerHealTick, boostExpired, expiredBoostType } = computeSpiritTurnStart(state);
  await actor.setFlag(MODULE_ID, SL_FLAG_KEY, nextState);

  if (triggerHealTick) {
    const wisMod = Math.max(1, getWisMod(actor));
    const roll = await new Roll(`${prog.spiritDie} + @wis`, { wis: wisMod }).evaluate();
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      content: `<p>💚 <strong>Heal Boost (Début de tour) — ${actor.name} :</strong> les alliés à 15 ft (et autour de l'Orbe) récupèrent <strong>+${Math.max(1, roll.total)} PV</strong> (${prog.spiritDie} + ${wisMod}) !</p>`
    });
  }

  if (boostExpired) {
    await removeTaggedEffect(actor, "spirit-boost");
    ui?.notifications?.info(`✨ ${actor.name} : ${expiredBoostType === "heal" ? "Heal Boost" : "Attack Boost"} terminé.`);
  }
}

export async function handleSpiritLancerRest(actor, isLongRest) {
  if (!hasSpiritLancerClass(actor)) return null;
  const state = foundry.utils.deepClone(await getOrInitSpiritLancerState(actor));
  state.shortRestSpiritReady = true;
  if (isLongRest) {
    await recallOrb(actor, { silent: true });
    state.spiritCurrent = 0;
    state.activeBoost = null;
    state.boostTurnsRemaining = 0;
    await removeTaggedEffect(actor, "spirit-boost");
  }
  await actor.setFlag(MODULE_ID, SL_FLAG_KEY, state);
  await syncSpiritItemUses(actor, state);
  return state;
}

export { SPIRIT_LANCER_PATHS, BOOST_COST, BOOST_DURATION_TURNS };
