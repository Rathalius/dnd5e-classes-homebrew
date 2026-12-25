/**
 * HUD ApplicationV2 pour le Croupier (Foundry VTT v13/v14).
 * Affiche les 5 cartes en main, permet de sélectionner 1 à 5 cartes,
 * prévisualise en direct la main de poker + Jokers + bonus CHA,
 * et déclenche Jouer la main / Défausser / Configuration Deck & Jokers.
 */

import {
  MODULE_ID,
  FLAG_KEY,
  getOrInitState,
  getActorCroupierLevel,
  getActorChaMod,
  previewHandResult,
  playHand,
  discardAndRedraw
} from "./croupier-state.mjs";
import { DECKS } from "./decks.mjs";
import { JOKER_CATALOG } from "./jokers.mjs";

const { ApplicationV2, HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;

export class CroupierHUD extends HandlebarsApplicationMixin(ApplicationV2) {
  /**
   * @param {Actor} actor
   * @param {object} [options={}]
   */
  constructor(actor, options = {}) {
    super(options);
    this.actor = actor;
    this.selectedCardIds = new Set();
    this.autoApplyHp = false;
  }

  static DEFAULT_OPTIONS = {
    id: "croupier-hud",
    classes: ["croupier-dnd5e", "croupier-hud"],
    window: {
      title: "🃏 Table du Croupier",
      icon: "fa-solid fa-spade",
      resizable: true
    },
    position: {
      width: 580,
      height: "auto"
    },
    actions: {
      toggleCard: CroupierHUD.#onToggleCard,
      playHand: CroupierHUD.#onPlayHand,
      discardCards: CroupierHUD.#onDiscardCards,
      draftJokers: CroupierHUD.#onDraftJokers,
      spendDeckCharge: CroupierHUD.#onSpendDeckCharge,
      configureSetup: CroupierHUD.#onConfigureSetup,
      toggleAutoHp: CroupierHUD.#onToggleAutoHp,
      clearSelection: CroupierHUD.#onClearSelection
    }
  };

  static PARTS = {
    main: {
      template: `modules/${MODULE_ID}/templates/croupier-hud.hbs`
    }
  };

  get id() {
    return `croupier-hud-${this.actor?.id ?? "default"}`;
  }

  get title() {
    return `🃏 Croupier — ${this.actor?.name ?? "Acteur"}`;
  }

  async _prepareContext(_options) {
    const state = await getOrInitState(this.actor);
    const level = getActorCroupierLevel(this.actor);
    const chaMod = getActorChaMod(this.actor);

    // Nettoie les sélections obsolètes après une pioche
    const validIds = new Set(state.hand.map(c => c.id));
    for (const id of Array.from(this.selectedCardIds)) {
      if (!validIds.has(id)) this.selectedCardIds.delete(id);
    }

    const selectedArray = Array.from(this.selectedCardIds);
    const preview = selectedArray.length > 0
      ? previewHandResult(this.actor, state, selectedArray)
      : null;

    const deckInfo = DECKS[state.selectedDeck] ?? DECKS.none;
    const equippedJokers = state.equippedJokers.map((id, idx) => ({
      index: idx + 1,
      ...(JOKER_CATALOG[id] ?? { id, name: id, rarity: "?", description: "" })
    }));

    const targetToken = game.user.targets.first() ?? null;

    return {
      actorName: this.actor.name,
      level,
      chaMod,
      deckInfo,
      state,
      deckCount: state.deck.length,
      discardPileCount: state.discardPile?.length ?? 0,
      totalCards: state.deck.length + state.hand.length + (state.discardPile?.length ?? 0),
      hand: state.hand.map(c => ({
        ...c,
        selected: this.selectedCardIds.has(c.id)
      })),
      selectedCount: selectedArray.length,
      canPlay: selectedArray.length >= 1 && selectedArray.length <= 5,
      canDiscard: selectedArray.length >= 1 && state.deck.length > 0,
      canSpendDeckCharge: state.deckCharges.value > 0,
      equippedJokers,
      emptyJokerSlots: Math.max(0, state.jokerSlots - equippedJokers.length),
      preview,
      targetName: targetToken?.name ?? "Aucune cible sélectionnée",
      autoApplyHp: this.autoApplyHp
    };
  }

  static #onToggleCard(_event, target) {
    const cardId = target.dataset.cardId;
    if (!cardId) return;
    if (this.selectedCardIds.has(cardId)) {
      this.selectedCardIds.delete(cardId);
    } else if (this.selectedCardIds.size < 5) {
      this.selectedCardIds.add(cardId);
    }
    this.render({ force: false });
  }

  static #onClearSelection() {
    this.selectedCardIds.clear();
    this.render({ force: false });
  }

  static #onToggleAutoHp() {
    this.autoApplyHp = !this.autoApplyHp;
    this.render({ force: false });
  }

  static async #onPlayHand() {
    const ids = Array.from(this.selectedCardIds);
    if (!ids.length) return;
    const targetToken = game.user.targets.first() ?? null;
    await playHand(this.actor, ids, targetToken, { autoApplyHp: this.autoApplyHp });
    this.selectedCardIds.clear();
    this.render({ force: false });
  }

  static async #onDiscardCards() {
    const ids = Array.from(this.selectedCardIds);
    if (!ids.length) return;
    await discardAndRedraw(this.actor, ids);
    this.selectedCardIds.clear();
    this.render({ force: false });
  }

  static async #onDraftJokers() {
    const state = await getOrInitState(this.actor);
    if (state.jokerSlots <= 0) {
      ui.notifications.warn("Vous débloquez votre premier slot de Joker au niveau 2.");
      return;
    }

    const allJokers = Object.values(JOKER_CATALOG);
    const equippedSet = new Set(state.equippedJokers);
    let pool = allJokers.filter(j => !equippedSet.has(j.id));
    if (pool.length < 2) pool = [...allJokers];

    // Tirage aléatoire de 2 Jokers distincts
    const shuffled = [...pool].sort(() => Math.random() - 0.5);
    const [j1, j2] = shuffled.slice(0, 2);

    const isFull = state.equippedJokers.length >= state.jokerSlots;
    let replaceHtml = "";
    if (isFull) {
      const slotOpts = state.equippedJokers
        .map((id, idx) => `<option value="${idx}">Slot #${idx + 1} : ${JOKER_CATALOG[id]?.name ?? id}</option>`)
        .join("");
      replaceHtml = `
        <div class="form-group" style="margin-top:8px;">
          <label>Slots pleins — Remplacer :</label>
          <select name="replaceIndex">${slotOpts}</select>
        </div>
      `;
    }

    const content = `
      <form class="croupier-draft-form">
        <p><small>Action Bonus : choisissez <strong>1 des 2 Jokers</strong> tirés aléatoirement, ou <strong>Aucun</strong>. Tous les Jokers sont nettoyés au <strong>Repos long</strong>.</small></p>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:8px 0;">
          <div style="border:1px solid var(--color-border);border-radius:6px;padding:8px;">
            <strong>1. ${j1.name}</strong><br/>
            <small><em>${j1.rarity}</em></small>
            <p style="margin:4px 0 0;font-size:0.85em;">${j1.description}</p>
          </div>
          <div style="border:1px solid var(--color-border);border-radius:6px;padding:8px;">
            <strong>2. ${j2.name}</strong><br/>
            <small><em>${j2.rarity}</em></small>
            <p style="margin:4px 0 0;font-size:0.85em;">${j2.description}</p>
          </div>
        </div>
        ${replaceHtml}
      </form>
    `;

    const choice = await DialogV2.wait({
      window: { title: "🎲 Tirage de 2 Jokers (Action Bonus)" },
      content,
      buttons: [
        {
          action: "pick1",
          label: `Prendre ${j1.name}`,
          icon: "fa-solid fa-check",
          callback: (_e, btn) => ({ joker: j1, replaceIndex: Number(btn.form?.elements?.replaceIndex?.value ?? -1) })
        },
        {
          action: "pick2",
          label: `Prendre ${j2.name}`,
          icon: "fa-solid fa-check",
          callback: (_e, btn) => ({ joker: j2, replaceIndex: Number(btn.form?.elements?.replaceIndex?.value ?? -1) })
        },
        {
          action: "none",
          label: "Aucun",
          icon: "fa-solid fa-xmark",
          default: true,
          callback: () => null
        }
      ],
      rejectClose: false
    });

    if (!choice || !choice.joker) {
      await ChatMessage.create({
        speaker: ChatMessage.getSpeaker({ actor: this.actor }),
        content: `<p>🎲 <strong>${this.actor.name}</strong> tire 2 Jokers (<em>${j1.name}</em> / <em>${j2.name}</em>) en Action Bonus et choisit de n'en prendre <strong>aucun</strong>.</p>`
      });
      return;
    }

    const next = foundry.utils.deepClone(state);
    if (next.equippedJokers.length < next.jokerSlots) {
      next.equippedJokers.push(choice.joker.id);
    } else {
      const idx = choice.replaceIndex >= 0 && choice.replaceIndex < next.jokerSlots ? choice.replaceIndex : 0;
      next.equippedJokers[idx] = choice.joker.id;
    }
    await this.actor.setFlag(MODULE_ID, FLAG_KEY, next);

    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: this.actor }),
      content: `<p>🎲 <strong>${this.actor.name}</strong> (Action Bonus) choisit le Joker <strong>${choice.joker.name}</strong> <em>(${choice.joker.description})</em> parmi <em>${j1.name}</em> et <em>${j2.name}</em>.</p>`
    });
    this.render({ force: false });
  }

  static async #onSpendDeckCharge() {
    const state = await getOrInitState(this.actor);
    if (state.deckCharges.value <= 0) {
      ui.notifications.warn("Aucune Charge de Deck restante.");
      return;
    }
    const next = foundry.utils.deepClone(state);
    next.deckCharges.value -= 1;
    await this.actor.setFlag(MODULE_ID, FLAG_KEY, next);
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: this.actor }),
      content: `<p>⚡ <strong>${this.actor.name}</strong> dépense <strong>1 Charge de Deck</strong> (${next.deckCharges.value}/${next.deckCharges.max} restantes).</p>`
    });
    this.render({ force: false });
  }

  static async #onConfigureSetup() {
    const state = await getOrInitState(this.actor);
    const deckOptions = Object.values(DECKS)
      .map(d => `<option value="${d.id}" ${d.id === state.selectedDeck ? "selected" : ""}>${d.name}</option>`)
      .join("");

    const jokerCatalogOptions = Object.values(JOKER_CATALOG)
      .map(j => `<option value="${j.id}">[${j.rarity}] ${j.name} — ${j.description}</option>`)
      .join("");

    let slotsHtml = "";
    for (let i = 0; i < state.jokerSlots; i++) {
      const current = state.equippedJokers[i] ?? "";
      slotsHtml += `
        <div class="form-group">
          <label>Slot Joker #${i + 1} (ordre G → D)</label>
          <select name="joker_${i}">
            <option value="">— Vide —</option>
            ${jokerCatalogOptions.replace(`value="${current}"`, `value="${current}" selected`)}
          </select>
        </div>
      `;
    }

    const content = `
      <form class="croupier-config-form">
        <div class="form-group">
          <label>Deck actif (Sous-classe)</label>
          <select name="selectedDeck">${deckOptions}</select>
        </div>
        <hr>
        ${state.jokerSlots > 0 ? slotsHtml : "<p><em>Les slots de Jokers se débloquent au niveau 2.</em></p>"}
      </form>
    `;

    const result = await DialogV2.wait({
      window: { title: "Configuration Deck & Jokers (G → D)" },
      content,
      buttons: [
        {
          action: "save",
          label: "Enregistrer",
          icon: "fa-solid fa-check",
          default: true,
          callback: (_event, button) => {
            const form = button.form;
            const selectedDeck = form.elements.selectedDeck.value;
            const equippedJokers = [];
            for (let i = 0; i < state.jokerSlots; i++) {
              const val = form.elements[`joker_${i}`]?.value;
              if (val) equippedJokers.push(val);
            }
            return { selectedDeck, equippedJokers };
          }
        },
        {
          action: "cancel",
          label: "Annuler",
          icon: "fa-solid fa-xmark"
        }
      ],
      rejectClose: false
    });

    if (!result || result === "cancel") return;
    const next = foundry.utils.deepClone(state);
    next.selectedDeck = result.selectedDeck;
    next.equippedJokers = result.equippedJokers.slice(0, next.jokerSlots);
    await this.actor.setFlag(MODULE_ID, FLAG_KEY, next);
    this.render({ force: false });
  }
}
