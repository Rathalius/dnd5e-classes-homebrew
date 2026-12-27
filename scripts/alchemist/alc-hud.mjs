/**
 * HUD ApplicationV2 de l'Alchimiste (Alchemist — Dragon's Dogma Online / D&D 5.5) :
 * - Sélecteur rapide d'Élément Alchimique (Feu, Foudre, Froid, Acide, Force)
 * - Compteur de Charges Cristallines + Piliers d'Or actifs
 * - Liste en direct des ennemis marqués d'Élixir (badges stacks, alerte Aggro 2+, seuil Choc 3+)
 * - Bouton individuel ou global [ALCHEM BURST !] + boutons rapides (+1 Élixir, Contre, Pilier)
 */

import {
  MODULE_ID,
  ALCHEMIST_PATHS,
  ALCHEM_ELEMENTS,
  getActorAlchemistLevel,
  getOrInitAlchemistState,
  setActiveElement,
  applyElixirStack,
  detonateAlchemBurst,
  triggerAlchemCounter,
  placeCrystalPillar
} from "./alc-state.mjs";
import { getAlchemistProgression } from "./alc-engine.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export class AlchemistHUD extends HandlebarsApplicationMixin(ApplicationV2) {
  constructor(actor, options = {}) {
    super(options);
    this.actor = actor;
  }

  static DEFAULT_OPTIONS = {
    id: "alchemist-hud",
    classes: ["dnd5e-classes-homebrew", "alchemist-hud"],
    window: {
      title: "🧪 Alchimiste — Élixir & Cristallisation",
      icon: "fa-solid fa-flask",
      resizable: true
    },
    position: { width: 430, height: "auto" },
    actions: {
      selectElement: AlchemistHUD.#onSelectElement,
      addElixir: AlchemistHUD.#onAddElixir,
      burstOne: AlchemistHUD.#onBurstOne,
      burstAll: AlchemistHUD.#onBurstAll,
      counter: AlchemistHUD.#onCounter,
      pillar: AlchemistHUD.#onPillar
    }
  };

  static PARTS = {
    main: { template: `modules/${MODULE_ID}/templates/alchemist-hud.hbs` }
  };

  get id() {
    return `alchemist-hud-${this.actor?.id ?? "default"}`;
  }

  get title() {
    return `🧪 Alchimiste — ${this.actor?.name ?? "Alchemist"}`;
  }

  async _prepareContext(_options) {
    const state = await getOrInitAlchemistState(this.actor);
    const level = getActorAlchemistLevel(this.actor);
    const prog = getAlchemistProgression(level);
    const pathInfo = ALCHEMIST_PATHS[state.selectedPath] ?? ALCHEMIST_PATHS.none;

    const elements = Object.values(ALCHEM_ELEMENTS).map(el => ({
      ...el,
      unlocked: prog.unlockedElements.includes(el.id),
      active: state.activeElement === el.id
    }));

    const marksList = Object.entries(state.elixirMarks ?? {}).map(([uuid, info]) => {
      const el = ALCHEM_ELEMENTS[info.element] ?? ALCHEM_ELEMENTS.fire;
      return {
        uuid,
        name: info.name,
        stacks: info.stacks,
        maxStacks: state.maxElixirStacks,
        elementIcon: el.icon,
        elementColor: el.color,
        hasAggro: info.stacks >= 2,
        hasStagger: info.stacks >= 3
      };
    });

    const crystals = [];
    for (let i = 1; i <= state.crystalChargesMax; i++) {
      crystals.push({ filled: i <= state.crystalCharges });
    }

    return {
      actorName: this.actor.name,
      level,
      prog,
      state,
      pathInfo,
      elements,
      marksList,
      hasMarks: marksList.length > 0,
      crystals,
      canSpendCrystal: (state.crystalCharges ?? 0) >= 1,
      pillarCount: state.activePillars?.length ?? 0
    };
  }

  static async #onSelectElement(_event, target) {
    const el = target.dataset.element;
    if (!el) return;
    await setActiveElement(this.actor, el);
    this.render({ force: false });
  }

  static async #onAddElixir() {
    await applyElixirStack(this.actor, null, 1);
    this.render({ force: false });
  }

  static async #onBurstOne(_event, target) {
    const uuid = target.dataset.uuid;
    if (!uuid) return;
    await detonateAlchemBurst(this.actor, uuid, { includePillars: false });
    this.render({ force: false });
  }

  static async #onBurstAll() {
    await detonateAlchemBurst(this.actor, "all", { includePillars: true });
    this.render({ force: false });
  }

  static async #onCounter() {
    await triggerAlchemCounter(this.actor);
    this.render({ force: false });
  }

  static async #onPillar() {
    await placeCrystalPillar(this.actor);
    this.render({ force: false });
  }
}
