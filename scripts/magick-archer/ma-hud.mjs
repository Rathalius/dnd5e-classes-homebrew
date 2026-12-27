/**
 * HUD ApplicationV2 de l'Archer Magique (Magick Archer — DD1 / DD2 / DDON / D&D 5.5) :
 * - Barre de Charges d'Éther + Sélecteur d'Élément (Froid, Feu, Foudre, Radiant)
 * - Panneau Verrouillage en cours (X / Y Verrous) avec boutons + / - et gros bouton [TIRER LA SALVE !]
 * - Liste des Rivets Explosifs actifs (avec bouton [Détoner])
 * - Raccourcis : Ricochet (avec case Espace clos), Flèche de Soin, Rivet Explosif, Trait du Martyr
 */

import {
  MODULE_ID,
  MAGICK_ARCHER_PATHS,
  MA_ELEMENTS,
  getActorMagickArcherLevel,
  getOrInitMagickArcherState,
  setSelectedElement,
  addLock,
  removeLock,
  clearLocks,
  fireLockedSalvo,
  plantExplosiveRivet,
  detonateRivets,
  fireRicochet,
  fireRecoveryArrow,
  castMartyrBolt
} from "./ma-state.mjs";
import { getMagickArcherProgression, getTotalLocksCount } from "./ma-engine.mjs";

const { ApplicationV2, HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;

export class MagickArcherHUD extends HandlebarsApplicationMixin(ApplicationV2) {
  constructor(actor, options = {}) {
    super(options);
    this.actor = actor;
    this.isEnclosedSpace = false;
  }

  static DEFAULT_OPTIONS = {
    id: "magick-archer-hud",
    classes: ["dnd5e-classes-homebrew", "magick-archer-hud"],
    window: {
      title: "🏹 Archer Magique — Verrouillage & Éther",
      icon: "fa-solid fa-bow-arrow",
      resizable: true
    },
    position: { width: 430, height: "auto" },
    actions: {
      selectElement: MagickArcherHUD.#onSelectElement,
      addLock: MagickArcherHUD.#onAddLock,
      removeLock: MagickArcherHUD.#onRemoveLock,
      clearLocks: MagickArcherHUD.#onClearLocks,
      fireSalvo: MagickArcherHUD.#onFireSalvo,
      plantRivet: MagickArcherHUD.#onPlantRivet,
      detonateRivet: MagickArcherHUD.#onDetonateRivet,
      toggleEnclosed: MagickArcherHUD.#onToggleEnclosed,
      fireRicochet: MagickArcherHUD.#onFireRicochet,
      fireRecovery: MagickArcherHUD.#onFireRecovery,
      castMartyr: MagickArcherHUD.#onCastMartyr
    }
  };

  static PARTS = {
    main: { template: `modules/${MODULE_ID}/templates/magick-archer-hud.hbs` }
  };

  get id() {
    return `magick-archer-hud-${this.actor?.id ?? "default"}`;
  }

  get title() {
    return `🏹 Archer Magique — ${this.actor?.name ?? "Magick Archer"}`;
  }

  async _prepareContext(_options) {
    const state = await getOrInitMagickArcherState(this.actor);
    const level = getActorMagickArcherLevel(this.actor);
    const prog = getMagickArcherProgression(level);
    const pathInfo = MAGICK_ARCHER_PATHS[state.selectedPath] ?? MAGICK_ARCHER_PATHS.none;

    const etherPct = state.etherMax > 0 ? Math.round((state.etherCurrent / state.etherMax) * 100) : 0;
    const totalLocks = getTotalLocksCount(state);

    const elements = Object.values(MA_ELEMENTS).map(el => ({
      ...el,
      active: state.selectedElement === el.id
    }));

    const locksList = Object.entries(state.currentLocks ?? {}).map(([uuid, info]) => ({
      uuid,
      name: info.name,
      locks: info.locks,
      pips: "🎯".repeat(info.locks)
    }));

    const rivetsList = Object.entries(state.explosiveRivets ?? {}).map(([uuid, info]) => ({
      uuid,
      name: info.name,
      stacks: info.stacks
    }));

    return {
      actorName: this.actor.name,
      level,
      prog,
      state,
      pathInfo,
      etherPct,
      elements,
      totalLocks,
      pluralLocks: totalLocks > 1,
      canAddLock: totalLocks < state.maxLocks,
      canFireSalvo: totalLocks > 0,
      locksList,
      hasLocks: locksList.length > 0,
      rivetsList,
      hasRivets: rivetsList.length > 0,
      canSpendOne: (state.etherCurrent ?? 0) >= 1,
      canSpendTwo: (state.etherCurrent ?? 0) >= 2,
      isEnclosedSpace: this.isEnclosedSpace,
      hasMartyrPenalty: (state.martyrMaxHpPenalty ?? 0) < 0
    };
  }

  static async #onSelectElement(_event, target) {
    const el = target.dataset.element;
    if (!el) return;
    await setSelectedElement(this.actor, el);
    this.render({ force: false });
  }

  static async #onAddLock() {
    await addLock(this.actor);
    this.render({ force: false });
  }

  static async #onRemoveLock(_event, target) {
    const uuid = target.dataset.uuid;
    if (!uuid) return;
    await removeLock(this.actor, uuid);
    this.render({ force: false });
  }

  static async #onClearLocks() {
    await clearLocks(this.actor);
    this.render({ force: false });
  }

  static async #onFireSalvo() {
    await fireLockedSalvo(this.actor);
    this.render({ force: false });
  }

  static async #onPlantRivet() {
    await plantExplosiveRivet(this.actor);
    this.render({ force: false });
  }

  static async #onDetonateRivet(_event, target) {
    const uuid = target.dataset.uuid;
    if (!uuid) return;
    await detonateRivets(this.actor, uuid);
    this.render({ force: false });
  }

  static #onToggleEnclosed() {
    this.isEnclosedSpace = !this.isEnclosedSpace;
    this.render({ force: false });
  }

  static async #onFireRicochet() {
    await fireRicochet(this.actor, this.isEnclosedSpace);
    this.render({ force: false });
  }

  static async #onFireRecovery() {
    await fireRecoveryArrow(this.actor);
    this.render({ force: false });
  }

  static async #onCastMartyr() {
    const hpMax = this.actor.system?.attributes?.hp?.max ?? 50;
    const sac = await DialogV2.wait({
      window: { title: "🩸 Trait du Martyr (Sacrifice de PV max)" },
      content: `
        <form>
          <p>Choisissez combien de <strong>PV max</strong> sacrifier jusqu'au prochain Repos long (tranches de 8 PV = +2d10 / +3d10 Voie du Martyr) :</p>
          <div class="form-group">
            <label>PV max à sacrifier (max ${Math.max(8, Math.floor(hpMax / 2))})</label>
            <input type="number" name="hpSac" value="16" min="8" max="${Math.max(8, Math.floor(hpMax / 2))}" step="8" />
          </div>
        </form>
      `,
      buttons: [
        {
          action: "fire",
          label: "Sacrifier & Tirer !",
          icon: "fa-solid fa-droplet",
          default: true,
          callback: (_e, btn) => Number(btn.form.elements.hpSac.value) || 0
        },
        { action: "cancel", label: "Annuler" }
      ],
      rejectClose: false
    });
    if (!sac || sac === "cancel") return;
    await castMartyrBolt(this.actor, sac);
    this.render({ force: false });
  }
}
