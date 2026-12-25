$utf8NoBom = New-Object System.Text.UTF8Encoding $false
function Write-Json($path, $obj) {
  $json = $obj | ConvertTo-Json -Depth 14
  [System.IO.File]::WriteAllText((Join-Path (Get-Location) $path), $json, $utf8NoBom)
}

# 1. Append Fiel-Lame folders to src/packs/class-features/_folders.json
$existingFolders = Get-Content "src\packs\class-features\_folders.json" -Raw -Encoding UTF8 | ConvertFrom-Json
$flFolders = @(
  @{ _id = "fldFlBase0000001"; name = "Fiel-Lame (Classe de base)"; type = "Item"; color = "#991b1b"; sorting = "m"; folder = $null },
  @{ _id = "fldFlMove0000001"; name = "Fiel-Lame — Techniques Démoniaques"; type = "Item"; color = "#c2410c"; sorting = "m"; folder = $null },
  @{ _id = "fldFlVirt0000001"; name = "Voie du Virtuose (Dante)"; type = "Item"; color = "#b91c1c"; sorting = "m"; folder = $null },
  @{ _id = "fldFlNean0000001"; name = "Voie du Néant (Vergil)"; type = "Item"; color = "#1d4ed8"; sorting = "m"; folder = $null },
  @{ _id = "fldFlCata0000001"; name = "Voie du Catalyseur (Nero)"; type = "Item"; color = "#0f766e"; sorting = "m"; folder = $null },
  @{ _id = "fldFlGrim0000001"; name = "Voie du Grimoire (V)"; type = "Item"; color = "#6b21a8"; sorting = "m"; folder = $null }
)
$allFolders = @($existingFolders | Where-Object { $_._id -notlike "fldFl*" }) + $flFolders
Write-Json "src\packs\class-features\_folders.json" $allFolders

function New-Feat($id, $name, $img, $folder, $req, $desc, $activities = @{}, $identifier = "") {
  return @{
    _id = $id
    name = $name
    type = "feat"
    img = $img
    folder = $folder
    system = @{
      description = @{ value = $desc; chat = "" }
      identifier = $identifier
      requirements = $req
      type = @{ value = "class"; subtype = "" }
      activities = $activities
    }
    effects = @()
  }
}

$hudActivity = @{
  actFlStyleHud001 = @{
    _id = "actFlStyleHud001"
    type = "utility"
    name = "Ouvrir le HUD Fiel-Lame"
    activation = @{ type = "special"; value = $null; condition = "" }
    consumption = @{ targets = @(); scaling = @{ allowed = $false } }
    roll = @{ prompt = $false; visible = $false; formula = ""; name = "" }
  }
}
$tauntActivity = @{
  actFlTaunt000001 = @{
    _id = "actFlTaunt000001"
    type = "utility"
    name = "Provocation (Taunt)"
    activation = @{ type = "bonus"; value = 1; condition = "" }
    consumption = @{ targets = @(); scaling = @{ allowed = $false } }
    roll = @{ prompt = $false; visible = $false; formula = ""; name = "" }
  }
}
$dtActivity = @{
  actFlDevTrig0001 = @{
    _id = "actFlDevTrig0001"
    type = "utility"
    name = "Activer / Couper Devil Trigger"
    activation = @{ type = "bonus"; value = 1; condition = "Min. 3 runes DT" }
    consumption = @{ targets = @(); scaling = @{ allowed = $false } }
    roll = @{ prompt = $false; visible = $false; formula = ""; name = "" }
  }
}
$sdtActivity = @{
  actFlSinDevT0001 = @{
    _id = "actFlSinDevT0001"
    type = "utility"
    name = "Activer Sin Devil Trigger"
    activation = @{ type = "bonus"; value = 1; condition = "Jauge pleine (10 runes)" }
    consumption = @{ targets = @(); scaling = @{ allowed = $false } }
    roll = @{ prompt = $false; visible = $false; formula = ""; name = "" }
  }
}

$flFeats = @(
  # Classe de base (13)
  (New-Feat "flFeat0000000001" "Jauge de Style (D → SSS)" "icons/magic/fire/barrier-wall-flame-ring-yellow.webp" "fldFlBase0000001" "Fiel-Lame 1" "<p>Vous démarrez chaque combat au rang <strong>D</strong>. Réussir une attaque avec une <strong>arme ou technique différente</strong> de la précédente augmente votre Style de <strong>+1 rang</strong> (anti-spam : répéter la même arme accorde +0). Subir des dégâts fait chuter de <strong>-2 rangs</strong> (<strong>-1</strong> sur JS CON DD 10 ou moitié des dégâts). Finir votre tour sans attaquer ni provoquer fait chuter de <strong>-1 rang</strong>. Cliquez sur <em>Utiliser</em> pour ouvrir le HUD Fiel-Lame.</p>" $hudActivity "jauge-de-style"),
  (New-Feat "flFeat0000000002" "Arsenal Fluide" "icons/skills/melee/blade-tips-double-blue.webp" "fldFlBase0000001" "Fiel-Lame 1" "<p>Vous bénéficiez de <strong>dégainages/rengainages gratuits</strong> à chaque tour pour enchaîner vos armes au cœur du combo : <strong>2/tour</strong> (niv. 1), <strong>3/tour</strong> (niv. 5), <strong>illimités</strong> (niv. 11). Vous maîtrisez également <strong>3 Bottes d'arme (Weapon Masteries 5.5)</strong> (4 au niv. 5, 5 au niv. 11, 6 au niv. 17).</p>" @{} "arsenal-fluide"),
  (New-Feat "flFeat0000000003" "Provocation (Taunt)" "icons/skills/social/peace-luck-insult.webp" "fldFlBase0000001" "Fiel-Lame 1" "<p>Par une <strong>Action bonus</strong>, provoquez vos adversaires : vous gagnez <strong>+1 rang de Style</strong> (ou <strong>+2 rangs</strong> si au moins 2 ennemis sont à portée de mêlée) et +1 rune DT, mais la prochaine attaque ennemie contre vous bénéficie de l'<strong>Avantage</strong>.</p>" $tauntActivity "provocation-fl"),
  (New-Feat "flFeat0000000004" "Synergie Critique" "icons/skills/melee/blood-slash-foam-red.webp" "fldFlBase0000001" "Fiel-Lame 1" "<p>Lorsque vous infligez un <strong>coup critique</strong> avec une arme, votre prochaine attaque effectuée avec une <strong>arme différente</strong> avant la fin de votre tour suivant bénéficie automatiquement de l'<strong>Avantage</strong>.</p>" @{} "synergie-critique"),
  (New-Feat "flFeat0000000005" "Devil Trigger (DT)" "icons/creatures/magical/spirit-fire-orange.webp" "fldFlBase0000001" "Fiel-Lame 2" "<p>Vous débloquez votre jauge de <strong>Runes de DT</strong> (max 4 niv. 2, 6 niv. 5, 8 niv. 11, 10 niv. 17), générée via vos attaques stylées (+1 en D–B, +2 en A–S, +3 en SS–SSS) et +1 en subissant des dégâts. Par une <strong>Action bonus</strong> (min. 3 runes), activez le DT (draine 2 runes au début de chaque tour ; désactivation gratuite) : <strong>régénération de PV</strong> en début de tour (max Mod. CHA/CON), <strong>+10 ft vitesse</strong>, <strong>+1d6 dégâts démoniaques</strong> par attaque d'arme.</p>" $dtActivity "devil-trigger-fl"),
  (New-Feat "flFeat0000000006" "Étincelle Démoniaque" "icons/magic/lightning/bolt-blue.webp" "fldFlBase0000001" "Fiel-Lame 2" "<p>Chaque <strong>Repos court ou long</strong> charge une réserve latente : vous commencez automatiquement votre prochain combat avec <strong>2 runes de DT</strong> (non cumulable au-delà de 2 au démarrage).</p>" @{} "etincelle-demoniaque"),
  (New-Feat "flFeat0000000007" "Attaque supplémentaire" "icons/skills/melee/blade-tips-triple-steel.webp" "fldFlBase0000001" "Fiel-Lame 5" "<p>Vous pouvez attaquer <strong>deux fois</strong> au lieu d'une lorsque vous effectuez l'action Attaquer durant votre tour. Combiné à <em>Arsenal Fluide</em>, vous pouvez changer d'arme entre chaque attaque pour grimper en Style.</p>" @{} "attaque-supp-fl"),
  (New-Feat "flFeat0000000008" "Acrobatie Infernale" "icons/skills/movement/feet-winged-boots-glowing-yellow.webp" "fldFlBase0000001" "Fiel-Lame 7" "<p>Vous ne subissez aucun dégât de chute jusqu'à 60 ft, gagnez la capacité de <strong>Double Saut Arcanique</strong> (saut de 15 ft en plein air 1×/tour) et bénéficiez de l'Avantage aux jets de sauvegarde de Dextérité contre les effets visibles tant que votre Style est au moins <strong>B</strong>.</p>" @{} "acrobatie-infernale"),
  (New-Feat "flFeat0000000009" "Fureur Ininterrompue" "icons/magic/control/buff-luck-fortune-gold.webp" "fldFlBase0000001" "Fiel-Lame 9" "<p>Vous ajoutez votre <strong>Mod. CHA</strong> aux jets de sauvegarde de Constitution effectués pour limiter la chute de Style lorsque vous encaissez des dégâts. De plus, votre Dé de Style peut s'appliquer sur une seconde cible si vous effectuez un coup critique.</p>" @{} "fureur-ininterrompue"),
  (New-Feat "flFeat0000000010" "Tempo Impitoyable" "icons/magic/lightning/bolt-forked-blue-yellow.webp" "fldFlBase0000001" "Fiel-Lame 11" "<p>Vos changements d'arme gratuits deviennent <strong>illimités</strong>. Lorsque vous atteignez le rang <strong>S</strong> ou supérieur, vous pouvez dépenser 1 rune de DT pour effectuer une attaque d'arme supplémentaire en Action bonus.</p>" @{} "tempo-impitoyable"),
  (New-Feat "flFeat0000000011" "Présence du Chasseur" "icons/magic/perception/eye-ringed-glow-angry-teal.webp" "fldFlBase0000001" "Fiel-Lame 13" "<p>Vous gagnez la maîtrise des jets de sauvegarde de <strong>Sagesse</strong>. Lorsqu'une créature vous rate en mêlée pendant que vous êtes en rang <strong>A+</strong>, vous gagnez +1 rune de DT (1×/round).</p>" @{} "presence-du-chasseur"),
  (New-Feat "flFeat0000000012" "Sin Devil Trigger (SDT)" "icons/magic/fire/blast-jet-stream-embers-orange.webp" "fldFlBase0000001" "Fiel-Lame 17" "<p>Par une <strong>Action bonus</strong> avec une jauge pleine (<strong>10 runes</strong>), entrez en forme apocalyptique pendant <strong>2 tours</strong> : <strong>Vol 60 ft</strong>, <strong>+2d8 dégâts démoniaques</strong> par attaque, résistances physiques/élémentaires et accès à une frappe de zone dévastatrice (6d10 Force/Feu, rayon 20 ft, JS DEX). <strong>Contrecoup :</strong> à la fin des 2 tours, DT à 0, Style retombé à D, et impossible de générer du DT jusqu'au début du tour suivant.</p>" $sdtActivity "sin-devil-trigger-fl"),
  (New-Feat "flFeat0000000013" "Légende Vivante (SSS)" "icons/magic/control/buff-luck-fortune-rainbow.webp" "fldFlBase0000001" "Fiel-Lame 20" "<p>Votre DEX (ou FOR) et votre CHA augmentent de <strong>+2</strong> (max 22). Vous démarrez chaque combat directement au rang <strong>C</strong>, et lorsque vous atteignez le rang <strong>SSS</strong>, votre premier Finisher de sous-classe du combat ne coûte aucune rune de DT.</p>" @{} "legende-vivante-fl"),

  # 10 Techniques Démoniaques (Moveset)
  (New-Feat "flMove0000000001" "Dard Perforant (Stinger)" "icons/skills/melee/blade-tip-energy-green.webp" "fldFlMove0000001" "Moveset — 1 DT" "<p><strong>Coût :</strong> 1 rune DT (remplace 1 attaque). Foncez de 20 ft en ligne droite sans attaque d'opportunité et portez une estocade : +1d8 dégâts perforants et repousse la cible de 10 ft (JS FOR ou <em>À terre</em>).</p>" @{} "move-stinger"),
  (New-Feat "flMove0000000002" "Ascension (High Time)" "icons/skills/movement/arrow-upward-yellow.webp" "fldFlMove0000001" "Moveset — 1 DT" "<p><strong>Coût :</strong> 1 rune DT (remplace 1 attaque). Frappe ascendante qui projette une cible (Taille G max) à 10 ft en l'air (JS FOR) ; vous pouvez sauter avec elle pour enchaîner vos attaques aériennes avec Avantage.</p>" @{} "move-high-time"),
  (New-Feat "flMove0000000003" "Plongée Météore (Helm Breaker)" "icons/magic/fire/beam-jet-stream-yellow.webp" "fldFlMove0000001" "Moveset — 1 DT" "<p><strong>Coût :</strong> 1 rune DT (en l'air ou après un saut). Frappe plongeante qui inflige +2d6 dégâts contondants/tranchants et crée une onde de choc de 5 ft (JS DEX pour moitié).</p>" @{} "move-helm-breaker"),
  (New-Feat "flMove0000000004" "Danse Macabre (Barrage)" "icons/skills/melee/blade-tips-triple-steel.webp" "fldFlMove0000001" "Moveset — 2 DT" "<p><strong>Coût :</strong> 2 runes DT (Action Bonus, rang B+). Déchaînez 2 frappes rapides avec une arme légère/différente (dégâts de l'arme sans modificateur, mais compte comme technique distincte pour le Style).</p>" @{} "move-danse-macabre"),
  (New-Feat "flMove0000000005" "Pas d'Air (Air Hike)" "icons/skills/movement/feet-winged-boots-blue.webp" "fldFlMove0000001" "Moveset — Tactique" "<p><strong>Coût :</strong> 1×/tour (gratuit dès le niv. 7 ou 1 DT avant). Plateforme arcanique sous vos pieds en plein saut : +15 ft de bond ou changement de direction aérien, ignorant le terrain difficile.</p>" @{} "move-air-hike"),
  (New-Feat "flMove0000000006" "Onde Tranchante (Drive)" "icons/magic/lightning/bolt-beam-strike-blue.webp" "fldFlMove0000001" "Moveset — 2 DT" "<p><strong>Coût :</strong> 2 runes DT (Action, niv. 5+). Projetez une lame d'énergie sur une ligne de 30 ft × 5 ft : 3d8 + Mod. CHA dégâts de Force (JS DEX DD Fiel-Lame pour moitié).</p>" @{} "move-drive"),
  (New-Feat "flMove0000000007" "Roulade Fantôme (Table Hopper)" "icons/magic/defensive/illusion-evasion-echo-purple.webp" "fldFlMove0000001" "Moveset — 1 DT" "<p><strong>Coût :</strong> 1 rune DT (Réaction sur attaque ratée ou JS DEX). Glissez immédiatement de 10 ft sans attaque d'opportunité et gagnez +1 rang de Style (1×/round).</p>" @{} "move-table-hopper"),
  (New-Feat "flMove0000000008" "Pluie de Balles (Rainstorm)" "icons/magic/lightning/bolt-forked-blue-yellow.webp" "fldFlMove0000001" "Moveset — 2 DT" "<p><strong>Coût :</strong> 2 runes DT (Action, en l'air, niv. 5+). Enchaînez des tirs en spirale dans un cylindre de 10 ft sous vous : 3d6 + Mod. DEX dégâts perforants/force (JS DEX pour moitié).</p>" @{} "move-rainstorm"),
  (New-Feat "flMove0000000009" "Impact Sismique (Real Impact)" "icons/magic/fire/blast-jet-stream-embers-orange.webp" "fldFlMove0000001" "Moveset — 3 DT" "<p><strong>Coût :</strong> 3 runes DT (Action, niv. 11+, rang A+). Uppercut dévastateur en mêlée : dégâts de l'arme + 5d8 Feu/Force et projette la cible de 20 ft (<em>Étourdi</em> jusqu'à la fin de son tour sur JS CON raté).</p>" @{} "move-real-impact"),
  (New-Feat "flMove0000000010" "Rupture Démoniaque (Showdown)" "icons/magic/fire/dagger-rune-enchant-blue-gray.webp" "fldFlMove0000001" "Moveset — 4 DT" "<p><strong>Coût :</strong> 4 runes DT (Action, niv. 15+, rang S+). Enchaînement de 3 frappes automatiques sur une cible avec 3 armes différentes ; chaque touche ajoute votre Dé de Style.</p>" @{} "move-showdown"),

  # Voie du Virtuose (Dante) — 5 capacités
  (New-Feat "flVirFeat0000003" "Quatre Stances du Virtuose" "icons/weapons/swords/sword-guard-flanged-purple.webp" "fldFlVirt0000001" "Voie du Virtuose 3" "<p>Au début de votre tour (ou 1×/tour gratuitement), choisissez une Stance : <strong>Faucon</strong> (AB : téléportation 15 ft), <strong>Garde Royale</strong> (Réaction : réduit dégâts de 1d8 + Mod. CHA et stocke 1 charge, max 3), <strong>Maître d'Armes</strong> (+1d6 frappe bonus ou double Botte), <strong>Flingueur</strong> (pas de désavantage à distance en mêlée, tir ricochet).</p>" @{} "virtuose-stances"),
  (New-Feat "flVirFeat0000006" "Libération Royale" "icons/magic/defensive/shield-barrier-deflect-gold.webp" "fldFlVirt0000001" "Voie du Virtuose 6" "<p>En <strong>Garde Royale</strong>, dépensez vos charges stockées sur une frappe de mêlée pour infliger <strong>+2d8 dégâts de Force par charge</strong> (jusqu'à 6d8) et gagner +1 rang de Style. Sous <strong>DT</strong>, vous pouvez changer de Stance 2×/tour.</p>" @{} "virtuose-liberation"),
  (New-Feat "flVirFeat0000010" "Arsenal Infini" "icons/skills/melee/blade-tips-double-blue.webp" "fldFlVirt0000001" "Voie du Virtuose 10" "<p>Lorsque vous changez de Stance et d'arme dans le même tour, votre première attaque gagne <strong>+1d8 dégâts élémentaires</strong> (Feu, Foudre ou Force) et génère +1 rune DT supplémentaire (1×/tour).</p>" @{} "virtuose-arsenal"),
  (New-Feat "flVirFeat0000014" "Maîtrise Quadruple" "icons/magic/defensive/shield-barrier-blades-teal.webp" "fldFlVirt0000001" "Voie du Virtuose 14" "<p>Sous <strong>Devil Trigger</strong>, vous bénéficiez simultanément des bonus passifs de <strong>deux Stances</strong> de votre choix, et votre <em>Garde Royale</em> réduit les dégâts de 2d8 + Mod. CHA.</p>" @{} "virtuose-maitrise"),
  (New-Feat "flVirFeat0000017" "Finisher SSS : Jugement du Virtuose" "icons/magic/fire/beam-jet-stream-yellow.webp" "fldFlVirt0000001" "Voie du Virtuose 17" "<p><strong>Prérequis :</strong> Rang <strong>SSS</strong> (Action, 4 DT). Vous traversez le champ de bataille (40 ft) en activant vos 4 Stances : toutes les créatures hostiles dans un rayon de 15 ft subissent <strong>10d10 dégâts de Force/Feu</strong> (JS DEX pour moitié) et vous regagnez 2 charges de Garde Royale.</p>" @{} "virtuose-finisher"),

  # Voie du Néant (Vergil) — 5 capacités
  (New-Feat "flNeaFeat0000003" "Jauge de Concentration & Lames Spectrales" "icons/magic/fire/dagger-rune-enchant-blue-gray.webp" "fldFlNean0000001" "Voie du Néant 3" "<p>Votre <strong>Concentration (0–3)</strong> monte de +1 à chaque tour où vous touchez sans rater ni subir de dégâts (et baisse de -1 si vous ratez ou subissez des dégâts). À Concentration 2+, votre portée de mêlée augmente de +5 ft. <strong>Lames Spectrales (Action Bonus, 1 DT) :</strong> lancez 2 lames d'énergie à 60 ft (1d6 Force chacune, marque la cible pour téléportation).</p>" @{} "neant-concentration"),
  (New-Feat "flNeaFeat0000006" "Entaille Dimensionnelle (Judgement Cut)" "icons/magic/lightning/bolt-beam-strike-blue.webp" "fldFlNean0000001" "Voie du Néant 6" "<p>Dépensez <strong>2 runes DT</strong> (Action ou remplace 1 attaque) : ouvrez une sphère tranchante de 10 ft à 60 ft (3d8 + Mod. CHA dégâts de Force, JS DEX pour moitié). Sous <strong>DT</strong> ou à Concentration 3, la zone passe à 15 ft et inflige +1d8.</p>" @{} "neant-entaille"),
  (New-Feat "flNeaFeat0000010" "Pas du Néant & Garde Spectrale" "icons/magic/defensive/illusion-evasion-echo-purple.webp" "fldFlNean0000001" "Voie du Néant 10" "<p>En <strong>Réaction</strong> (1 DT), téléportez-vous à 5 ft d'une cible marquée par une Lame Spectrale ou invoquez un anneau de lames (+3 CA jusqu'au début de votre tour, 1d6 Force aux attaquants en mêlée).</p>" @{} "neant-pas"),
  (New-Feat "flNeaFeat0000014" "Doppelgänger d'Ombre" "icons/magic/defensive/barrier-shield-dome-blue-purple.webp" "fldFlNean0000001" "Voie du Néant 14" "<p>Sous <strong>Devil Trigger</strong> (ou 2 DT), manifestez un clone spectral qui répète votre première attaque d'arme du tour (dégâts de Force, compte comme arme différente pour l'anti-spam !).</p>" @{} "neant-doppelganger"),
  (New-Feat "flNeaFeat0000017" "Finisher SSS : Jugement Final (JCE)" "icons/magic/lightning/bolt-forked-blue-yellow.webp" "fldFlNean0000001" "Voie du Néant 17" "<p><strong>Prérequis :</strong> Rang <strong>SSS</strong> et Concentration 3 (Action, 4 DT). Vous fendez l'espace dans un rayon de 30 ft autour de vous : jusqu'à 6 cibles subissent <strong>12d8 dégâts de Force</strong> (JS CON pour moitié) et leur vitesse tombe à 0 jusqu'à la fin de leur tour.</p>" @{} "neant-finisher"),

  # Voie du Catalyseur (Nero) — 5 capacités
  (New-Feat "flCatFeat0000003" "Bras Démoniaque (Buster) & Surcharge (Exceed)" "icons/skills/melee/blood-slash-foam-red.webp" "fldFlCata0000001" "Voie du Catalyseur 3" "<p><strong>Grappin / Buster (1 DT) :</strong> attirez une cible (Taille M max) de 20 ft vers vous, ou attirez-vous vers une cible Taille G+, puis projetez-la (2d8 + Mod. FOR/CHA contondant + <em>À terre</em> sur JS FOR raté). <strong>Surcharge (Exceed, Action Bonus) :</strong> chargez 1 niveau d'Exceed (max 3) ; votre prochaine attaque d'arme dépense les niveaux pour +1d6 Feu par niveau (max +3d6).</p>" @{} "catalyseur-buster"),
  (New-Feat "flCatFeat0000006" "MAX-Act (Rythme Parfait)" "icons/magic/fire/barrier-wall-flame-ring-yellow.webp" "fldFlCata0000001" "Voie du Catalyseur 6" "<p>Lorsque vous réussissez un coup critique ou battez la CA d'une cible de 5+, vous gagnez gratuitement <strong>+1 niveau d'Exceed</strong> (ou +2 sous DT) sans utiliser votre Action bonus.</p>" @{} "catalyseur-max-act"),
  (New-Feat "flCatFeat0000010" "Briseur de Colosse" "icons/skills/melee/blade-tips-triple-steel.webp" "fldFlCata0000001" "Voie du Catalyseur 10" "<p>Votre <em>Buster</em> fonctionne désormais jusqu'aux créatures de taille <strong>Très Grande (TG)</strong>, inflige <strong>4d8</strong> dégâts contondants et ignore les résistances aux dégâts physiques. Sous <strong>DT</strong>, le Buster ne coûte plus que 0 DT (1×/tour).</p>" @{} "catalyseur-colosse"),
  (New-Feat "flCatFeat0000014" "Ailes du Catalyseur" "icons/skills/movement/feet-winged-boots-glowing-yellow.webp" "fldFlCata0000001" "Voie du Catalyseur 14" "<p>Sous <strong>Devil Trigger</strong>, deux bras spectraux jaillissent de votre dos : +1 attaque de griffe spectrale gratuite par tour (1d10 + Mod. CHA Force, compte comme arme différente) et vitesse de vol de 30 ft.</p>" @{} "catalyseur-ailes"),
  (New-Feat "flCatFeat0000017" "Finisher SSS : Buster Apocalyptique" "icons/magic/fire/blast-jet-stream-embers-orange.webp" "fldFlCata0000001" "Voie du Catalyseur 17" "<p><strong>Prérequis :</strong> Rang <strong>SSS</strong> (Action, 4 DT). Saisissez une cible (jusqu'à Gigantesque) et écrasez-la dans une explosion d'Exceed : <strong>10d10 + 3d6 Feu</strong> (JS FOR pour moitié, <em>Étourdi</em> 1 tour en cas d'échec) + onde de choc 4d8 dans un rayon de 15 ft.</p>" @{} "catalyseur-finisher"),

  # Voie du Grimoire (V) — 5 capacités
  (New-Feat "flGriFeat0000003" "Familiers d'Ombre & Échec et Mat (Checkmate)" "icons/sundries/gaming/card-astronomy-pink.webp" "fldFlGrim0000001" "Voie du Grimoire 3" "<p>Vous manifestez <strong>2 Familiers</strong> (<em>Ombre</em> en mêlée 1d8 tranchant ; <em>Foudre</em> à distance 60 ft 1d8 foudre, utilisant votre bonus d'attaque CHA). Leurs attaques font monter votre <strong>Jauge de Style</strong> (en alternant Ombre/Foudre !), mais <strong>ne peuvent réduire une cible en dessous de 1 PV</strong>. Vous devez porter le coup de grâce en mêlée (<em>Checkmate</em>) pour achever une cible à ≤ Mod. CHA × 2 PV (téléportation 20 ft incluse + +2 runes DT).</p>" @{} "grimoire-familiers"),
  (New-Feat "flGriFeat0000006" "Lecture du Grimoire" "icons/sundries/books/book-open-purple.webp" "fldFlGrim0000001" "Voie du Grimoire 6" "<p>Par une <strong>Action</strong> (ou Action bonus si vous n'avez pas bougé), lisez votre Grimoire : gagnez immédiatement <strong>+2 runes de DT</strong> (ou +3 si un Familier a touché ce tour) et maintenez votre Style actif.</p>" @{} "grimoire-lecture"),
  (New-Feat "flGriFeat0000010" "Promotion Démoniaque" "icons/magic/defensive/barrier-shield-dome-blue-purple.webp" "fldFlGrim0000001" "Voie du Grimoire 10" "<p>Sous <strong>Devil Trigger</strong>, vos deux Familiers gagnent +1d6 dégâts nécrotiques/foudre et attaquent automatiquement de manière autonome (chacun porte 1 attaque sans consommer votre Action bonus).</p>" @{} "grimoire-promotion"),
  (New-Feat "flGriFeat0000014" "Cauchemar (Colosse d'Ombre)" "icons/creatures/magical/spirit-fire-orange.webp" "fldFlGrim0000001" "Voie du Grimoire 14" "<p>Lorsque vous activez votre <strong>Devil Trigger</strong> (ou dépensez 3 DT), vous invoquez un <strong>Colosse d'Ombre</strong> (Taille G) qui tombe du ciel : rayon 15 ft, 5d8 dégâts de Force (JS DEX pour moitié) et attaque en mêlée (2d10 + Mod. CHA Force).</p>" @{} "grimoire-cauchemar"),
  (New-Feat "flGriFeat0000017" "Finisher SSS : Échec et Mat Royal" "icons/sundries/gaming/chess-king-gray.webp" "fldFlGrim0000001" "Voie du Grimoire 17" "<p><strong>Prérequis :</strong> Rang <strong>SSS</strong> (Action, 4 DT). Vos Familiers et votre Colosse déchaînent un barrage synchronisé dans un rayon de 30 ft (<strong>8d10 Force/Foudre</strong>, JS DEX pour moitié), puis vous vous téléportez successivement sur jusqu'à 3 ennemis affaiblis pour exécuter <em>Checkmate</em> (+4d8 chacun).</p>" @{} "grimoire-finisher")
)

foreach ($f in $flFeats) {
  Write-Json "src\packs\class-features\$($f._id).json" $f
}

# 2. Create the Fiel-Lame Class Document (1-20)
$flClass = @{
  _id = "clsFielLame00001"
  name = "Fiel-Lame"
  type = "class"
  img = "icons/weapons/swords/sword-guard-flanged-purple.webp"
  system = @{
    description = @{
      value = "<p><em>« Ce n'est pas de tuer le démon qui compte. C'est la manière dont tu danses entre ses lames. »</em></p><p>Combattant martial ultra-mobile inspiré de <em>Devil May Cry</em>, basé sur <strong>Dextérité (DEX)</strong> ou <strong>Force (FOR)</strong> + <strong>Charisme (CHA)</strong>. Enchaînez vos armes sans spammer grâce à l'<strong>Arsenal Fluide</strong>, grimpez dans la <strong>Jauge de Style (D → SSS)</strong>, exploitez la <strong>Synergie Critique</strong> et déchaînez votre <strong>Devil Trigger</strong>.</p>"
      chat = ""
    }
    identifier = "fiel-lame"
    hd = @{ denomination = "d10"; spent = 0; additional = "" }
    levels = 1
    primaryAbility = @{ value = @("dex", "str", "cha"); all = $false }
    spellcasting = @{ progression = "none"; ability = "cha" }
    startingEquipment = @()
    wealth = "5d4 * 10"
    advancement = @(
      @{ _id = "advFlHP000000001"; type = "HitPoints"; title = "Points de vie"; icon = "systems/dnd5e/icons/svg/hit-points.svg"; configuration = @{}; value = @{} },
      @{ _id = "advFlSave0000001"; type = "Trait"; level = 1; title = "Jets de sauvegarde"; configuration = @{ allowReplacements = $false; mode = "default"; grants = @("saves:dex", "saves:cha"); choices = @() }; value = @{} },
      @{ _id = "advFlProf0000001"; type = "Trait"; level = 1; title = "Armures & Armes"; configuration = @{ allowReplacements = $false; mode = "default"; grants = @("armor:lgt", "armor:med", "weapons:sim", "weapons:mar"); choices = @() }; value = @{} },
      @{ _id = "advFlSkil0000001"; type = "Trait"; level = 1; title = "Compétences de classe"; configuration = @{ allowReplacements = $false; mode = "default"; grants = @(); choices = @(@{ count = 3; pool = @("skills:acr", "skills:ath", "skills:itm", "skills:prc", "skills:prf", "skills:ste", "skills:arc", "skills:ins") }) }; value = @{} },
      @{
        _id = "advFlScDT0000001"; type = "ScaleValue"; title = "Runes de DT Max"; icon = "icons/creatures/magical/spirit-fire-orange.webp"
        configuration = @{ identifier = "dt-max"; type = "number"; distance = @{ units = "" }; scale = @{ "2" = @{ value = 4 }; "5" = @{ value = 6 }; "11" = @{ value = 8 }; "17" = @{ value = 10 } } }
        value = @{}
      },
      @{
        _id = "advFlScDie000001"; type = "ScaleValue"; title = "Dé de Style Max"; icon = "icons/magic/fire/barrier-wall-flame-ring-yellow.webp"
        configuration = @{ identifier = "style-die"; type = "dice"; distance = @{ units = "" }; scale = @{ "1" = @{ number = 1; faces = 6 }; "5" = @{ number = 1; faces = 10 }; "11" = @{ number = 1; faces = 12 }; "17" = @{ number = 2; faces = 6 } } }
        value = @{}
      },
      @{
        _id = "advFlGrnt0000001"; type = "ItemGrant"; level = 1; title = "Capacités de niveau 1"; icon = "icons/magic/fire/barrier-wall-flame-ring-yellow.webp"
        configuration = @{
          items = @(
            @{ uuid = "Compendium.dnd5e-classes-homebrew.class-features.Item.flFeat0000000001"; optional = $false },
            @{ uuid = "Compendium.dnd5e-classes-homebrew.class-features.Item.flFeat0000000002"; optional = $false },
            @{ uuid = "Compendium.dnd5e-classes-homebrew.class-features.Item.flFeat0000000003"; optional = $false },
            @{ uuid = "Compendium.dnd5e-classes-homebrew.class-features.Item.flFeat0000000004"; optional = $false }
          ); optional = $false; spell = $null
        }; value = @{}
      },
      @{
        _id = "advFlGrnt0000002"; type = "ItemGrant"; level = 2; title = "Devil Trigger & Étincelle Démoniaque"; icon = "icons/creatures/magical/spirit-fire-orange.webp"
        configuration = @{
          items = @(
            @{ uuid = "Compendium.dnd5e-classes-homebrew.class-features.Item.flFeat0000000005"; optional = $false },
            @{ uuid = "Compendium.dnd5e-classes-homebrew.class-features.Item.flFeat0000000006"; optional = $false }
          ); optional = $false; spell = $null
        }; value = @{}
      },
      @{ _id = "advFlSubc0000003"; type = "Subclass"; level = 3; title = "Voie du Fiel-Lame (Sous-classe)"; icon = "icons/weapons/swords/sword-guard-flanged-purple.webp"; configuration = @{}; value = @{} },
      @{ _id = "advFlASI00000004"; type = "AbilityScoreImprovement"; level = 4; title = "Amélioration de caractéristiques"; icon = "icons/magic/symbols/triangle-glowing-green.webp"; configuration = @{ cap = 2; fixed = @{}; locked = @(); max = 20; points = 2; recommendation = $null }; value = @{} },
      @{ _id = "advFlGrnt0000005"; type = "ItemGrant"; level = 5; title = "Attaque supplémentaire"; icon = "icons/skills/melee/blade-tips-triple-steel.webp"; configuration = @{ items = @(@{ uuid = "Compendium.dnd5e-classes-homebrew.class-features.Item.flFeat0000000007"; optional = $false }); optional = $false; spell = $null }; value = @{} },
      @{ _id = "advFlGrnt0000007"; type = "ItemGrant"; level = 7; title = "Acrobatie Infernale"; icon = "icons/skills/movement/feet-winged-boots-glowing-yellow.webp"; configuration = @{ items = @(@{ uuid = "Compendium.dnd5e-classes-homebrew.class-features.Item.flFeat0000000008"; optional = $false }); optional = $false; spell = $null }; value = @{} },
      @{ _id = "advFlASI00000008"; type = "AbilityScoreImprovement"; level = 8; title = "Amélioration de caractéristiques"; icon = "icons/magic/symbols/triangle-glowing-green.webp"; configuration = @{ cap = 2; fixed = @{}; locked = @(); max = 20; points = 2; recommendation = $null }; value = @{} },
      @{ _id = "advFlGrnt0000009"; type = "ItemGrant"; level = 9; title = "Fureur Ininterrompue"; icon = "icons/magic/control/buff-luck-fortune-gold.webp"; configuration = @{ items = @(@{ uuid = "Compendium.dnd5e-classes-homebrew.class-features.Item.flFeat0000000009"; optional = $false }); optional = $false; spell = $null }; value = @{} },
      @{ _id = "advFlGrnt0000011"; type = "ItemGrant"; level = 11; title = "Tempo Impitoyable"; icon = "icons/magic/lightning/bolt-forked-blue-yellow.webp"; configuration = @{ items = @(@{ uuid = "Compendium.dnd5e-classes-homebrew.class-features.Item.flFeat0000000010"; optional = $false }); optional = $false; spell = $null }; value = @{} },
      @{ _id = "advFlASI00000012"; type = "AbilityScoreImprovement"; level = 12; title = "Amélioration de caractéristiques"; icon = "icons/magic/symbols/triangle-glowing-green.webp"; configuration = @{ cap = 2; fixed = @{}; locked = @(); max = 20; points = 2; recommendation = $null }; value = @{} },
      @{ _id = "advFlSave0000013"; type = "Trait"; level = 13; title = "Présence du Chasseur (JS Sagesse)"; configuration = @{ allowReplacements = $false; mode = "default"; grants = @("saves:wis"); choices = @() }; value = @{} },
      @{ _id = "advFlGrnt0000013"; type = "ItemGrant"; level = 13; title = "Présence du Chasseur"; icon = "icons/magic/perception/eye-ringed-glow-angry-teal.webp"; configuration = @{ items = @(@{ uuid = "Compendium.dnd5e-classes-homebrew.class-features.Item.flFeat0000000011"; optional = $false }); optional = $false; spell = $null }; value = @{} },
      @{ _id = "advFlASI00000016"; type = "AbilityScoreImprovement"; level = 16; title = "Amélioration de caractéristiques"; icon = "icons/magic/symbols/triangle-glowing-green.webp"; configuration = @{ cap = 2; fixed = @{}; locked = @(); max = 20; points = 2; recommendation = $null }; value = @{} },
      @{ _id = "advFlGrnt0000017"; type = "ItemGrant"; level = 17; title = "Sin Devil Trigger"; icon = "icons/magic/fire/blast-jet-stream-embers-orange.webp"; configuration = @{ items = @(@{ uuid = "Compendium.dnd5e-classes-homebrew.class-features.Item.flFeat0000000012"; optional = $false }); optional = $false; spell = $null }; value = @{} },
      @{ _id = "advFlASI00000019"; type = "AbilityScoreImprovement"; level = 19; title = "Don Épique / Amélioration"; icon = "icons/magic/symbols/triangle-glowing-green.webp"; configuration = @{ cap = 2; fixed = @{}; locked = @(); max = 20; points = 2; recommendation = $null }; value = @{} },
      @{ _id = "advFlGrnt0000020"; type = "ItemGrant"; level = 20; title = "Légende Vivante (SSS)"; icon = "icons/magic/control/buff-luck-fortune-rainbow.webp"; configuration = @{ items = @(@{ uuid = "Compendium.dnd5e-classes-homebrew.class-features.Item.flFeat0000000013"; optional = $false }); optional = $false; spell = $null }; value = @{} }
    )
  }
  effects = @()
}
Write-Json "src\packs\classes\clsFielLame00001.json" $flClass

# 3. Create the 4 Subclasses (Voies)
function New-Voie($id, $name, $identifier, $img, $desc, $grants) {
  $advs = @()
  foreach ($g in $grants) {
    $advs += @{
      _id = $g.advId; type = "ItemGrant"; level = $g.lvl; title = $g.title; icon = $g.icon
      configuration = @{ items = @(@{ uuid = "Compendium.dnd5e-classes-homebrew.class-features.Item.$($g.featId)"; optional = $false }); optional = $false; spell = $null }
      value = @{}
    }
  }
  return @{
    _id = $id; name = $name; type = "subclass"; img = $img
    system = @{
      description = @{ value = $desc; chat = "" }
      identifier = $identifier; classIdentifier = "fiel-lame"
      spellcasting = @{ progression = "none"; ability = "cha" }
      advancement = $advs
    }
    effects = @()
  }
}

Write-Json "src\packs\subclasses\subVoieVirt00001.json" (New-Voie "subVoieVirt00001" "Voie du Virtuose (Dante)" "voie-du-virtuose" "icons/weapons/swords/sword-guard-flanged-purple.webp" "<p>Polyvalence absolue grâce à 4 Stances interchangeables (Faucon, Garde Royale, Maître d'Armes, Flingueur) et contre-attaque stockée.</p>" @(
  @{ advId = "advVirGrnt000003"; lvl = 3; title = "Quatre Stances du Virtuose"; icon = "icons/weapons/swords/sword-guard-flanged-purple.webp"; featId = "flVirFeat0000003" },
  @{ advId = "advVirGrnt000006"; lvl = 6; title = "Libération Royale"; icon = "icons/magic/defensive/shield-barrier-deflect-gold.webp"; featId = "flVirFeat0000006" },
  @{ advId = "advVirGrnt000010"; lvl = 10; title = "Arsenal Infini"; icon = "icons/skills/melee/blade-tips-double-blue.webp"; featId = "flVirFeat0000010" },
  @{ advId = "advVirGrnt000014"; lvl = 14; title = "Maîtrise Quadruple"; icon = "icons/magic/defensive/shield-barrier-blades-teal.webp"; featId = "flVirFeat0000014" },
  @{ advId = "advVirGrnt000017"; lvl = 17; title = "Finisher SSS : Jugement du Virtuose"; icon = "icons/magic/fire/beam-jet-stream-yellow.webp"; featId = "flVirFeat0000017" }
))

Write-Json "src\packs\subclasses\subVoieNean00001.json" (New-Voie "subVoieNean00001" "Voie du Néant (Vergil)" "voie-du-neant" "icons/magic/fire/dagger-rune-enchant-blue-gray.webp" "<p>Précision chirurgicale et pression via une jauge de Concentration (0–3), Lames Spectrales et Entaille Dimensionnelle.</p>" @(
  @{ advId = "advNeaGrnt000003"; lvl = 3; title = "Concentration & Lames Spectrales"; icon = "icons/magic/fire/dagger-rune-enchant-blue-gray.webp"; featId = "flNeaFeat0000003" },
  @{ advId = "advNeaGrnt000006"; lvl = 6; title = "Entaille Dimensionnelle"; icon = "icons/magic/lightning/bolt-beam-strike-blue.webp"; featId = "flNeaFeat0000006" },
  @{ advId = "advNeaGrnt000010"; lvl = 10; title = "Pas du Néant & Garde Spectrale"; icon = "icons/magic/defensive/illusion-evasion-echo-purple.webp"; featId = "flNeaFeat0000010" },
  @{ advId = "advNeaGrnt000014"; lvl = 14; title = "Doppelgänger d'Ombre"; icon = "icons/magic/defensive/barrier-shield-dome-blue-purple.webp"; featId = "flNeaFeat0000014" },
  @{ advId = "advNeaGrnt000017"; lvl = 17; title = "Finisher SSS : Jugement Final"; icon = "icons/magic/lightning/bolt-forked-blue-yellow.webp"; featId = "flNeaFeat0000017" }
))

Write-Json "src\packs\subclasses\subVoieCata00001.json" (New-Voie "subVoieCata00001" "Voie du Catalyseur (Nero)" "voie-du-catalyseur" "icons/skills/melee/blood-slash-foam-red.webp" "<p>Brutalité rythmique via le Bras Démoniaque (grappin & projection Buster) et la mécanique de Surcharge (Exceed).</p>" @(
  @{ advId = "advCatGrnt000003"; lvl = 3; title = "Bras Démoniaque & Surcharge (Exceed)"; icon = "icons/skills/melee/blood-slash-foam-red.webp"; featId = "flCatFeat0000003" },
  @{ advId = "advCatGrnt000006"; lvl = 6; title = "MAX-Act"; icon = "icons/magic/fire/barrier-wall-flame-ring-yellow.webp"; featId = "flCatFeat0000006" },
  @{ advId = "advCatGrnt000010"; lvl = 10; title = "Briseur de Colosse"; icon = "icons/skills/melee/blade-tips-triple-steel.webp"; featId = "flCatFeat0000010" },
  @{ advId = "advCatGrnt000014"; lvl = 14; title = "Ailes du Catalyseur"; icon = "icons/skills/movement/feet-winged-boots-glowing-yellow.webp"; featId = "flCatFeat0000014" },
  @{ advId = "advCatGrnt000017"; lvl = 17; title = "Finisher SSS : Buster Apocalyptique"; icon = "icons/magic/fire/blast-jet-stream-embers-orange.webp"; featId = "flCatFeat0000017" }
))

Write-Json "src\packs\subclasses\subVoieGrim00001.json" (New-Voie "subVoieGrim00001" "Voie du Grimoire (V)" "voie-du-grimoire" "icons/sundries/books/book-open-purple.webp" "<p>Tactique à distance via 2 Familiers (Ombre & Foudre) qui font grimper le Style, lecture du Grimoire pour charger le DT, et coup de grâce Checkmate en mêlée.</p>" @(
  @{ advId = "advGriGrnt000003"; lvl = 3; title = "Familiers d'Ombre & Checkmate"; icon = "icons/sundries/gaming/card-astronomy-pink.webp"; featId = "flGriFeat0000003" },
  @{ advId = "advGriGrnt000006"; lvl = 6; title = "Lecture du Grimoire"; icon = "icons/sundries/books/book-open-purple.webp"; featId = "flGriFeat0000006" },
  @{ advId = "advGriGrnt000010"; lvl = 10; title = "Promotion Démoniaque"; icon = "icons/magic/defensive/barrier-shield-dome-blue-purple.webp"; featId = "flGriFeat0000010" },
  @{ advId = "advGriGrnt000014"; lvl = 14; title = "Cauchemar (Colosse d'Ombre)"; icon = "icons/creatures/magical/spirit-fire-orange.webp"; featId = "flGriFeat0000014" },
  @{ advId = "advGriGrnt000017"; lvl = 17; title = "Finisher SSS : Échec et Mat Royal"; icon = "icons/sundries/gaming/chess-king-gray.webp"; featId = "flGriFeat0000017" }
))

Write-Output "Generated Fiel-Lame class, 4 Voies, and $($flFeats.Count) features/moveset items!"
