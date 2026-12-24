// Macro rapide — Ouvre la Table du Croupier (module `dnd5e-classes-homebrew`)
const api = game.modules.get("dnd5e-classes-homebrew")?.api;
if (!api) {
  ui.notifications.error("Le module 'dnd5e-classes-homebrew' n'est pas activé.");
} else {
  api.croupier.openHUD();
}
