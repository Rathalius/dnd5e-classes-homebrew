# Le Croupier — Classe Homebrew D&D 5.5 (Inspirée de Balatro)

> *« La chance n'existe pas. Il n'y a que les probabilités… et celui qui tient le sabot. »*

## 1. Châssis de classe (D&D 5.5 / 2024)

| Élément | Règle |
| :--- | :--- |
| **Caractéristique principale** | **Charisme (CHA)** (DD de sauvegarde = `8 + BM + Mod. CHA`, multiplicateurs de main) |
| **Caractéristique secondaire** | **Dextérité (DEX)** (CA, armes de finesse, initiative) |
| **Dé de vie** | **1d8** par niveau de Croupier (PV niv. 1 : `8 + Mod. CON` ; suivants : `1d8 (ou 5) + Mod. CON`) |
| **Jets de sauvegarde** | **Dextérité**, **Charisme** |
| **Armures** | Armures légères *(Armures intermédiaires et boucliers avec le Deck Mêlée)* |
| **Armes** | Armes simples, dagues, rapières, épées courtes, épées longues *(Armes martiales avec le Deck Mêlée)* |
| **Outils** | **Jeu de cartes** (sert de focaliseur de classe) |
| **Compétences** | 3 au choix parmi : Acrobaties, Arcanes, Discrétion, Escamotage, Intimidation, Intuition, Investigation, Perception, Persuasion, Supercherie |
| **Équipement de départ** | Armure de cuir, rapière ou épée longue, 2 dagues, **Sabot enchanté (52 cartes)**, sac d'explorateur ou de cambrioleur, 15 po |

---

## 2. Boucle de jeu & Règle anti-triche

1. **Main de 5 cartes** : Tirées d'un **Sabot de 52 cartes** (♠ ♥ ♦ ♣, valeurs `2` à `As`), toujours visibles par le joueur et le MJ.
2. **Action d'attaque d'abord** : À votre tour, effectuez d'abord votre attaque (arme ou sort/action de votre Deck).
3. **Jouer une main de poker (1×/tour, sans coût d'action séparé)** : Immédiatement après l'attaque, sélectionnez **1 à 5 cartes** de votre main pour former une main de poker.
4. **Résolution & Plafond** :
   $$\text{Bonus final} = \min(\text{Mult. main} + \text{Mult. Jokers},\; \text{Plafond}) \times \max(1, \text{Mod. CHA}) + \text{Jetons Jokers}$$
5. **Reshuffle automatique anti-triche (CRITIQUE)** :
   - **Aucune défausse permanente** : toute carte jouée ou défaussée retourne **immédiatement dans le sabot de 52 cartes**.
   - Le sabot est **immédiatement remélangé** (Fisher-Yates uniforme), puis vous repiochez jusqu'à **5 cartes**.
   - Les **Repos courts / longs** ne rechargent jamais les cartes, uniquement vos **Défausses**, **Charges de Deck** et **Jokers équipés**.

### Barème des Mains de Poker

| Main de Poker | Mult. de base | Condition |
| :--- | :---: | :--- |
| **Carte haute** | `×1` | 1 à 5 cartes sans combinaison |
| **Paire** | `×2` | 2 cartes de même valeur |
| **Double Paire** | `×3` | 2 paires distinctes |
| **Brelan** | `×3` | 3 cartes de même valeur |
| **Suite** | `×4` | 5 valeurs consécutives (A-2-3-4-5 inclus) |
| **Couleur** | `×4` | 5 cartes de même enseigne |
| **Full** | `×4` | Brelan + Paire |
| **Carré** | `×5` | 4 cartes de même valeur |
| **Quinte Flush** | `×5` | Suite + Couleur (5 cartes) |

---

## 3. Tableau de progression (Niveaux 1 à 20)

| Niv. | BM | Plafond Mult. | Défausses | Charges Deck | Slots Jokers | Capacités |
| :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| 1 | +2 | `×2` | 2 | — | 0 | Sabot du Croupier, Coup de Main, Défausse tactique, Maîtrise d'armes (2) |
| 2 | +2 | `×2` | 2 | — | **1** | Reliques de Joker, Coup d'Œil du Croupier |
| 3 | +2 | `×2` | 2 | **2** | 1 | **Choix du Deck (Sous-classe)**, Charges de Deck |
| 4 | +2 | `×2` | 2 | 2 | 1 | Amélioration de caractéristiques (ou Don) |
| 5 | +3 | **`×3`** | **3** | 2 | 1 | Attaque supplémentaire |
| 6 | +3 | `×3` | 3 | **3** | **2** | Capacité de Deck (niv. 6) |
| 7 | +3 | `×3` | 3 | 3 | 2 | Esquive du Joueur |
| 8 | +3 | `×3` | 3 | 3 | 2 | Amélioration de caractéristiques |
| 9 | +4 | `×3` | **4** | 3 | 2 | Main Chaude (Carte Sauvage) |
| 10 | +4 | `×3` | 4 | **4** | 2 | Capacité de Deck (niv. 10) |
| 11 | +4 | **`×4`** | 4 | 4 | **3** | Relique supplémentaire (3e slot) |
| 12 | +4 | `×4` | 4 | 4 | 3 | Amélioration de caractéristiques |
| 13 | +5 | `×4` | **5** | 4 | 3 | Mise Doublée (Double Down) |
| 14 | +5 | `×4` | 5 | **5** | 3 | Capacité de Deck (niv. 14) |
| 15 | +5 | `×4` | 5 | 5 | **4** | Sang-Froid (JS Sagesse) |
| 16 | +5 | `×4` | 5 | 5 | 4 | Amélioration de caractéristiques |
| 17 | +6 | **`×5`** | **6** | 5 | 4 | Maîtrise du Sabot |
| 18 | +6 | `×5` | 6 | **6** | **5** | Main de Maître (5e slot de Joker) |
| 19 | +6 | `×5` | 6 | 6 | 5 | Don Épique |
| 20 | +6 | `×5` (`×7` Tapis) | 6 | 6 | 5 | **Tapis ! (All-In)** |

---

## 4. Les 4 Decks (Sous-classes — Niv. 3, 6, 10, 14)

- **Deck Mêlée (Lames / Fer)** : Armures intermédiaires, boucliers, armes martiales ; dégâts physiques d'arme, *Enchaînement*, *Frappe d'Acier (♠)*, *Tourbillon de Lames*, *Exécution Royale*.
- **Deck Magie (Arcane / Chaos)** : *Trait Arcanique* (1d10 Force, 60 ft, CHA), *Résonance d'Enseigne* (♠ Nécrotique, ♥ Feu, ♦ Foudre, ♣ Force), *Surcharge Élémentaire*, *Cascade Arcanique*, *Singularité du Chaos*.
- **Deck Support (Atouts / Contrôle)** : *Atout Tactique* (+CA temporaire & Avantage allié OU malus `-1d4` à `-1d8` ennemi), *Redistribution* (repositionnement sans AO), *Coup de Bluff* (buff + malus simultanés), *Maître de la Table*.
- **Deck Soins (Cœurs / Grâce)** : *Grâce du Cœur* (PV rendus / excédent en PV temporaires), *Purification Cardiaque* (retrait d'états), *Battement Partagé* (PV temp. par ♥), *Miracle Royal* (soin de zone + retrait de 2 états).
