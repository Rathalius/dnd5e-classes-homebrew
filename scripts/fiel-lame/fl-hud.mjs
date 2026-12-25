/**
 * HUDs ApplicationV2 séparés pour la classe Fiel-Lame (D&D 5.5 / Devil May Cry) :
 * - FielLameHUD (Note de Style D → SSS, anti-spam, critique, Provocation)
 * - FielLameDTHUD (Jauge de Runes DT cliquable, Activer/Couper DT, SDT, ressource de Voie)
 */

import {
  MODULE_ID,
  FL_FLAG_KEY,
  STYLE_RANKS,
  FIEL_LAME_PATHS,
  VIRTUOSE_STANCES,
  getActorFielLameLevel,
  getOrInitFielLameState,
  syncDevilTriggerItemUses,
  registerStyledAttack,
  triggerTaunt,
  toggleDevilTrigger,
  activateSinDevilTrigger
} from "./fl-state.mjs";
import { getFielLameProgression } from "./fl-engine.mjs";
import { playStyleRankSound } from "./fl-audio.mjs";

const { ApplicationV2, HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;

/**
 * Ouvre une fenêtre permettant au joueur de choisir librement ses Bottes d'arme (Weapon Masteries 5.5)
 * et les enregistre directement dans `actor.system.traits.weaponProf.mastery.value`.
 * @param {Actor} actor
 */
export async function openWeaponMasteryPicker(actor) {
  const level = getActorFielLameLevel(actor);
  const prog = getFielLameProgression(level);
  const maxChoices = prog.weaponMasteries;

  const currentSet = new Set(Array.from(actor.system?.traits?.weaponProf?.mastery?.value ?? []));
  const weaponKeys = Object.keys(CONFIG.DND5E?.weaponIds ?? {}).sort();

  const itemsHtml = weaponKeys.map(key => {
    const label = CONFIG.DND5E?.weaponProficienciesMap?.[key]
      ?? game.i18n?.localize?.(`DND5E.Weapon${key.charAt(0).toUpperCase()}${key.slice(1)}`)
      ?? key;
    const display = label.startsWith("DND5E.") ? key.charAt(0).toUpperCase() + key.slice(1) : label;
    const checked = currentSet.has(key) ? "checked" : "";
    return `
      <label style="display:flex;align-items:center;gap:6px;padding:3px 6px;border:1px solid var(--color-border);border-radius:4px;cursor:pointer;">
        <input type="checkbox" name="mastery" value="${key}" ${checked} />
        <span>${display}</span>
      </label>
    `;
  }).join("");

  const selected = await DialogV2.wait({
    window: { title: `⚔️ Bottes d'arme — Choisissez jusqu'à ${maxChoices} armes (Niv. ${level})` },
    content: `
      <form>
        <p><small>Sélectionnez jusqu'à <strong>${maxChoices} armes</strong> pour activer leurs <em>Bottes d'arme (Weapon Masteries 5.5)</em> sur votre fiche :</small></p>
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;max-height:340px;overflow-y:auto;padding:4px;">
          ${itemsHtml}
        </div>
      </form>
    `,
    buttons: [
      {
        action: "save",
        label: "Valider mes Bottes d'arme",
        icon: "fa-solid fa-check",
        default: true,
        callback: (_e, btn) => {
          const checked = [...btn.form.querySelectorAll('input[name="mastery"]:checked')].map(el => el.value);
          return checked.slice(0, maxChoices);
        }
      },
      { action: "cancel", label: "Annuler" }
    ],
    rejectClose: false
  });

  if (!Array.isArray(selected)) return;
  await actor.update({ "system.traits.weaponProf.mastery.value": selected });
  ui.notifications.info(`⚔️ Bottes d'arme enregistrées (${selected.length}/${maxChoices}) : ${selected.join(", ") || "Aucune"}.`);
}

/**
 * 1) HUD Note de Style (D → SSS)
 */
export class FielLameHUD extends HandlebarsApplicationMixin(ApplicationV2) {
  constructor(actor, options = {}) {
    super(options);
    this.actor = actor;
  }

  static DEFAULT_OPTIONS = {
    id: "fiel-lame-style-hud",
    classes: ["dnd5e-classes-homebrew", "fiel-lame-hud"],
    window: {
      title: "⚔️ Note de Style — Fiel-Lame",
      icon: "fa-solid fa-bolt",
      resizable: true
    },
    position: { width: 390, height: "auto" },
    actions: {
      declareAttack: FielLameHUD.#onDeclareAttack,
      taunt: FielLameHUD.#onTaunt,
      announceStyle: FielLameHUD.#onAnnounceStyle,
      openDTHud: FielLameHUD.#onOpenDTHud,
      pickMasteries: FielLameHUD.#onPickMasteries
    }
  };

  static PARTS = {
    main: { template: `modules/${MODULE_ID}/templates/fiel-lame-style-hud.hbs` }
  };

  get id() {
    return `fiel-lame-style-hud-${this.actor?.id ?? "default"}`;
  }

  get title() {
    return `⚔️ Style — ${this.actor?.name ?? "Fiel-Lame"}`;
  }

  async _prepareContext(_options) {
    const state = await getOrInitFielLameState(this.actor);
    const level = getActorFielLameLevel(this.actor);
    const prog = getFielLameProgression(level);
    const rankInfo = STYLE_RANKS[state.styleRank] ?? STYLE_RANKS[0];
    const pathInfo = FIEL_LAME_PATHS[state.selectedPath] ?? FIEL_LAME_PATHS.none;

    return {
      actorName: this.actor.name,
      level,
      prog,
      state,
      rankInfo,
      pathInfo,
      freeSwapsLabel: prog.freeSwaps === Infinity ? "Illimités" : `${prog.freeSwaps}/tour`
    };
  }

  static async #onDeclareAttack() {
    const state = await getOrInitFielLameState(this.actor);
    const weapons = this.actor.items
      .filter(i => i.type === "weapon")
      .map(w => ({ id: w.id, name: w.name }));

    const optionsHtml = [
      ...weapons.map(w => `<option value="${w.id}">${w.name}${w.id === state.lastWeaponId ? " (⚠️ dernière arme utilisée)" : ""}</option>`),
      `<option value="tech-subclass">Technique Démoniaque / Sous-classe</option>`,
      `<option value="unarmed">Frappe à mains nues / Corps à corps</option>`
    ].join("");

    const critWarning = state.critAdvantageSourceWeaponName
      ? `<p style="color:#f59e0b;margin-bottom:8px;">⚡ <strong>Avantage Post-Critique prêt !</strong> N'utilisez pas <em>${state.critAdvantageSourceWeaponName}</em>.</p>`
      : "";

    const choice = await DialogV2.wait({
      window: { title: "⚔️ Déclarer une attaque stylée" },
      content: `
        <form>
          ${critWarning}
          <div class="form-group">
            <label>Arme / Technique utilisée</label>
            <select name="weaponId">${optionsHtml}</select>
          </div>
          <div class="form-group">
            <label><input type="checkbox" name="isCrit" /> Coup critique !</label>
          </div>
        </form>
      `,
      buttons: [
        {
          action: "go",
          label: "Valider la touche",
          icon: "fa-solid fa-bolt",
          default: true,
          callback: (_e, button) => {
            const form = button.form;
            const select = form.elements.weaponId;
            return {
              weaponId: select.value,
              weaponName: select.options[select.selectedIndex]?.text?.replace(" (⚠️ dernière arme utilisée)", "") ?? select.value,
              isCrit: Boolean(form.elements.isCrit.checked)
            };
          }
        },
        { action: "cancel", label: "Annuler" }
      ],
      rejectClose: false
    });

    if (!choice || choice === "cancel") return;
    await registerStyledAttack(this.actor, choice.weaponId, "weapon", choice.isCrit, choice.weaponName);
    this.render({ force: false });
  }

  static async #onTaunt() {
    const choice = await DialogV2.wait({
      window: { title: "😈 Provocation (Action Bonus)" },
      content: `<p>Combien d'ennemis sont à portée de mêlée ?</p><p><small>⚠️ Accorde l'Avantage à la prochaine attaque ennemie contre vous.</small></p>`,
      buttons: [
        { action: "one", label: "0–1 ennemi (+1 Style)", default: true, callback: () => 1 },
        { action: "many", label: "2+ ennemis (+2 Style)", callback: () => 2 }
      ],
      rejectClose: false
    });
    if (!choice) return;
    await triggerTaunt(this.actor, choice);
    this.render({ force: false });
  }

  static async #onAnnounceStyle() {
    const state = await getOrInitFielLameState(this.actor);
    await playStyleRankSound(state.styleRank);
  }

  static #onOpenDTHud() {
    game.modules.get(MODULE_ID)?.api?.fielLame?.openDTHUD?.(this.actor);
  }

  static async #onPickMasteries() {
    await openWeaponMasteryPicker(this.actor);
  }
}

/**
 * 2) HUD Devil Trigger (DT / SDT + Ressource de Voie)
 */
export class FielLameDTHUD extends HandlebarsApplicationMixin(ApplicationV2) {
  constructor(actor, options = {}) {
    super(options);
    this.actor = actor;
  }

  static DEFAULT_OPTIONS = {
    id: "fiel-lame-dt-hud",
    classes: ["dnd5e-classes-homebrew", "fiel-lame-hud"],
    window: {
      title: "🔥 Devil Trigger — Fiel-Lame",
      icon: "fa-solid fa-fire-flame-curved",
      resizable: true
    },
    position: { width: 390, height: "auto" },
    actions: {
      toggleDT: FielLameDTHUD.#onToggleDT,
      activateSDT: FielLameDTHUD.#onActivateSDT,
      clickRune: FielLameDTHUD.#onClickRune,
      setStance: FielLameDTHUD.#onSetStance,
      adjustResource: FielLameDTHUD.#onAdjustResource,
      readGrimoire: FielLameDTHUD.#onReadGrimoire,
      openStyleHud: FielLameDTHUD.#onOpenStyleHud
    }
  };

  static PARTS = {
    main: { template: `modules/${MODULE_ID}/templates/fiel-lame-dt-hud.hbs` }
  };

  get id() {
    return `fiel-lame-dt-hud-${this.actor?.id ?? "default"}`;
  }

  get title() {
    return `🔥 Devil Trigger — ${this.actor?.name ?? "Fiel-Lame"}`;
  }

  async _prepareContext(_options) {
    const state = await getOrInitFielLameState(this.actor);
    const level = getActorFielLameLevel(this.actor);
    const prog = getFielLameProgression(level);
    const pathInfo = FIEL_LAME_PATHS[state.selectedPath] ?? FIEL_LAME_PATHS.none;

    const runes = [];
    for (let i = 1; i <= state.dtMax; i++) {
      runes.push({ index: i, filled: i <= state.dtCurrent });
    }

    const stances = Object.values(VIRTUOSE_STANCES).map(s => ({
      ...s,
      active: state.activeStance === s.id
    }));

    return {
      actorName: this.actor.name,
      level,
      prog,
      state,
      pathInfo,
      runes,
      stances,
      isVirtuose: state.selectedPath === "virtuose",
      isNeant: state.selectedPath === "neant",
      isCatalyseur: state.selectedPath === "catalyseur",
      isGrimoire: state.selectedPath === "grimoire",
      canToggleDT: state.dtActive || state.dtCurrent >= 3,
      canActivateSDT: prog.hasSdt && state.dtCurrent >= 10 && state.sdtTurnsRemaining === 0
    };
  }

  static async #onToggleDT() {
    await toggleDevilTrigger(this.actor);
    this.render({ force: false });
  }

  static async #onActivateSDT() {
    await activateSinDevilTrigger(this.actor);
    this.render({ force: false });
  }

  static async #onClickRune(_event, target) {
    const idx = Number(target.dataset.runeIndex);
    if (!idx) return;
    const state = foundry.utils.deepClone(await getOrInitFielLameState(this.actor));
    state.dtCurrent = state.dtCurrent === idx ? idx - 1 : idx;
    await this.actor.setFlag(MODULE_ID, FL_FLAG_KEY, state);
    await syncDevilTriggerItemUses(this.actor, state);
    this.render({ force: false });
  }

  static async #onSetStance(_event, target) {
    const stance = target.dataset.stance;
    if (!stance) return;
    const state = foundry.utils.deepClone(await getOrInitFielLameState(this.actor));
    state.activeStance = stance;
    await this.actor.setFlag(MODULE_ID, FL_FLAG_KEY, state);
    this.render({ force: false });
  }

  static async #onAdjustResource(_event, target) {
    const key = target.dataset.key;
    const delta = Number(target.dataset.delta || 0);
    const max = Number(target.dataset.max || 3);
    const state = foundry.utils.deepClone(await getOrInitFielLameState(this.actor));
    state[key] = Math.max(0, Math.min(max, (state[key] ?? 0) + delta));
    await this.actor.setFlag(MODULE_ID, FL_FLAG_KEY, state);
    this.render({ force: false });
  }

  static async #onReadGrimoire() {
    const state = foundry.utils.deepClone(await getOrInitFielLameState(this.actor));
    if (state.dtMax <= 0) return;
    state.dtCurrent = Math.min(state.dtMax, state.dtCurrent + 2);
    state.actedThisTurn = true;
    await this.actor.setFlag(MODULE_ID, FL_FLAG_KEY, state);
    await syncDevilTriggerItemUses(this.actor, state);
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: this.actor }),
      content: `<p>📖 <strong>${this.actor.name}</strong> lit le Grimoire : <strong>+2 Runes de DT</strong> (${state.dtCurrent}/${state.dtMax}).</p>`
    });
    this.render({ force: false });
  }

  static #onOpenStyleHud() {
    game.modules.get(MODULE_ID)?.api?.fielLame?.openHUD?.(this.actor);
  }
}
