// Macro rapide — Ouvre le HUD Fiel-Lame (module `dnd5e-classes-homebrew`)
const api = game.modules.get("dnd5e-classes-homebrew")?.api;
if (!api?.fielLame) {
  ui.notifications.error("Le module 'dnd5e-classes-homebrew' n'est pas activé ou à jour.");
} else {
  api.fielLame.openHUD();
}
