/**
 * HUD ApplicationV2 du Haut Sceptre (High Scepter — Dragon's Dogma Online / D&D 5.5) :
 * - Barre dynamique de Jauge Magique + boutons (+1 Épée, +2 Critique/Mirage)
 * - Liste en direct des cibles marquées par Ruin Blade (stacks + bouton individuel ou global [Détoner !])
 * - Boutons de Tissage rapide : Ruin Blade, Ruin Shot, Luminous/Darkness, Mirage Shift, Éclipse
 */

import {
  MODULE_ID,
  HIGH_SCEPTER_PATHS,
  ECLIPSE_COST,
  getActorHighScepterLevel,
  getOrInitHighScepterState,
  addMagick,
  spendMagick,
  applyRuinStack,
  detonateRuinBlades,
  detonateAllRuinBlades,
  triggerMirageShift,
  castEclipse
} from "./hs-state.mjs";
import { getHighScepterProgression } from "./hs-engine.mjs";
import { applyDamageToTargets } from "../ddon-hp-utils.mjs";

const { ApplicationV2, HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;

export class HighScepterHUD extends HandlebarsApplicationMixin(ApplicationV2) {
  constructor(actor, options = {}) {
    super(options);
    this.actor = actor;
  }

  static DEFAULT_OPTIONS = {
    id: "high-scepter-hud",
    classes: ["dnd5e-classes-homebrew", "high-scepter-hud"],
    window: {
      title: "🔮 Haut Sceptre — Jauge Magique & Ruine",
      icon: "fa-solid fa-wand-sparkles",
      resizable: true
    },
    position: { width: 420, height: "auto" },
    actions: {
      addOne: HighScepterHUD.#onAddOne,
      addTwo: HighScepterHUD.#onAddTwo,
      ruinBlade: HighScepterHUD.#onRuinBlade,
      ruinShot: HighScepterHUD.#onRuinShot,
      luminousDarkness: HighScepterHUD.#onLuminousDarkness,
      mirageShift: HighScepterHUD.#onMirageShift,
      castEclipse: HighScepterHUD.#onCastEclipse,
      detonateOne: HighScepterHUD.#onDetonateOne,
      detonateAll: HighScepterHUD.#onDetonateAll
    }
  };

  static PARTS = {
    main: { template: `modules/${MODULE_ID}/templates/high-scepter-hud.hbs` }
  };

  get id() {
    return `high-scepter-hud-${this.actor?.id ?? "default"}`;
  }

  get title() {
    return `🔮 Haut Sceptre — ${this.actor?.name ?? "High Scepter"}`;
  }

  async _prepareContext(_options) {
    const state = await getOrInitHighScepterState(this.actor);
    const level = getActorHighScepterLevel(this.actor);
    const prog = getHighScepterProgression(level);
    const pathInfo = HIGH_SCEPTER_PATHS[state.selectedPath] ?? HIGH_SCEPTER_PATHS.none;

    const magickPct = state.magickMax > 0
      ? Math.round((state.magickCurrent / state.magickMax) * 100)
      : 0;

    const marksList = Object.entries(state.ruinMarks ?? {}).map(([uuid, info]) => ({
      uuid,
      name: info.name,
      stacks: info.stacks,
      maxStacks: state.maxRuinStacks,
      pips: "◆".repeat(info.stacks) + "◇".repeat(Math.max(0, state.maxRuinStacks - info.stacks))
    }));

    return {
      actorName: this.actor.name,
      level,
      prog,
      state,
      pathInfo,
      magickPct,
      marksList,
      hasMarks: marksList.length > 0,
      canRuinBlade: (state.magickCurrent ?? 0) >= 2,
      canRuinShot: (state.magickCurrent ?? 0) >= 1,
      canWave: (state.magickCurrent ?? 0) >= 3,
      canEclipse: prog.hasEclipse && (state.magickCurrent ?? 0) >= ECLIPSE_COST && !state.eclipseState?.active,
      eclipseActive: Boolean(state.eclipseState?.active),
      eclipseLocked: Boolean(state.eclipseState?.lockedGeneration)
    };
  }

  static async #onAddOne() {
    await addMagick(this.actor, 1, "Coup d'épée");
    this.render({ force: false });
  }

  static async #onAddTwo() {
    await addMagick(this.actor, 2, "Critique / Glissement Mirage");
    this.render({ force: false });
  }

  static async #onRuinBlade() {
    await applyRuinStack(this.actor);
    this.render({ force: false });
  }

  static async #onRuinShot() {
    const paid = await spendMagick(this.actor, 1, "Tir de Ruine");
    if (!paid) return;
    const prog = getHighScepterProgression(getActorHighScepterLevel(this.actor));
    const intMod = this.actor.system?.abilities?.int?.mod ?? 0;
    const roll = await new Roll(`${prog.ruinDie} + @int`, { int: intMod }).evaluate();
    const hpNote = await applyDamageToTargets(game.user?.targets, roll.total);
    await roll.toMessage({
      speaker: ChatMessage.getSpeaker({ actor: this.actor }),
      flavor: `🌑 <strong>Tir de Ruine (1 Magie — 60 ft)</strong> : dégâts <strong>Nécrotiques (Ténèbres)</strong> !${hpNote}`
    });
    this.render({ force: false });
  }

  static async #onLuminousDarkness() {
    const mode = await DialogV2.wait({
      window: { title: "🌓 Vague Lumineuse / Brume d'Ombre (3 Magie)" },
      content: `<p>Choisissez l'élément à tisser (zone 15 ft, JS CON DD Intelligence) :</p>`,
      buttons: [
        { action: "radiant", label: "☀️ Vague Lumineuse (Radiant + Aveugle)", default: true, callback: () => "radiant" },
        { action: "necrotic", label: "🌑 Brume d'Ombre (Nécrotique + Ralentit)", callback: () => "necrotic" }
      ],
      rejectClose: false
    });
    if (!mode) return;
    const paid = await spendMagick(this.actor, 3, mode === "radiant" ? "Vague Lumineuse" : "Brume d'Ombre");
    if (!paid) return;
    const roll = await new Roll("3d8 + @int", { int: this.actor.system?.abilities?.int?.mod ?? 0 }).evaluate();
    const dc = 8 + (this.actor.system?.attributes?.prof ?? 2) + (this.actor.system?.abilities?.int?.mod ?? 0);
    const hpNote = await applyDamageToTargets(game.user?.targets, roll.total);
    await roll.toMessage({
      speaker: ChatMessage.getSpeaker({ actor: this.actor }),
      flavor: mode === "radiant"
        ? `☀️ <strong>Vague Lumineuse (3 Magie — 15 ft, JS CON DD ${dc})</strong> : dégâts <strong>Radiants (Lumière)</strong> + Aveuglé 1 round sur échec !${hpNote}`
        : `🌑 <strong>Brume d'Ombre (3 Magie — 15 ft, JS CON DD ${dc})</strong> : dégâts <strong>Nécrotiques (Ténèbres)</strong> + vitesse divisée par 2 sur échec !${hpNote}`
    });
    this.render({ force: false });
  }

  static async #onMirageShift() {
    const dodged = await DialogV2.wait({
      window: { title: "✨ Glissement Mirage (Réaction)" },
      content: `<p>L'attaque ennemie a-t-elle <strong>raté</strong> grâce à votre Glissement Mirage ?</p>`,
      buttons: [
        { action: "yes", label: "Oui — Esquive Parfaite (+2 Magie)", icon: "fa-solid fa-sparkles", default: true, callback: () => true },
        { action: "no", label: "Non — Téléportation simple (+0 Magie)", callback: () => false }
      ],
      rejectClose: false
    });
    if (dodged === null || dodged === undefined) return;
    await triggerMirageShift(this.actor, Boolean(dodged));
    this.render({ force: false });
  }

  static async #onCastEclipse() {
    await castEclipse(this.actor);
    this.render({ force: false });
  }

  static async #onDetonateOne(_event, target) {
    const uuid = target.dataset.uuid;
    if (!uuid) return;
    await detonateRuinBlades(this.actor, uuid);
    this.render({ force: false });
  }

  static async #onDetonateAll() {
    await detonateAllRuinBlades(this.actor);
    this.render({ force: false });
  }
}
