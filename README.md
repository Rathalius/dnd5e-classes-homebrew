# Classes Homebrew D&D 5.5 — Module Foundry VTT

Collection de classes homebrew entièrement automatisées pour **D&D 5.5** sur **Foundry VTT** (v13/v14, système `dnd5e` v4+/v6+).

## Classes incluses

1. **Le Croupier** *(inspiré de Balatro)* — [Documentation complète](docs/classe-croupier-5.5.md)
   - Sabot de 52 cartes avec **reshuffle automatique anti-triche (Fisher-Yates)**
   - Évaluation des 9 mains de poker + plafonds de multiplicateur de Charisme (niveaux 1 à 20)
   - **4 Decks** (Mêlée, Magie, Support, Soins) & **12 Jokers** évalués de gauche à droite (anti-boucle infinie)
   - **HUD ApplicationV2** interactif & synchronisation sur Repos court / long (`dnd5e.restCompleted`)

*(D'autres classes homebrew seront ajoutées progressivement dans ce même module.)*

## Installation sur un serveur Foundry VTT (Manifest URL)

Dans Foundry VTT → **Add-on Modules** → **Install Module** → collez cette **Manifest URL** :

```
https://github.com/Rathalius/dnd5e-classes-homebrew/releases/latest/download/module.json
```

## Utilisation rapide en jeu

1. Activez le module **Classes Homebrew D&D 5.5** dans votre monde D&D 5e.
2. Pour ouvrir le HUD du **Croupier**, créez une macro de type **Script** contenant :
   ```js
   game.modules.get("dnd5e-classes-homebrew")?.api?.croupier?.openHUD();
   ```
3. Sélectionnez le token du Croupier et lancez la macro.
