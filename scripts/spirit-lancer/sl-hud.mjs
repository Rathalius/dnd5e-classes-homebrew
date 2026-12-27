/**
 * HUD ApplicationV2 du Lance-Esprit (Spirit Lancer — Dragon's Dogma Online / D&D 5.5) :
 * - Jauge d'Esprit visuelle + boutons rapides (+1 Attaque, +2 Plongée/Esquive)
 * - Deux gros boutons [Heal Boost] et [Attack Boost] (grisés si Esprit < 4)
 * - Statut en direct de l'Orbe Spirituelle (Au sol / Attachée sur Cible + Pulsations X/Y)
 * - Boutons rapides : Orbe au sol, Attacher Orbe, Pulsation Soin, Rappeler Orbe, Backstep
 */

import {
  MODULE_ID,
  SL_FLAG_KEY,
  SPIRIT_LANCER_PATHS,
  BOOST_COST,
  getActorSpiritLancerLevel,
  getOrInitSpiritLancerState,
  addSpirit,
  triggerBoost,
  deployGroundOrb,
  attachOrbToTarget,
  triggerOrbPulse,
  recallOrb,
  triggerBackstep
} from "./sl-state.mjs";
import { getSpiritLancerProgression } from "./sl-engine.mjs";

const { ApplicationV2, HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;

export class SpiritLancerHUD extends HandlebarsApplicationMixin(ApplicationV2) {
  constructor(actor, options = {}) {
    super(options);
    this.actor = actor;
  }

  static DEFAULT_OPTIONS = {
    id: "spirit-lancer-hud",
    classes: ["dnd5e-classes-homebrew", "spirit-lancer-hud"],
    window: {
      title: "✨ Lance-Esprit — Jauge & Orbe",
      icon: "fa-solid fa-sun",
      resizable: true
    },
    position: { width: 410, height: "auto" },
    actions: {
      addOne: SpiritLancerHUD.#onAddOne,
      addTwo: SpiritLancerHUD.#onAddTwo,
      healBoost: SpiritLancerHUD.#onHealBoost,
      attackBoost: SpiritLancerHUD.#onAttackBoost,
      groundOrb: SpiritLancerHUD.#onGroundOrb,
      attachOrb: SpiritLancerHUD.#onAttachOrb,
      pulseOrb: SpiritLancerHUD.#onPulseOrb,
      recallOrb: SpiritLancerHUD.#onRecallOrb,
      backstep: SpiritLancerHUD.#onBackstep
    }
  };

  static PARTS = {
    main: { template: `modules/${MODULE_ID}/templates/spirit-lancer-hud.hbs` }
  };

  get id() {
    return `spirit-lancer-hud-${this.actor?.id ?? "default"}`;
  }

  get title() {
    return `✨ Lance-Esprit — ${this.actor?.name ?? "Spirit Lancer"}`;
  }

  async _prepareContext(_options) {
    const state = await getOrInitSpiritLancerState(this.actor);
    const level = getActorSpiritLancerLevel(this.actor);
    const prog = getSpiritLancerProgression(level);
    const pathInfo = SPIRIT_LANCER_PATHS[state.selectedPath] ?? SPIRIT_LANCER_PATHS.none;

    const spiritPct = state.spiritMax > 0
      ? Math.round((state.spiritCurrent / state.spiritMax) * 100)
      : 0;
    const canBoost = (state.spiritCurrent ?? 0) >= BOOST_COST;

    const orb = state.orbState ?? { mode: "none", pulsesUsedThisRound: 0, maxPulsesPerRound: prog.maxPulsesPerRound };
    let orbStatusLabel = "Dans la lance (Inactive)";
    if (orb.mode === "ground") {
      const rFt = (state.selectedPath === "sanctuaire" && level >= 6) ? 15 : 10;
      orbStatusLabel = `Au sol — Zone de Soin (${rFt} ft)`;
    } else if (orb.mode === "target") {
      orbStatusLabel = `Attachée sur : ${orb.targetName ?? "Cible"}`;
    }

    return {
      actorName: this.actor.name,
      level,
      prog,
      state,
      pathInfo,
      spiritPct,
      boostCost: BOOST_COST,
      canBoost,
      isHealBoost: state.activeBoost === "heal",
      isAttackBoost: state.activeBoost === "attack",
      orb,
      orbStatusLabel,
      isOrbTarget: orb.mode === "target",
      isOrbActive: orb.mode !== "none",
      canPulse: orb.mode === "target" && orb.pulsesUsedThisRound < orb.maxPulsesPerRound,
      pulsesRemaining: Math.max(0, (orb.maxPulsesPerRound ?? 2) - (orb.pulsesUsedThisRound ?? 0))
    };
  }

  static async #onAddOne() {
    await addSpirit(this.actor, 1, "Attaque de lance");
    this.render({ force: false });
  }

  static async #onAddTwo() {
    await addSpirit(this.actor, 2, "Plongée / Critique / Esquive");
    this.render({ force: false });
  }

  static async #onHealBoost() {
    await triggerBoost(this.actor, "heal");
    this.render({ force: false });
  }

  static async #onAttackBoost() {
    await triggerBoost(this.actor, "attack");
    this.render({ force: false });
  }

  static async #onGroundOrb() {
    await deployGroundOrb(this.actor);
    this.render({ force: false });
  }

  static async #onAttachOrb() {
    await attachOrbToTarget(this.actor);
    this.render({ force: false });
  }

  static async #onPulseOrb() {
    await triggerOrbPulse(this.actor, this.actor.name);
    this.render({ force: false });
  }

  static async #onRecallOrb() {
    await recallOrb(this.actor);
    this.render({ force: false });
  }

  static async #onBackstep() {
    const dodged = await DialogV2.wait({
      window: { title: "💨 Backstep (Réaction)" },
      content: `<p>L'attaque ennemie a-t-elle <strong>raté</strong> grâce à votre Backstep (+BM CA &amp; recul 10 ft) ?</p>`,
      buttons: [
        { action: "yes", label: "Oui — Esquive réussie (+2 Esprit)", icon: "fa-solid fa-sparkles", default: true, callback: () => true },
        { action: "no", label: "Non — Juste le recul (+0 Esprit)", callback: () => false }
      ],
      rejectClose: false
    });
    if (dodged === null || dodged === undefined) return;
    await triggerBackstep(this.actor, Boolean(dodged));
    this.render({ force: false });
  }
}
