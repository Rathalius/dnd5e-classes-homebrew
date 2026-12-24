// Macro rapide si le module `croupier-dnd5e` est activé dans le monde Foundry VTT
const api = game.modules.get("croupier-dnd5e")?.api;
if (!api) {
  ui.notifications.error("Le module 'croupier-dnd5e' n'est pas activé.");
} else {
  api.openHUD();
}
