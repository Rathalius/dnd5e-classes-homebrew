/**
 * MACRO AUTONOME (Zéro dépendance) — Classe Croupier (D&D 5.5 / Foundry VTT v13–v14)
 * Collez directement ce script dans une Macro de type "Script" pour tester immédiatement
 * sans installer de module. Utilise `flags.world.croupierState` et `DialogV2`.
 */
(async () => {
  const actor = canvas.tokens.controlled[0]?.actor ?? game.user.character;
  if (!actor) return ui.notifications.warn("Sélectionnez un token ou assignez un personnage.");

  const FLAG_SCOPE = "world";
  const FLAG_KEY = "croupierState";

  const SUITS = [
    { id: "spades", symbol: "♠", color: "#111827" },
    { id: "hearts", symbol: "♥", color: "#dc2626" },
    { id: "diamonds", symbol: "♦", color: "#dc2626" },
    { id: "clubs", symbol: "♣", color: "#111827" }
  ];
  const RANKS = [
    [2, "2"], [3, "3"], [4, "4"], [5, "5"], [6, "6"], [7, "7"], [8, "8"],
    [9, "9"], [10, "10"], [11, "V"], [12, "D"], [13, "R"], [14, "A"]
  ];

  const shuffle = (arr) => {
    const a = arr.map(x => ({ ...x }));
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };

  const makeDeck = () => SUITS.flatMap(s => RANKS.map(([rank, label]) => ({
    id: `${label}${s.symbol}`, suit: s.id, symbol: s.symbol, color: s.color, rank, label
  })));

  const evalHand = (cards) => {
    const ranks = cards.map(c => c.rank).sort((a, b) => a - b);
    const rc = new Map(); const sc = new Map();
    for (const c of cards) { rc.set(c.rank, (rc.get(c.rank) ?? 0) + 1); sc.set(c.suit, (sc.get(c.suit) ?? 0) + 1); }
    const counts = [...rc.values()].sort((a, b) => b - a);
    const flush = cards.length === 5 && sc.size === 1;
    const straight = cards.length === 5 && rc.size === 5 && (
      ranks[4] - ranks[0] === 4 || (ranks[0] === 2 && ranks[1] === 3 && ranks[2] === 4 && ranks[3] === 5 && ranks[4] === 14)
    );
    if (straight && flush) return { name: "Quinte Flush", mult: 5 };
    if (counts[0] === 4) return { name: "Carré", mult: 5 };
    if (counts[0] === 3 && counts[1] === 2) return { name: "Full", mult: 4 };
    if (flush) return { name: "Couleur", mult: 4 };
    if (straight) return { name: "Suite", mult: 4 };
    if (counts[0] === 3) return { name: "Brelan", mult: 3 };
    if (counts[0] === 2 && counts[1] === 2) return { name: "Double Paire", mult: 3 };
    if (counts[0] === 2) return { name: "Paire", mult: 2 };
    return { name: "Carte haute", mult: 1 };
  };

  const level = actor.system?.details?.level ?? 1;
  const multCap = level >= 17 ? 5 : level >= 11 ? 4 : level >= 5 ? 3 : 2;
  const discardMax = level >= 17 ? 6 : level >= 13 ? 5 : level >= 9 ? 4 : level >= 5 ? 3 : 2;
  const chaMod = Math.max(1, actor.system?.abilities?.cha?.mod ?? 1);

  let state = actor.getFlag(FLAG_SCOPE, FLAG_KEY);
  if (!state || (state.hand.length + state.deck.length !== 52)) {
    const deck = shuffle(makeDeck());
    state = {
      hand: deck.splice(0, 5),
      deck,
      discardCharges: { value: discardMax, max: discardMax },
      multCap,
      selectedDeck: "melee"
    };
    await actor.setFlag(FLAG_SCOPE, FLAG_KEY, state);
  }

  const checkboxes = state.hand.map(c => `
    <label style="display:inline-flex;flex-direction:column;align-items:center;padding:8px 12px;margin:4px;border:2px solid #94a3b8;border-radius:8px;background:#fff;color:${c.color};cursor:pointer;min-width:58px;">
      <strong style="font-size:1.1rem;">${c.label}${c.symbol}</strong>
      <input type="checkbox" name="cards" value="${c.id}" style="margin-top:6px;" />
    </label>
  `).join("");

  const deckSelect = `
    <div style="margin-bottom:8px;">
      <label>Deck :
        <select name="deck">
          <option value="melee" ${state.selectedDeck === "melee" ? "selected" : ""}>Mêlée (Dégâts arme)</option>
          <option value="magie" ${state.selectedDeck === "magie" ? "selected" : ""}>Magie (Élémentaire)</option>
          <option value="support" ${state.selectedDeck === "support" ? "selected" : ""}>Support (CA / Malus)</option>
          <option value="soins" ${state.selectedDeck === "soins" ? "selected" : ""}>Soins (PV / PV temp.)</option>
        </select>
      </label>
      <span style="margin-left:10px;">CHA +${chaMod} | Plafond ×${multCap} | Défausses ${state.discardCharges.value}/${discardMax}</span>
    </div>
  `;

  const extractSelection = (button) => {
    const form = button.form;
    const ids = [...form.querySelectorAll('input[name="cards"]:checked')].map(el => el.value);
    const selectedDeck = form.elements.deck.value;
    return { ids, selectedDeck };
  };

  const choice = await foundry.applications.api.DialogV2.wait({
    window: { title: `🃏 Main du Croupier — ${actor.name}` },
    content: `<form>${deckSelect}<div style="display:flex;justify-content:center;flex-wrap:wrap;">${checkboxes}</div></form>`,
    buttons: [
      { action: "play", label: "Jouer la main", icon: "fa-solid fa-play", default: true, callback: (_e, b) => ({ action: "play", ...extractSelection(b) }) },
      { action: "discard", label: `Défausser (${state.discardCharges.value})`, icon: "fa-solid fa-rotate", callback: (_e, b) => ({ action: "discard", ...extractSelection(b) }) }
    ],
    rejectClose: false
  });

  if (!choice || !choice.ids?.length) return;

  const idSet = new Set(choice.ids);
  const picked = state.hand.filter(c => idSet.has(c.id));
  const kept = state.hand.filter(c => !idSet.has(c.id));

  if (choice.action === "discard") {
    if (state.discardCharges.value <= 0) return ui.notifications.warn("Plus de charges de Défausse !");
    const nextDeck = shuffle([...state.deck, ...picked]);
    const nextHand = [...kept, ...nextDeck.splice(0, 5 - kept.length)];
    await actor.setFlag(FLAG_SCOPE, FLAG_KEY, {
      ...state,
      selectedDeck: choice.selectedDeck,
      hand: nextHand,
      deck: nextDeck,
      discardCharges: { value: state.discardCharges.value - 1, max: discardMax }
    });
    return ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      content: `<p>♻️ <strong>${actor.name}</strong> défausse ${picked.map(c => c.id).join(" ")} → retour au sabot (52), reshuffle, repioche.</p>`
    });
  }

  const res = evalHand(picked);
  const effMult = Math.min(res.mult, multCap);
  const bonus = effMult * chaMod;
  const nextDeck = shuffle([...state.deck, ...picked]);
  const nextHand = [...kept, ...nextDeck.splice(0, 5 - kept.length)];

  await actor.setFlag(FLAG_SCOPE, FLAG_KEY, {
    ...state,
    selectedDeck: choice.selectedDeck,
    hand: nextHand,
    deck: nextDeck,
    multCap
  });

  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `
      <h3>🃏 ${res.name} (${choice.selectedDeck.toUpperCase()})</h3>
      <p>Cartes : <strong>${picked.map(c => c.id).join(" ")}</strong></p>
      <p>Multiplicateur <strong>×${effMult}</strong> × CHA <strong>+${chaMod}</strong> = <strong>+${bonus}</strong></p>
      <p><small>♻️ Cartes remises dans le sabot de 52, remélangé (Fisher-Yates), main complétée à 5.</small></p>
    `
  });
})();
