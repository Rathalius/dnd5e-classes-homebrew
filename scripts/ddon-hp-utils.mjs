/**
 * Utilitaires partagés d'application automatique des dégâts et des soins aux PV des tokens/acteurs
 * pour les compétences déclenchées depuis les HUD / Overlays des classes DDON.
 */

/**
 * Applique des dégâts à un acteur (absorbe les PV temporaires en premier, puis réduit `hp.value` jusqu'à 0).
 * @param {Actor} targetActor
 * @param {number} amount
 */
export async function applyDamageToActor(targetActor, amount) {
  const dmg = Math.max(0, Math.floor(Number(amount) || 0));
  if (!targetActor || dmg <= 0) return { applied: false, reason: "no-damage" };
  if (!targetActor.isOwner) return { applied: false, reason: "no-permission" };

  const hp = targetActor.system?.attributes?.hp;
  if (!hp) return { applied: false, reason: "no-hp" };

  const curTemp = Math.max(0, Number(hp.temp) || 0);
  const curVal = Math.max(0, Number(hp.value) || 0);
  const absorbed = Math.min(curTemp, dmg);
  const remDmg = dmg - absorbed;
  const nextTemp = curTemp - absorbed;
  const nextVal = Math.max(0, curVal - remDmg);

  await targetActor.update({
    "system.attributes.hp.temp": nextTemp,
    "system.attributes.hp.value": nextVal
  });

  return {
    applied: true,
    dmg,
    absorbed,
    hpBefore: curVal,
    hpAfter: nextVal,
    tempAfter: nextTemp
  };
}

/**
 * Applique un soin à un acteur (plafonné à `hp.max + hp.tempmax`).
 * @param {Actor} targetActor
 * @param {number} amount
 */
export async function applyHealingToActor(targetActor, amount) {
  const heal = Math.max(0, Math.floor(Number(amount) || 0));
  if (!targetActor || heal <= 0) return { applied: false, reason: "no-heal" };
  if (!targetActor.isOwner) return { applied: false, reason: "no-permission" };

  const hp = targetActor.system?.attributes?.hp;
  if (!hp) return { applied: false, reason: "no-hp" };

  const curVal = Math.max(0, Number(hp.value) || 0);
  const effMax = Math.max(1, (Number(hp.max) || 0) + (Number(hp.tempmax) || 0));
  const nextVal = Math.min(effMax, curVal + heal);
  const actual = Math.max(0, nextVal - curVal);

  if (nextVal !== curVal) {
    await targetActor.update({ "system.attributes.hp.value": nextVal });
  }

  return {
    applied: true,
    healed: actual,
    hpBefore: curVal,
    hpAfter: nextVal,
    effMax
  };
}

/**
 * Applique des dégâts à tous les tokens ciblés (ou une liste explicite) et retourne un résumé HTML.
 * @param {Array<Token|Actor>} targets
 * @param {number} amount
 */
export async function applyDamageToTargets(targets, amount) {
  const list = Array.isArray(targets) ? targets : Array.from(targets ?? []);
  const notes = [];
  for (const t of list) {
    const a = t?.actor ?? t;
    if (!a) continue;
    const res = await applyDamageToActor(a, amount);
    if (res.applied) {
      const name = foundry.utils.escapeHTML(t?.name ?? a.name ?? "Cible");
      notes.push(`❤️ <strong>${name}</strong> : −${res.dmg} PV (${res.hpAfter} PV rest.)`);
    }
  }
  return notes.length ? `<br><small>${notes.join(" • ")}</small>` : "";
}
