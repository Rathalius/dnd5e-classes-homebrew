# Le Croupier — Classe Homebrew Balatro (D&D 5.5) pour Foundry VTT

Module Foundry VTT (v13/v14, système `dnd5e` v4+/v6+) implémentant la classe homebrew **Le Croupier** inspirée de *Balatro* :
- Sabot de 52 cartes avec **reshuffle automatique anti-triche (Fisher-Yates)**
- Évaluation complète des 9 mains de poker + plafonds de multiplicateur de Charisme (niveaux 1 à 20)
- **4 Decks** (Mêlée, Magie, Support, Soins) & **12 Jokers** évalués de gauche à droite (avec garde anti-boucle infinie)
- **HUD ApplicationV2** interactif & synchronisation automatique sur Repos court / long (`dnd5e.restCompleted`)

## Installation sur un serveur Foundry VTT (Manifest URL)

Dans Foundry VTT → **Add-on Modules** → **Install Module** → collez cette **Manifest URL** :

```
https://github.com/Rathalius/croupier-dnd5e/releases/latest/download/module.json
```

## Utilisation rapide en jeu

1. Activez le module **Le Croupier** dans votre monde D&D 5e.
2. Créez une macro de type **Script** contenant :
   ```js
   game.modules.get("croupier-dnd5e")?.api?.openHUD();
   ```
3. Sélectionnez le token du Croupier et lancez la macro pour ouvrir la Table du Croupier.

## Documentation complète
Voir [docs/classe-croupier-5.5.md](docs/classe-croupier-5.5.md).
