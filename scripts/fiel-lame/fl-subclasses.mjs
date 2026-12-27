/**
 * Automatisation complète des 4 Voies du Fiel-Lame & de la Transformation Devil Trigger :
 * - Transformation DT (token aura/scale + effets spécifiques de sous-classe)
 * - Invocations scalées sur le niveau Fiel-Lame (Ombre, Foudre, Cauchemar, Doppelgänger)
 * - Téléportation automatique (Échec et Mat & Pas du Néant)
 * - Catalyseur (MAX-Act, Exceed, Ailes du Catalyseur arme naturelle)
 * - Néant (Concentration visible, Marquage Lames Spectrales, Boost Entaille sous DT, Anneau +3 CA)
 * - Virtuose (4 Stances + feats dynamiques liés, Parade Royale -> charges Libération Royale, Maîtrise Quadruple 2 Stances sous DT)
 * - Grimoire (Lecture du Grimoire, Promotion Démoniaque auto sur familiers sous DT, Checkmate TP)
 */

import {
  MODULE_ID,
  FL_FLAG_KEY,
  getActorFielLameLevel,
  getOrInitFielLameState,
  syncDevilTriggerItemUses,
  syncStyleRankEffect,
  registerStyledAttack
} from "./fl-state.mjs";
import { playStyleRankSound } from "./fl-audio.mjs";

/**
 * Dé de dégâts des Familiers de la Voie du Grimoire selon le niveau de Fiel-Lame (Option A) :
 * Niv. 3–4 : 1d6 | Niv. 5–10 : 1d8 | Niv. 11–16 : 1d10 | Niv. 17–20 : 1d12.
 */
export function getFamiliarDieFaces(level) {
  const lvl = Number(level) || 1;
  if (lvl >= 17) return 12;
  if (lvl >= 11) return 10;
  if (lvl >= 5) return 8;
  return 6;
}

/**
 * Voie du Grimoire (Levier 3) : si un Familier d'Ombre ou de Foudre tombe à 0 PV,
 * le Fiel-Lame perd immédiatement son élan et sa Jauge de Style retombe à D (Dismal).
 */
export async function handleFamiliarDestroyed(familiarActor) {
  const ownerId = familiarActor?.getFlag(MODULE_ID, "summonOwnerId");
  const kind = familiarActor?.getFlag(MODULE_ID, "summonKind");
  if (!ownerId || (kind !== "npcFlOmbre000001" && kind !== "npcFlFoudre00001")) return;

  const owner = game.actors?.get(ownerId);
  if (!owner || !owner.isOwner) return;

  const state = foundry.utils.deepClone(await getOrInitFielLameState(owner));
  const prevRank = state.styleRank ?? 0;
  state.styleRank = 0;
  await owner.setFlag(MODULE_ID, FL_FLAG_KEY, state);
  await syncStyleRankEffect(owner, 0);
  if (prevRank > 0) {
    playStyleRankSound("D");
  }

  if (typeof ChatMessage !== "undefined") {
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: owner }),
      content: `
        <div class="fl-chat-card" style="border-left: 4px solid #64748b; padding-left: 8px;">
          <h4>💀 Familier détruit — ${foundry.utils.escapeHTML(familiarActor.name)} (0 PV)</h4>
          <p><strong>${owner.name}</strong> perd son élan : la Jauge de Style retombe immédiatement au rang <strong>D (Dismal)</strong> !</p>
          <p><small>Dépensez 1 Action + 1 rune DT pour le réinvoquer.</small></p>
        </div>
      `
    });
  }
}

const STANCE_DEFS = {
  trickster: {
    id: "trickster",
    name: "Stance : Faucon",
    img: "icons/skills/movement/feet-winged-boots-glowing-yellow.webp",
    featName: "Téléportation du Faucon (Stance)",
    featDesc: "<p><strong>Action Bonus :</strong> Téléportez-vous jusqu'à <strong>15 ft</strong> vers un espace inoccupé visible sans provoquer d'attaque d'opportunité.</p>",
    changes: [{ key: "system.attributes.movement.walk", type: "add", value: "5" }],
    activities: {
      actFlStcTrkTp001: {
        _id: "actFlStcTrkTp001", type: "utility", name: "Téléportation du Faucon (15 ft)",
        activation: { type: "bonus", value: 1, condition: "" },
        consumption: { targets: [], scaling: { allowed: false } },
        roll: { prompt: false, visible: false, formula: "", name: "" }
      }
    }
  },
  royalguard: {
    id: "royalguard",
    name: "Stance : Garde Royale",
    img: "icons/magic/defensive/shield-barrier-deflect-gold.webp",
    featName: "Parade Royale (Stance)",
    featDesc: "<p><strong>Réaction :</strong> Réduisez les dégâts d'une attaque reçue de <code>1d8 + Mod. CHA</code> (<code>2d8 + Mod. CHA</code> au niv. 14+) et stockez automatiquement <strong>+1 charge</strong> sur <em>Libération Royale</em> (max 3).</p>",
    changes: [],
    activities: {
      actFlStcRygPr001: {
        _id: "actFlStcRygPr001", type: "utility", name: "Parade Royale (+1 charge Libération)",
        activation: { type: "reaction", value: 1, condition: "Lorsque vous subissez des dégâts" },
        consumption: { targets: [], scaling: { allowed: false } },
        roll: { prompt: false, visible: false, formula: "1d8 + @abilities.cha.mod", name: "Réduction Parade Royale" }
      }
    }
  },
  swordmaster: {
    id: "swordmaster",
    name: "Stance : Maître d'Armes",
    img: "icons/skills/melee/blade-tips-double-blue.webp",
    featName: "Enchaînement du Maître (Stance)",
    featDesc: "<p><strong>Passif :</strong> +2 dégâts sur vos attaques de mêlée. <strong>Action Bonus :</strong> Portez une attaque de mêlée stylée infligeant <code>1d8 + Mod. FOR/DEX</code> tranchant (compte comme une arme différente pour le Style ; <code>+1d6</code> Feu sous <em>Devil Trigger</em>).</p>",
    changes: [{ key: "system.bonuses.mwak.damage", type: "add", value: "+2" }],
    activities: {
      actFlStcSwdEn001: {
        _id: "actFlStcSwdEn001", type: "attack", name: "Enchaînement du Maître (1d8 + Mod.)",
        activation: { type: "bonus", value: 1, condition: "" },
        consumption: { targets: [], scaling: { allowed: false } },
        attack: { ability: "", bonus: "", flat: false, type: { value: "melee", classification: "weapon" } },
        damage: { includeBase: false, parts: [{ number: 1, denomination: 8, bonus: "@mod", types: ["slashing"], custom: { enabled: false, formula: "" } }] },
        range: { value: "5", units: "ft" },
        target: { affects: { count: "1", type: "creatures" } }
      }
    }
  },
  gunslinger: {
    id: "gunslinger",
    name: "Stance : Flingueur",
    img: "icons/magic/lightning/bolt-forked-blue-yellow.webp",
    featName: "Tir Ricochet (Stance)",
    featDesc: "<p>Vos attaques à distance n'ont pas de Désavantage à 5 ft. <strong>Action Bonus :</strong> Faites ricocher un tir sur une 2e cible à 15 ft (<code>1d6 + Mod. DEX</code> perforant).</p>",
    changes: [],
    activities: {
      actFlStcGunRc001: {
        _id: "actFlStcGunRc001", type: "attack", name: "Tir Ricochet (2e cible 15 ft)",
        activation: { type: "bonus", value: 1, condition: "" },
        consumption: { targets: [], scaling: { allowed: false } },
        attack: { ability: "dex", bonus: "", flat: false, type: { value: "ranged", classification: "weapon" } },
        damage: { includeBase: false, parts: [{ number: 1, denomination: 6, bonus: "@abilities.dex.mod", types: ["piercing"], custom: { enabled: false, formula: "" } }] },
        range: { value: "30", units: "ft" },
        target: { affects: { count: "1", type: "creatures" } }
      }
    }
  }
};

export const DT_PATH_COLORS = Object.freeze({
  none: "#dc2626",       // Rouge (niv. 1-2)
  virtuose: "#dc2626",   // Rouge (Dante)
  neant: "#2563eb",      // Bleu (Vergil)
  grimoire: "#9333ea",   // Violet (V)
  catalyseur: "#06b6d4"  // Cyan (Nero)
});

/**
 * Consomme `amount` runes de DT et synchronise les charges sur la fiche.
 * @returns {Promise<boolean>}
 */
export async function consumeDtRunes(actor, amount, label = "Capacité DT") {
  const state = foundry.utils.deepClone(await getOrInitFielLameState(actor));
  if ((state.dtCurrent ?? 0) < amount) {
    ui.notifications.warn(`${label} requiert ${amount} rune(s) de DT (actuel : ${state.dtCurrent ?? 0}/${state.dtMax}).`);
    return false;
  }
  state.dtCurrent = Math.max(0, state.dtCurrent - amount);
  await actor.setFlag(MODULE_ID, FL_FLAG_KEY, state);
  await syncDevilTriggerItemUses(actor, state);
  return true;
}

function getPrimaryToken(actor) {
  return actor?.getActiveTokens?.()?.[0] ?? canvas.tokens?.controlled?.find(t => t.actor?.id === actor?.id) ?? null;
}

const FEATURE_NAME_FALLBACKS = Object.freeze({
  "neant-concentration": /concentration/i,
  "catalyseur-exceed": /exceed|surcharge/i,
  "virtuose-liberation": /lib[eé]ration royale/i
});

/**
 * Synchronise les charges visibles d'un item de classe (Exceed, Concentration, Libération Royale).
 */
export async function syncFeatureUses(actor, identifier, currentValue) {
  if (!actor?.isOwner) return;
  const fallbackRx = FEATURE_NAME_FALLBACKS[identifier];
  const item = actor.items?.find(
    i => i.type === "feat" && (i.system?.identifier === identifier || (fallbackRx && fallbackRx.test(i.name ?? "")))
  );
  if (!item) return;
  const max = Number(item.system?.uses?.max) || 3;
  const spent = Math.max(0, max - Math.min(max, Math.max(0, currentValue)));
  if ((item.system?.uses?.spent ?? 0) !== spent) {
    await item.update({ "system.uses.spent": spent });
  }
}

/**
 * Transformation Devil Trigger (Token + Effets de sous-classe : Ailes, Promotion Démoniaque, Maîtrise Quadruple).
 */
export async function onDevilTriggerTransform(actor, isActive) {
  if (!actor?.isOwner) return;
  const state = foundry.utils.deepClone(await getOrInitFielLameState(actor));
  const level = getActorFielLameLevel(actor);
  const token = getPrimaryToken(actor);

  // 1) Transformation visuelle du Token (léger scale ×1.12 ; les éclairs animés sont gérés par fl-vfx.mjs)
  if (token?.document) {
    if (isActive) {
      if (!state.preTransformToken) {
        state.preTransformToken = {
          scaleX: token.document.texture.scaleX ?? 1,
          scaleY: token.document.texture.scaleY ?? 1
        };
        await actor.setFlag(MODULE_ID, FL_FLAG_KEY, state);
      }
      await token.document.update({
        "texture.scaleX": (state.preTransformToken.scaleX || 1) * 1.12,
        "texture.scaleY": (state.preTransformToken.scaleY || 1) * 1.12
      });
    } else if (state.preTransformToken) {
      const prev = state.preTransformToken;
      state.preTransformToken = null;
      await actor.setFlag(MODULE_ID, FL_FLAG_KEY, state);
      await token.document.update({
        "texture.scaleX": prev.scaleX,
        "texture.scaleY": prev.scaleY
      });
    }
  }

  // 2) Catalyseur Niv. 14+ : Arme naturelle "Bras Spectraux (Ailes du Catalyseur)" + Vol 30 ft
  if (state.selectedPath === "catalyseur" && level >= 14) {
    const existingWeapon = actor.items.find(i => i.getFlag(MODULE_ID, "flNaturalWeapon") === "catalyseur-ailes");
    if (isActive && !existingWeapon) {
      await actor.createEmbeddedDocuments("Item", [{
        name: "Bras Spectraux (Ailes du Catalyseur)",
        type: "weapon",
        img: "icons/skills/movement/feet-winged-boots-glowing-yellow.webp",
        flags: { [MODULE_ID]: { flNaturalWeapon: "catalyseur-ailes" } },
        system: {
          description: { value: "<p>Arme naturelle accordée pendant le <strong>Devil Trigger</strong> (Ailes du Catalyseur). Compte comme une arme différente pour la Jauge de Style !</p>" },
          type: { value: "natural", baseItem: "" },
          equipped: true,
          proficient: 1,
          activities: {
            actFlCatNatWpn01: {
              _id: "actFlCatNatWpn01",
              type: "attack",
              name: "Griffe Spectrale",
              activation: { type: "action", value: 1, condition: "" },
              attack: { ability: "cha", bonus: "", flat: false, type: { value: "melee", classification: "weapon" } },
              damage: { includeBase: false, parts: [{ number: 1, denomination: 10, bonus: "@abilities.cha.mod", types: ["force"], custom: { enabled: false, formula: "" } }] },
              range: { value: "10", units: "ft" },
              target: { affects: { count: "1", type: "creatures" } }
            }
          }
        }
      }]);
      await actor.createEmbeddedDocuments("ActiveEffect", [{
        _id: foundry.utils.randomID(),
        name: "Ailes du Catalyseur (Vol 30 ft)",
        img: "icons/skills/movement/feet-winged-boots-glowing-yellow.webp",
        type: "base",
        statuses: [],
        system: { changes: [{ key: "system.attributes.movement.fly", type: "upgrade", value: "30" }] },
        flags: { [MODULE_ID]: { flEffectTag: "catalyseur-ailes-fly" } }
      }]);
    } else if (!isActive) {
      if (existingWeapon) await actor.deleteEmbeddedDocuments("Item", [existingWeapon.id]);
      const flyIds = actor.effects.filter(e => e.getFlag(MODULE_ID, "flEffectTag") === "catalyseur-ailes-fly").map(e => e.id);
      if (flyIds.length) await actor.deleteEmbeddedDocuments("ActiveEffect", flyIds);
    }
  }

  // 3) Grimoire Niv. 3+ : Renforcement DT automatique sur les familiers (+1d4 & +10 ft dès niv. 3 ; +1d6 & Autonome dès niv. 10)
  if (state.selectedPath === "grimoire" && level >= 3) {
    await syncGrimoirePromotionOnSummons(actor, isActive);
  }

  // 4) Virtuose Niv. 14+ : à la fin du DT, ramène à 1 seule Stance active
  if (state.selectedPath === "virtuose" && !isActive && Array.isArray(state.activeStances) && state.activeStances.length > 1) {
    await activateVirtuoseStance(actor, state.activeStances[state.activeStances.length - 1], true);
  }
}

/**
 * Applique ou retire l'Active Effect "Promotion Démoniaque" sur les familiers du Fiel-Lame sur la scène.
 */
export async function syncGrimoirePromotionOnSummons(ownerActor, dtActive) {
  if (!canvas.scene) return;
  const tokens = canvas.tokens?.placeables ?? [];
  for (const tok of tokens) {
    const a = tok.actor;
    if (!a || !a.isOwner) continue;
    const summonOwner = a.getFlag(MODULE_ID, "summonOwnerId");
    const summonKind = a.getFlag(MODULE_ID, "summonKind");
    if (summonOwner !== ownerActor.id) continue;
    if (summonKind !== "npcFlOmbre000001" && summonKind !== "npcFlFoudre00001") continue;

    const existingIds = a.effects.filter(e => e.getFlag(MODULE_ID, "flEffectTag") === "promotion-demoniaque").map(e => e.id);
    if (dtActive && existingIds.length === 0) {
      const ownerLevel = getActorFielLameLevel(ownerActor);
      const promoType = summonKind === "npcFlOmbre000001" ? "necrotic" : "lightning";
      const dieFormula = ownerLevel >= 10 ? `+1d6[${promoType}]` : `+1d4[${promoType}]`;
      const effName = ownerLevel >= 10
        ? "Promotion Démoniaque (+1d6, +10 ft & Autonome)"
        : "Lien Démoniaque DT (+1d4 & +10 ft)";
      await a.createEmbeddedDocuments("ActiveEffect", [{
        _id: foundry.utils.randomID(),
        name: effName,
        img: "icons/magic/defensive/barrier-shield-dome-blue-purple.webp",
        type: "base",
        statuses: [],
        system: {
          changes: [
            { key: "system.attributes.movement.walk", type: "add", value: "10" },
            { key: "system.bonuses.msak.damage", type: "add", value: dieFormula },
            { key: "system.bonuses.rsak.damage", type: "add", value: dieFormula }
          ]
        },
        flags: { [MODULE_ID]: { flEffectTag: "promotion-demoniaque" } }
      }]);
    } else if (!dtActive && existingIds.length > 0) {
      await a.deleteEmbeddedDocuments("ActiveEffect", existingIds);
    }
  }
}

/**
 * Grimoire Niv. 10+ (Promotion Démoniaque) : au début de chaque tour du Fiel-Lame sous DT,
 * chaque Familier d'Ombre / de Foudre vivant sur la scène porte automatiquement 1 attaque autonome
 * (+1d6 dégâts bonus inclus, ne réduit jamais une cible en dessous de 1 PV, fait monter le Style).
 */
export async function triggerGrimoireAutoAttacks(ownerActor) {
  if (!canvas.scene) return;
  const level = getActorFielLameLevel(ownerActor);
  if (level < 10) return;

  const gridSize = canvas.grid?.size ?? 100;
  const gridDist = canvas.dimensions?.distance ?? 5;
  const chaMod = ownerActor.system?.abilities?.cha?.mod ?? 3;
  const pb = ownerActor.system?.attributes?.prof ?? Math.ceil(level / 4) + 1;
  const atkBonus = chaMod + pb;

  const tokens = canvas.tokens?.placeables ?? [];
  const familiars = tokens.filter(t => {
    const a = t.actor;
    if (!a || (a.system?.attributes?.hp?.value ?? 0) <= 0) return false;
    const kind = a.getFlag(MODULE_ID, "summonKind");
    return a.getFlag(MODULE_ID, "summonOwnerId") === ownerActor.id &&
      (kind === "npcFlOmbre000001" || kind === "npcFlFoudre00001");
  });
  if (!familiars.length) return;

  const hostiles = tokens.filter(t =>
    t.document?.disposition === CONST.TOKEN_DISPOSITIONS.HOSTILE &&
    (t.actor?.system?.attributes?.hp?.value ?? 0) > 0
  );

  for (const famTok of familiars) {
    const famActor = famTok.actor;
    const kind = famActor.getFlag(MODULE_ID, "summonKind");
    const isShadow = kind === "npcFlOmbre000001";
    const maxRangeFt = isShadow ? 10 : 60;

    // Priorité à une cible déjà ciblée à portée, sinon l'ennemi hostile le plus proche à portée
    const distFt = (t) => Math.round((Math.hypot(t.center.x - famTok.center.x, t.center.y - famTok.center.y) / gridSize) * gridDist);
    const targeted = Array.from(game.user?.targets ?? []).find(t =>
      (t.actor?.system?.attributes?.hp?.value ?? 0) > 0 && distFt(t) <= maxRangeFt
    );
    const nearest = hostiles
      .map(t => ({ t, d: distFt(t) }))
      .filter(x => x.d <= maxRangeFt)
      .sort((a, b) => a.d - b.d)[0]?.t ?? null;

    const target = targeted ?? nearest;
    if (!target) {
      await ChatMessage.create({
        speaker: ChatMessage.getSpeaker({ actor: famActor }),
        content: `<p>⚡ <strong>Promotion Démoniaque — ${famActor.name} :</strong> aucune cible hostile à portée (${maxRangeFt} ft).</p>`
      });
      continue;
    }

    const atkRoll = await new Roll("1d20 + @atk", { atk: atkBonus }).evaluate();
    const d20 = atkRoll.dice?.[0]?.total ?? 10;
    const isCrit = d20 === 20;
    const isFumble = d20 === 1;
    const targetAc = target.actor?.system?.attributes?.ac?.value ?? 10;
    const isHit = isCrit || (!isFumble && atkRoll.total >= targetAc);

    let dmgText = "<em>Raté</em>";
    if (isHit) {
      const faces = getFamiliarDieFaces(level);
      const formula = isCrit ? `2d${faces} + 2d6 + @cha` : `1d${faces} + 1d6 + @cha`;
      const dmgRoll = await new Roll(formula, { cha: chaMod }).evaluate();
      const dmg = Math.max(1, dmgRoll.total);
      const dmgType = isShadow ? "tranchants/nécrotiques" : "foudre";

      // Règle Voie du Grimoire : les familiers ne peuvent jamais réduire une cible sous 1 PV
      const hp = target.actor?.system?.attributes?.hp;
      let hpNote = "";
      if (hp && target.actor.isOwner) {
        const nextHp = hp.value > 1 ? Math.max(1, hp.value - dmg) : hp.value;
        if (nextHp !== hp.value) {
          await target.actor.update({ "system.attributes.hp.value": nextHp });
        }
        hpNote = nextHp === 1 ? " (cible maintenue à <strong>1 PV</strong> — prête pour <em>Échec et Mat</em> !)" : ` (${hp.value} → ${nextHp} PV)`;
      }
      dmgText = `<strong>${dmg}</strong> dégâts ${dmgType}${isCrit ? " (CRITIQUE !)" : ""}${hpNote}`;
      await registerStyledAttack(ownerActor, kind, "summon", isCrit, famActor.name);
    }

    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: famActor }),
      content: `
        <div class="fl-chat-card" style="border-left: 4px solid #6b21a8; padding-left: 8px;">
          <h4>⚡ Attaque Autonome (Promotion Démoniaque) — ${famActor.name}</h4>
          <p>Cible : <strong>${target.name}</strong> • Jet d'attaque : <strong>${atkRoll.total}</strong> (vs CA ${targetAc}) → ${dmgText}</p>
        </div>
      `
    });
  }
}

/**
 * Invoque un monstre du compendium `summons`, scale ses PV/CA/CHA sur le niveau Fiel-Lame,
 * et spawne son token amical (disposition: 1) à côté du lanceur.
 */
export async function summonFielLameCreature(actor, npcId) {
  if (!canvas.scene) return ui.notifications.warn("Aucune scène active pour invoquer.");
  const pack = game.packs.get(`${MODULE_ID}.summons`);
  if (!pack) return ui.notifications.error("Compendium d'invocations introuvable.");

  const baseDoc = await pack.getDocument(npcId);
  if (!baseDoc) return ui.notifications.error(`Invocation introuvable : ${npcId}`);

  const level = getActorFielLameLevel(actor);
  const pb = actor.system?.attributes?.prof ?? Math.ceil(level / 4) + 1;
  const chaVal = actor.system?.abilities?.cha?.value ?? 16;

  // Scaling par niveau de Fiel-Lame (Option A : familiers plus fragiles & dégâts scalés)
  const hpTable = {
    npcFlOmbre000001: 5 + 3 * level,
    npcFlFoudre00001: 4 + 2 * level,
    npcFlCauchm00001: 30 + 5 * level,
    npcFlDoppel00001: 20 + 4 * level
  };
  const acTable = {
    npcFlOmbre000001: 12 + pb,
    npcFlFoudre00001: 12 + pb,
    npcFlCauchm00001: 14 + pb,
    npcFlDoppel00001: 13 + pb
  };

  const hpMax = hpTable[npcId] ?? 20 + 4 * level;
  const acFlat = acTable[npcId] ?? 12 + pb;
  const crByPb = { 2: 0, 3: 5, 4: 9, 5: 13, 6: 17 };
  const targetCr = crByPb[pb] ?? 0;
  const isGrimoireFamiliar = npcId === "npcFlOmbre000001" || npcId === "npcFlFoudre00001";
  const famDie = getFamiliarDieFaces(level);

  const actorData = baseDoc.toObject();
  delete actorData._id;
  actorData.name = `${baseDoc.name} (${actor.name})`;
  actorData.system.attributes.hp.value = hpMax;
  actorData.system.attributes.hp.max = hpMax;
  actorData.system.attributes.ac.flat = acFlat;
  actorData.system.abilities.cha.value = chaVal;
  actorData.system.details.cr = targetCr;
  if (isGrimoireFamiliar && Array.isArray(actorData.items)) {
    for (const itm of actorData.items) {
      if (itm.type !== "weapon") continue;
      if (itm.system?.damage?.base) itm.system.damage.base.denomination = famDie;
      const act = itm.system?.activities?.actSumAtk0000001;
      if (act?.damage?.parts?.[0]) act.damage.parts[0].denomination = famDie;
    }
  }
  actorData.flags = foundry.utils.mergeObject(actorData.flags ?? {}, {
    [MODULE_ID]: { summonOwnerId: actor.id, summonKind: npcId }
  });

  const spawnedActor = await Actor.create(actorData);
  const casterToken = getPrimaryToken(actor);
  const grid = canvas.grid?.size ?? 100;
  const x = (casterToken?.x ?? 400) + grid;
  const y = casterToken?.y ?? 400;

  const tokenData = await spawnedActor.getTokenDocument({
    x,
    y,
    disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY,
    actorLink: true
  });
  await canvas.scene.createEmbeddedDocuments("Token", [tokenData.toObject()]);

  // Si Grimoire niv. 3+ et DT déjà actif -> applique le renforcement DT immédiatement !
  const state = await getOrInitFielLameState(actor);
  if (state.dtActive && state.selectedPath === "grimoire" && level >= 3) {
    setTimeout(() => syncGrimoirePromotionOnSummons(actor, true), 250);
  }

  const dieInfo = isGrimoireFamiliar ? `, Dégâts <strong>1d${famDie} + CHA</strong>` : "";
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p>✨ <strong>${actor.name}</strong> invoque <strong>${spawnedActor.name}</strong> (PV <strong>${hpMax}</strong>, CA <strong>${acFlat}</strong>, BM <strong>+${pb}</strong>${dieInfo} — scalé Niv. ${level}).</p>`
  });
}

/**
 * Re-scale automatiquement toutes les invocations existantes d'un Fiel-Lame lorsqu'il monte de niveau
 * ou change de Charisme (PV max, CA, CHA, BM via CR, et dé de dégâts 1d6/1d8/1d10/1d12).
 */
export async function syncOwnedSummonsScaling(ownerActor) {
  if (!ownerActor?.isOwner) return;
  const level = getActorFielLameLevel(ownerActor);
  const pb = ownerActor.system?.attributes?.prof ?? Math.ceil(level / 4) + 1;
  const chaVal = ownerActor.system?.abilities?.cha?.value ?? 16;
  const crByPb = { 2: 0, 3: 5, 4: 9, 5: 13, 6: 17 };
  const targetCr = crByPb[pb] ?? 0;
  const famDie = getFamiliarDieFaces(level);

  const hpTable = {
    npcFlOmbre000001: 5 + 3 * level,
    npcFlFoudre00001: 4 + 2 * level,
    npcFlCauchm00001: 30 + 5 * level,
    npcFlDoppel00001: 20 + 4 * level
  };
  const acTable = {
    npcFlOmbre000001: 12 + pb,
    npcFlFoudre00001: 12 + pb,
    npcFlCauchm00001: 14 + pb,
    npcFlDoppel00001: 13 + pb
  };

  for (const a of game.actors ?? []) {
    if (!a.isOwner || a.getFlag(MODULE_ID, "summonOwnerId") !== ownerActor.id) continue;
    const kind = a.getFlag(MODULE_ID, "summonKind");
    if (!hpTable[kind]) continue;

    const hpMax = hpTable[kind];
    const acFlat = acTable[kind];
    await a.update({
      "system.attributes.hp.max": hpMax,
      "system.attributes.hp.value": Math.min(a.system?.attributes?.hp?.value ?? hpMax, hpMax),
      "system.attributes.ac.flat": acFlat,
      "system.abilities.cha.value": chaVal,
      "system.details.cr": targetCr
    });

    if (kind === "npcFlOmbre000001" || kind === "npcFlFoudre00001") {
      for (const itm of a.items.filter(i => i.type === "weapon")) {
        const curDenom = itm.system?.damage?.base?.denomination;
        if (curDenom !== famDie) {
          await itm.update({
            "system.damage.base.denomination": famDie,
            "system.activities.actSumAtk0000001.damage.parts": [{
              number: 1,
              denomination: famDie,
              bonus: "@abilities.cha.mod",
              types: [kind === "npcFlOmbre000001" ? "slashing" : "lightning"],
              custom: { enabled: false, formula: "" }
            }]
          });
        }
      }
    }
  }
}

/**
 * Téléporte automatiquement le token du Fiel-Lame à 5 ft (case adjacente) de la cible.
 */
export async function teleportAdjacentToTarget(actor, targetToken, maxFeet = 60, { requireSpectralMark = false } = {}) {
  const casterToken = getPrimaryToken(actor);
  if (!casterToken || !targetToken) {
    ui.notifications.warn("Sélectionnez votre token et ciblez un ennemi pour la téléportation.");
    return false;
  }

  if (requireSpectralMark) {
    const marked = targetToken.actor?.effects?.some(e => e.getFlag(MODULE_ID, "flEffectTag") === "spectral-mark");
    if (!marked) {
      ui.notifications.warn(`${targetToken.name} n'est pas marqué par une Lame Spectrale !`);
      return false;
    }
  }

  const gridSize = canvas.grid?.size ?? 100;
  const gridDist = canvas.dimensions?.distance ?? 5;
  const pxDist = Math.hypot(targetToken.center.x - casterToken.center.x, targetToken.center.y - casterToken.center.y);
  const feetDist = Math.round((pxDist / gridSize) * gridDist);

  if (feetDist > maxFeet) {
    ui.notifications.warn(`Cible trop éloignée (${feetDist} ft > portée max ${maxFeet} ft).`);
    return false;
  }

  // Place sur la case adjacente la plus proche en direction du lanceur
  const dx = casterToken.x - targetToken.x;
  const dy = casterToken.y - targetToken.y;
  const stepX = dx === 0 ? 0 : (dx > 0 ? gridSize : -gridSize);
  const stepY = dy === 0 ? 0 : (dy > 0 ? gridSize : -gridSize);

  const destX = targetToken.x + (stepX || gridSize);
  const destY = targetToken.y + stepY;

  await casterToken.document.update({ x: destX, y: destY }, { animate: true });
  return true;
}

/**
 * Catalyseur : Charge Exceed (+1 à +3) + sync des charges sur l'item.
 */
export async function addExceedCharges(actor, amount = 1, sourceLabel = "Surcharge (Action Bonus)") {
  const state = foundry.utils.deepClone(await getOrInitFielLameState(actor));
  const before = state.exceedLevel ?? 0;
  state.exceedLevel = Math.min(3, before + amount);
  await actor.setFlag(MODULE_ID, FL_FLAG_KEY, state);
  await syncFeatureUses(actor, "catalyseur-exceed", state.exceedLevel);
  if (state.exceedLevel > before) {
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      content: `<p>🔥 <strong>${sourceLabel} :</strong> ${actor.name} gagne <strong>+${state.exceedLevel - before} Exceed</strong> (${state.exceedLevel}/3).</p>`
    });
  }
}

/**
 * Catalyseur Niv. 6 : Vérifie MAX-Act sur chaque jet d'attaque (Critique OU touche CA +5).
 */
export async function checkCatalyseurMaxAct(actor, roll, targetToken) {
  const state = await getOrInitFielLameState(actor);
  const level = getActorFielLameLevel(actor);
  if (state.selectedPath !== "catalyseur" || level < 6 || !roll) return;

  const targetAc = targetToken?.actor?.system?.attributes?.ac?.value ?? null;
  const isBeatBy5 = targetAc !== null && roll.total >= targetAc + 5;
  if (roll.isCritical || isBeatBy5) {
    const gain = state.dtActive ? 2 : 1;
    await addExceedCharges(actor, gain, "MAX-Act (Rythme Parfait)");
  }
}

/**
 * Néant : Marque la cible avec "Marqué (Lame Spectrale)" (Active Effect sur la cible si MJ/owner).
 */
export async function markTargetSpectralBlade(actor, targetToken) {
  const targetActor = targetToken?.actor;
  if (!targetActor) return;
  if (targetActor.isOwner) {
    const existing = targetActor.effects.filter(e => e.getFlag(MODULE_ID, "flEffectTag") === "spectral-mark").map(e => e.id);
    if (existing.length) await targetActor.deleteEmbeddedDocuments("ActiveEffect", existing);
    await targetActor.createEmbeddedDocuments("ActiveEffect", [{
      _id: foundry.utils.randomID(),
      name: "Marqué (Lame Spectrale)",
      img: "icons/magic/fire/dagger-rune-enchant-blue-gray.webp",
      type: "base",
      statuses: [],
      system: { changes: [] },
      duration: { value: 10, units: "rounds", expiry: "turnStart" },
      flags: { [MODULE_ID]: { flEffectTag: "spectral-mark", markedBy: actor.id } }
    }]);
  }
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p>🗡️ <strong>${targetToken.name}</strong> est désormais <strong>Marqué (Lame Spectrale)</strong> pour <em>Pas du Néant</em> (60 ft max).</p>`
  });
}

/**
 * Néant Niv. 10 : Anneau de Lames Spectrales (+3 CA pour 1 round).
 */
export async function activateSpectralBladeRing(actor) {
  const existing = actor.effects.filter(e => e.getFlag(MODULE_ID, "flEffectTag") === "spectral-ring").map(e => e.id);
  if (existing.length) await actor.deleteEmbeddedDocuments("ActiveEffect", existing);
  await actor.createEmbeddedDocuments("ActiveEffect", [{
    _id: foundry.utils.randomID(),
    name: "Anneau de Lames Spectrales (+3 CA)",
    img: "icons/magic/defensive/illusion-evasion-echo-purple.webp",
    type: "base",
    statuses: [],
    system: { changes: [{ key: "system.attributes.ac.bonus", type: "add", value: "3" }] },
    duration: { value: 1, units: "rounds", expiry: "turnStart" },
    flags: { [MODULE_ID]: { flEffectTag: "spectral-ring" } }
  }]);
}

/**
 * Virtuose : Active une Stance (Action Bonus), retire la précédente (ou garde 2 Stances sous DT au niv. 14+)
 * et ajoute/retire dynamiquement les feats liés sur la fiche.
 */
export async function activateVirtuoseStance(actor, stanceId, forceSingle = false) {
  const def = STANCE_DEFS[stanceId];
  if (!def || !actor?.isOwner) return;

  const state = foundry.utils.deepClone(await getOrInitFielLameState(actor));
  const level = getActorFielLameLevel(actor);
  const maxStances = (!forceSingle && state.dtActive && level >= 14) ? 2 : 1;

  let stances = Array.isArray(state.activeStances) ? [...state.activeStances] : (state.activeStance ? [state.activeStance] : []);
  stances = stances.filter(s => s !== stanceId);
  stances.push(stanceId);
  if (stances.length > maxStances) stances = stances.slice(stances.length - maxStances);

  state.activeStances = stances;
  state.activeStance = stances[stances.length - 1];
  await actor.setFlag(MODULE_ID, FL_FLAG_KEY, state);

  // Nettoie les effets & feats des stances non actives
  const keepSet = new Set(stances);
  const effToRemove = actor.effects
    .filter(e => {
      const tag = e.getFlag(MODULE_ID, "flStanceId");
      return tag && !keepSet.has(tag);
    })
    .map(e => e.id);
  if (effToRemove.length) await actor.deleteEmbeddedDocuments("ActiveEffect", effToRemove);

  const itemsToRemove = actor.items
    .filter(i => {
      const tag = i.getFlag(MODULE_ID, "flStanceId");
      return tag && !keepSet.has(tag);
    })
    .map(i => i.id);
  if (itemsToRemove.length) await actor.deleteEmbeddedDocuments("Item", itemsToRemove);

  // Ajoute l'effet & le feat lié à la nouvelle stance s'ils ne sont pas déjà présents
  const hasEff = actor.effects.some(e => e.getFlag(MODULE_ID, "flStanceId") === stanceId);
  if (!hasEff) {
    await actor.createEmbeddedDocuments("ActiveEffect", [{
      _id: foundry.utils.randomID(),
      name: def.name,
      img: def.img,
      type: "base",
      statuses: [],
      system: { changes: def.changes },
      flags: { [MODULE_ID]: { flStanceId: stanceId } }
    }]);
  }

  const hasFeat = actor.items.some(i => i.getFlag(MODULE_ID, "flStanceId") === stanceId);
  if (!hasFeat) {
    const acts = foundry.utils.deepClone(def.activities);
    if (stanceId === "royalguard" && level >= 14 && acts.actFlStcRygPr001) {
      acts.actFlStcRygPr001.roll.formula = "2d8 + @abilities.cha.mod";
    }
    await actor.createEmbeddedDocuments("Item", [{
      name: def.featName,
      type: "feat",
      img: def.img,
      flags: { [MODULE_ID]: { flStanceId: stanceId } },
      system: {
        description: { value: def.featDesc, chat: "" },
        requirements: `Voie du Virtuose (${def.name})`,
        type: { value: "class", subtype: "" },
        activities: acts
      }
    }]);
  }

  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p>🎭 <strong>${actor.name}</strong> active <strong>${def.name}</strong>${maxStances === 2 ? ` <em>(Maîtrise Quadruple : ${stances.map(s => STANCE_DEFS[s]?.name).join(" + ")})</em>` : ""}.</p>`
  });
}

/**
 * Virtuose : Parade Royale ajoute automatiquement +1 charge à Libération Royale (max 3).
 */
export async function addRoyalGuardCharge(actor, amount = 1) {
  const state = foundry.utils.deepClone(await getOrInitFielLameState(actor));
  state.royalGuardCharges = Math.min(3, (state.royalGuardCharges ?? 0) + amount);
  await actor.setFlag(MODULE_ID, FL_FLAG_KEY, state);
  await syncFeatureUses(actor, "virtuose-liberation", state.royalGuardCharges);
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p>🛡️ <strong>Parade Royale :</strong> ${actor.name} stocke <strong>+${amount} charge</strong> pour <em>Libération Royale</em> (${state.royalGuardCharges}/3).</p>`
  });
}

/**
 * Grimoire : Soin des Familiers (1 DT, Action Bonus) :
 * Soigne les familiers vivants sur la scène de 1d8 + Mod. CHA PV.
 */
export async function triggerGrimoireFrenzy(actor) {
  const chaMod = actor.system?.abilities?.cha?.mod ?? 0;
  const healRoll = await new Roll("1d8 + @cha", { cha: chaMod }).evaluate();
  const healAmount = Math.max(1, healRoll.total);

  const healedNames = [];
  for (const tok of canvas.tokens?.placeables ?? []) {
    const a = tok.actor;
    if (!a || !a.isOwner) continue;
    if (a.getFlag(MODULE_ID, "summonOwnerId") !== actor.id) continue;
    const kind = a.getFlag(MODULE_ID, "summonKind");
    if (kind !== "npcFlOmbre000001" && kind !== "npcFlFoudre00001") continue;
    const hp = a.system?.attributes?.hp;
    if (!hp || hp.value <= 0) continue;
    const nextHp = Math.min(hp.max, hp.value + healAmount);
    await a.update({ "system.attributes.hp.value": nextHp });
    healedNames.push(`${a.name} (${hp.value} → ${nextHp}/${hp.max} PV)`);
  }

  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `
      <div class="fl-chat-card" style="border-left: 4px solid #9333ea; padding-left: 8px;">
        <h4>📖 Soin des Familiers (1 DT) — ${actor.name}</h4>
        <p><strong>Soin (+${healAmount} PV) :</strong> ${healedNames.length ? healedNames.join(", ") : "Aucun familier vivant sur la scène"}.</p>
      </div>
    `
  });
}

/**
 * Grimoire : Lecture du Grimoire (+2 DT, +3 si un Familier est actif sur la scène).
 * Bloqué si le Devil Trigger / SDT est actuellement actif.
 */
export async function triggerReadGrimoire(actor) {
  const state = foundry.utils.deepClone(await getOrInitFielLameState(actor));
  if (state.dtMax <= 0) return;
  if (state.dtActive || (state.sdtTurnsRemaining ?? 0) > 0) {
    ui.notifications.warn("Impossible de générer des runes DT pendant que le Devil Trigger est actif !");
    return;
  }
  const hasSummonOnScene = (canvas.tokens?.placeables ?? []).some(
    t => t.actor?.getFlag(MODULE_ID, "summonOwnerId") === actor.id
  );
  const gain = hasSummonOnScene ? 3 : 2;
  state.dtCurrent = Math.min(state.dtMax, (state.dtCurrent ?? 0) + gain);
  state.actedThisTurn = true;
  await actor.setFlag(MODULE_ID, FL_FLAG_KEY, state);
  await syncDevilTriggerItemUses(actor, state);
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p>📖 <strong>Lecture du Grimoire :</strong> ${actor.name} génère <strong>+${gain} runes DT</strong> (${state.dtCurrent}/${state.dtMax}).</p>`
  });
}

/**
 * Validation & consommation de 4 runes DT pour les 4 Finishers SSS.
 */
export async function consumeSssFinisher(actor, finisherName, extraCallback = null) {
  const state = foundry.utils.deepClone(await getOrInitFielLameState(actor));
  if (state.styleRank < 6) {
    ui.notifications.warn(`${finisherName} requiert le rang SSS !`);
  }
  const cost = Math.min(4, state.dtCurrent ?? 0);
  state.dtCurrent = Math.max(0, (state.dtCurrent ?? 0) - 4);
  await actor.setFlag(MODULE_ID, FL_FLAG_KEY, state);
  await syncDevilTriggerItemUses(actor, state);
  if (typeof extraCallback === "function") await extraCallback(actor, state);
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p>👑 <strong>FINISHER SSS — ${finisherName}</strong> (-${cost} runes DT, reste ${state.dtCurrent}/${state.dtMax}) !</p>`
  });
}
