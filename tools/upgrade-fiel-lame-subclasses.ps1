$utf8NoBom = New-Object System.Text.UTF8Encoding $false
function Write-Json($relPath, $obj) {
  [System.IO.File]::WriteAllText((Join-Path (Get-Location) $relPath), ($obj | ConvertTo-Json -Depth 14), $utf8NoBom)
}
function Read-Json($relPath) {
  return Get-Content (Join-Path (Get-Location) $relPath) -Raw -Encoding UTF8 | ConvertFrom-Json
}

function New-Feat($id, $name, $img, $folder, $req, $desc, $activities = @{}, $identifier = "", $uses = $null) {
  $sys = @{
    description = @{ value = $desc; chat = "" }
    identifier = $identifier
    requirements = $req
    type = @{ value = "class"; subtype = "" }
    activities = $activities
  }
  if ($uses) { $sys.uses = $uses }
  return @{ _id = $id; name = $name; type = "feat"; img = $img; folder = $folder; system = $sys; effects = @() }
}

function New-UtilAct($id, $name, $actType, $cond = "", $consumeUses = $false) {
  $targets = if ($consumeUses) { @(@{ type = "itemUses"; target = ""; value = "1"; scaling = @{ mode = "" } }) } else { @() }
  return @{
    _id = $id; type = "utility"; name = $name
    activation = @{ type = $actType; value = 1; condition = $cond }
    consumption = @{ targets = $targets; scaling = @{ allowed = $false } }
    roll = @{ prompt = $false; visible = $false; formula = ""; name = "" }
  }
}

# ==========================================
# 1. VOIE DU CATALYSEUR (NERO)
# ==========================================
$subCata = Read-Json "src\packs\subclasses\subVoieCata00001.json"
$cataAdvs = @($subCata.system.advancement | Where-Object { $_._id -ne "advCatScBust0001" })
foreach ($a in $cataAdvs) {
  if ($a._id -eq "advCatGrnt000003") {
    $a.title = "Bras Démoniaque (Buster) & Surcharge (Exceed)"
    $a.configuration.items = @(
      @{ uuid = "Compendium.dnd5e-classes-homebrew.class-features.Item.flCatFeat0000003"; optional = $false },
      @{ uuid = "Compendium.dnd5e-classes-homebrew.class-features.Item.flCatFeat000003b"; optional = $false }
    )
  }
}
$cataAdvs += @{
  _id = "advCatScBust0001"; type = "ScaleValue"; title = "Dégâts Bras Démoniaque (Buster)"
  icon = "icons/skills/melee/blood-slash-foam-red.webp"
  configuration = @{
    identifier = "buster"; type = "dice"; distance = @{ units = "" }
    scale = @{
      "3" = @{ number = 2; faces = 8 }
      "6" = @{ number = 3; faces = 8 }
      "10" = @{ number = 4; faces = 8 }
      "14" = @{ number = 5; faces = 8 }
    }
  }
  value = @{}
}
$subCata.system.advancement = $cataAdvs
Write-Json "src\packs\subclasses\subVoieCata00001.json" $subCata

Write-Json "src\packs\class-features\flCatFeat0000003.json" (New-Feat "flCatFeat0000003" "Bras Démoniaque (Buster)" "icons/skills/melee/blood-slash-foam-red.webp" "fldFlCata0000001" "Voie du Catalyseur 3" "<p><strong>Grappin / Buster (1 DT) :</strong> attirez une cible (Taille M max ; Taille TG au niv. 10) de 20 ft vers vous, ou attirez-vous vers une cible plus grande, puis projetez-la : <code>@scale.voie-du-catalyseur.buster + Mod. CHA</code> dégâts contondants + <em>À terre</em> sur JS FOR raté.</p>" @{
  actFlCatBus00001 = @{
    _id = "actFlCatBus00001"; type = "save"; name = "Bras Démoniaque — Buster (1 DT)"
    activation = @{ type = "action"; value = 1; condition = "" }
    consumption = @{ targets = @(); scaling = @{ allowed = $false } }
    save = @{ ability = @("str"); dc = @{ calculation = "cha"; formula = "" } }
    damage = @{ onSave = "none"; parts = @(@{ number = $null; denomination = $null; bonus = ""; types = @("bludgeoning"); custom = @{ enabled = $true; formula = "@scale.voie-du-catalyseur.buster + @abilities.cha.mod" } }) }
    range = @{ value = "20"; units = "ft" }
    target = @{ affects = @{ count = "1"; type = "creatures" } }
  }
} "catalyseur-buster")

Write-Json "src\packs\class-features\flCatFeat000003b.json" (New-Feat "flCatFeat000003b" "Surcharge (Exceed)" "icons/magic/fire/barrier-wall-flame-ring-yellow.webp" "fldFlCata0000001" "Voie du Catalyseur 3" "<p>Par une <strong>Action bonus</strong>, chargez <strong>+1 niveau d'Exceed</strong> (max 3 charges visibles). Lorsque vous touchez avec une arme, déchargez 1 à 3 niveaux d'Exceed pour infliger <strong>+1d6 dégâts de Feu par charge</strong> (max +3d6).</p>" @{
  actFlCatExcChg01 = (New-UtilAct "actFlCatExcChg01" "Charger Exceed (+1 charge)" "bonus" "")
  actFlCatExc00001 = @{
    _id = "actFlCatExc00001"; type = "damage"; name = "Décharger Exceed (+1d6 Feu / charge)"
    activation = @{ type = "special"; value = $null; condition = "Sur touche d'arme" }
    consumption = @{ targets = @(@{ type = "itemUses"; target = ""; value = "1"; scaling = @{ mode = "amount"; formula = "" } }); scaling = @{ allowed = $true; max = "3" } }
    damage = @{ parts = @(@{ number = 1; denomination = 6; bonus = ""; types = @("fire"); custom = @{ enabled = $false; formula = "" }; scaling = @{ mode = "whole"; number = 1; formula = "" } }) }
    range = @{ value = "5"; units = "ft" }
    target = @{ affects = @{ count = "1"; type = "creatures" } }
  }
} "catalyseur-exceed" @{ spent = 3; max = "3"; recovery = @() })

Write-Json "src\packs\class-features\flCatFeat0000010.json" (New-Feat "flCatFeat0000010" "Briseur de Colosse" "icons/skills/melee/blade-tips-triple-steel.webp" "fldFlCata0000001" "Voie du Catalyseur 10" "<p>Votre <em>Bras Démoniaque (Buster)</em> passe automatiquement à <strong>4d8</strong> (via <code>@scale.voie-du-catalyseur.buster</code>, puis 5d8 au niv. 14), fonctionne jusqu'aux créatures de taille <strong>Très Grande (TG)</strong> et ignore les résistances aux dégâts physiques. Sous <strong>DT</strong>, le Buster ne coûte 0 DT (1×/tour).</p>" @{} "catalyseur-colosse")

Write-Json "src\packs\class-features\flCatFeat0000014.json" (New-Feat "flCatFeat0000014" "Ailes du Catalyseur" "icons/skills/movement/feet-winged-boots-glowing-yellow.webp" "fldFlCata0000001" "Voie du Catalyseur 14" "<p>Lorsque votre <strong>Devil Trigger</strong> est actif, deux bras spectraux jaillissent automatiquement de votre dos : vous gagnez l'arme naturelle <strong>Bras Spectraux</strong> (<code>1d10 + Mod. CHA</code> Force, compte comme arme différente pour le Style) directement sur votre fiche, ainsi qu'une vitesse de <strong>Vol 30 ft</strong>.</p>" @{} "catalyseur-ailes")

# ==========================================
# 2. VOIE DU GRIMOIRE (V)
# ==========================================
$subGrim = Read-Json "src\packs\subclasses\subVoieGrim00001.json"
foreach ($a in $subGrim.system.advancement) {
  if ($a._id -eq "advGriGrnt000003") {
    $a.title = "Familiers d'Ombre & Échec et Mat (Checkmate)"
    $a.configuration.items = @(
      @{ uuid = "Compendium.dnd5e-classes-homebrew.class-features.Item.flGriFeat0000003"; optional = $false },
      @{ uuid = "Compendium.dnd5e-classes-homebrew.class-features.Item.flGriFeat000003b"; optional = $false }
    )
  }
}
Write-Json "src\packs\subclasses\subVoieGrim00001.json" $subGrim

Write-Json "src\packs\class-features\flGriFeat0000003.json" (New-Feat "flGriFeat0000003" "Familiers d'Ombre & de Foudre" "icons/sundries/gaming/card-astronomy-pink.webp" "fldFlGrim0000001" "Voie du Grimoire 3" "<p>Invoquez vos <strong>2 Familiers</strong> (fiches de monstres scalées sur votre niveau de Fiel-Lame et votre Charisme) : <strong>Familier d'Ombre</strong> (mêlée, 1d8 + CHA tranchant) et <strong>Familier de Foudre</strong> (distance 60 ft, 1d8 + CHA foudre). Leurs attaques font grimper votre <strong>Jauge de Style</strong> mais ne peuvent réduire une cible en dessous de 1 PV.</p>" @{
  actFlGriSumOmb01 = (New-UtilAct "actFlGriSumOmb01" "Invoquer Familier d'Ombre (Shadow)" "action" "")
  actFlGriSumFou01 = (New-UtilAct "actFlGriSumFou01" "Invoquer Familier de Foudre (Griffon)" "bonus" "")
} "grimoire-familiers")

Write-Json "src\packs\class-features\flGriFeat000003b.json" (New-Feat "flGriFeat000003b" "Échec et Mat (Checkmate)" "icons/sundries/gaming/chess-king-gray.webp" "fldFlGrim0000001" "Voie du Grimoire 3" "<p><strong>Automatisé :</strong> ciblez un ennemi affaibli (≤ <code>Mod. CHA × 2</code> PV) à 20 ft et utilisez <em>Échec et Mat</em> : votre token se <strong>téléporte automatiquement au corps-à-corps (5 ft)</strong> de la cible pour porter le coup de grâce (<code>1d8 + Mod. CHA</code> Force) et gagner <strong>+2 runes DT</strong> si la cible tombe à 0 PV.</p>" @{
  actFlGriChkAtk01 = @{
    _id = "actFlGriChkAtk01"; type = "attack"; name = "Échec et Mat (Téléportation + Coup de grâce)"
    activation = @{ type = "action"; value = 1; condition = "Cible à 20 ft" }
    consumption = @{ targets = @(); scaling = @{ allowed = $false } }
    attack = @{ ability = "cha"; bonus = ""; flat = $false; type = @{ value = "melee"; classification = "spell" } }
    damage = @{ includeBase = $false; parts = @(@{ number = 1; denomination = 8; bonus = "@abilities.cha.mod"; types = @("force"); custom = @{ enabled = $false; formula = "" } }) }
    range = @{ value = "20"; units = "ft" }
    target = @{ affects = @{ count = "1"; type = "creatures" } }
  }
} "grimoire-checkmate")

Write-Json "src\packs\class-features\flGriFeat0000006.json" (New-Feat "flGriFeat0000006" "Lecture du Grimoire" "icons/sundries/books/book-open-purple.webp" "fldFlGrim0000001" "Voie du Grimoire 6" "<p>Par une <strong>Action</strong> (ou Action bonus si vous n'avez pas bougé), lisez votre Grimoire : ajoute automatiquement <strong>+2 runes de DT</strong> (+3 si un Familier a agi ce tour) et maintient votre Style actif.</p>" @{
  actFlGriLect0001 = (New-UtilAct "actFlGriLect0001" "Lire le Grimoire (+2/+3 DT)" "action" "")
} "grimoire-lecture")

Write-Json "src\packs\class-features\flGriFeat0000014.json" (New-Feat "flGriFeat0000014" "Cauchemar (Colosse d'Ombre)" "icons/creatures/magical/spirit-fire-orange.webp" "fldFlGrim0000001" "Voie du Grimoire 14" "<p>Dépensez <strong>3 runes DT</strong> (ou activez votre DT) pour invoquer la fiche de monstre <strong>Cauchemar (Colosse d'Ombre)</strong> scalée sur votre niveau Fiel-Lame : sa chute inflige <code>5d8</code> dégâts de Force dans un rayon de 15 ft (JS DEX pour moitié).</p>" @{
  actFlGriSumCau01 = (New-UtilAct "actFlGriSumCau01" "Invoquer Cauchemar (3 DT)" "action" "")
  actFlGriCau00001 = @{
    _id = "actFlGriCau00001"; type = "save"; name = "Chute du Colosse (15 ft)"
    activation = @{ type = "special"; value = $null; condition = "À l'arrivée de Cauchemar" }
    consumption = @{ targets = @(); scaling = @{ allowed = $false } }
    save = @{ ability = @("dex"); dc = @{ calculation = "cha"; formula = "" } }
    damage = @{ onSave = "half"; parts = @(@{ number = 5; denomination = 8; bonus = ""; types = @("force"); custom = @{ enabled = $false; formula = "" } }) }
    range = @{ value = "60"; units = "ft" }
    target = @{ template = @{ type = "radius"; size = "15"; units = "ft" }; affects = @{ type = "creatures" } }
  }
} "grimoire-cauchemar")

# ==========================================
# 3. VOIE DU NÉANT (VERGIL)
# ==========================================
$subNean = Read-Json "src\packs\subclasses\subVoieNean00001.json"
foreach ($a in $subNean.system.advancement) {
  if ($a._id -eq "advNeaGrnt000003") {
    $a.title = "Jauge de Concentration & Lames Spectrales"
    $a.configuration.items = @(
      @{ uuid = "Compendium.dnd5e-classes-homebrew.class-features.Item.flNeaFeat0000003"; optional = $false },
      @{ uuid = "Compendium.dnd5e-classes-homebrew.class-features.Item.flNeaFeat000003b"; optional = $false }
    )
  }
}
Write-Json "src\packs\subclasses\subVoieNean00001.json" $subNean

Write-Json "src\packs\class-features\flNeaFeat0000003.json" (New-Feat "flNeaFeat0000003" "Jauge de Concentration" "icons/magic/perception/eye-ringed-glow-angry-teal.webp" "fldFlNean0000001" "Voie du Néant 3" "<p>Votre <strong>Concentration (0–3 charges visibles)</strong> augmente automatiquement de <strong>+1</strong> lorsque vous touchez avec une attaque et diminue de <strong>-1</strong> lorsque vous subissez des dégâts. À Concentration 2+, votre portée de mêlée augmente de +5 ft ; à Concentration 3, <em>Entaille Dimensionnelle</em> est amplifiée et <em>Jugement Final</em> est débloqué.</p>" @{} "neant-concentration" @{ spent = 3; max = "3"; recovery = @() })

Write-Json "src\packs\class-features\flNeaFeat000003b.json" (New-Feat "flNeaFeat000003b" "Lames Spectrales" "icons/magic/fire/dagger-rune-enchant-blue-gray.webp" "fldFlNean0000001" "Voie du Néant 3" "<p><strong>Action Bonus (1 DT) :</strong> lancez 2 lames d'énergie à 60 ft (<code>1d6</code> Force chacune). La cible est automatiquement <strong>Marquée (Lame Spectrale)</strong> pour <em>Pas du Néant</em>.</p>" @{
  actFlNeaLam00001 = @{
    _id = "actFlNeaLam00001"; type = "attack"; name = "Lames Spectrales (1 DT — Marque la cible)"
    activation = @{ type = "bonus"; value = 1; condition = "" }
    consumption = @{ targets = @(); scaling = @{ allowed = $false } }
    attack = @{ ability = "cha"; bonus = ""; flat = $false; type = @{ value = "ranged"; classification = "spell" } }
    damage = @{ includeBase = $false; parts = @(@{ number = 1; denomination = 6; bonus = ""; types = @("force"); custom = @{ enabled = $false; formula = "" } }) }
    range = @{ value = "60"; units = "ft" }
    target = @{ affects = @{ count = "1"; type = "creatures" } }
  }
} "neant-lames-spectrales")

Write-Json "src\packs\class-features\flNeaFeat0000010.json" (New-Feat "flNeaFeat0000010" "Pas du Néant & Garde Spectrale" "icons/magic/defensive/illusion-evasion-echo-purple.webp" "fldFlNean0000001" "Voie du Néant 10" "<p>Deux <strong>Réactions</strong> distinctes (1 DT) :<br/>1. <strong>Pas du Néant (portée max 60 ft) :</strong> téléporte automatiquement votre token à 5 ft d'une cible <em>Marquée par une Lame Spectrale</em>.<br/>2. <strong>Anneau de Lames Spectrales :</strong> crée un anneau défensif (<strong>+3 CA</strong> jusqu'au début de votre tour) et inflige <code>1d6</code> Force aux attaquants en mêlée.</p>" @{
  actFlNeaTp000001 = (New-UtilAct "actFlNeaTp000001" "Pas du Néant — TP vers cible marquée (max 60 ft, 1 DT)" "reaction" "Cible marquée à ≤ 60 ft")
  actFlNeaGrd00001 = @{
    _id = "actFlNeaGrd00001"; type = "damage"; name = "Anneau de Lames Spectrales (+3 CA & 1d6 Force, 1 DT)"
    activation = @{ type = "reaction"; value = 1; condition = "" }
    consumption = @{ targets = @(); scaling = @{ allowed = $false } }
    damage = @{ parts = @(@{ number = 1; denomination = 6; bonus = ""; types = @("force"); custom = @{ enabled = $false; formula = "" } }) }
    range = @{ value = "5"; units = "ft" }
    target = @{ affects = @{ count = "1"; type = "creatures" } }
  }
} "neant-pas")

Write-Json "src\packs\class-features\flNeaFeat0000014.json" (New-Feat "flNeaFeat0000014" "Doppelgänger d'Ombre" "icons/magic/defensive/barrier-shield-dome-blue-purple.webp" "fldFlNean0000001" "Voie du Néant 14" "<p>Invoquez votre <strong>Doppelgänger d'Ombre</strong> (2 DT, ou <strong>gratuit</strong> sous <em>Devil Trigger</em>) : spawne sa fiche de monstre scalée sur votre niveau Fiel-Lame ; ses attaques en Force comptent comme une arme différente pour votre Jauge de Style !</p>" @{
  actFlNeaSumDop01 = (New-UtilAct "actFlNeaSumDop01" "Invoquer Doppelgänger d'Ombre (2 DT / Gratuit sous DT)" "bonus" "")
} "neant-doppelganger")

# ==========================================
# 4. VOIE DU VIRTUOSE (DANTE)
# ==========================================
Write-Json "src\packs\class-features\flVirFeat0000003.json" (New-Feat "flVirFeat0000003" "Quatre Stances du Virtuose" "icons/weapons/swords/sword-guard-flanged-purple.webp" "fldFlVirt0000001" "Voie du Virtuose 3" "<p>Utilisez l'une des <strong>4 Actions Bonus</strong> ci-dessous pour activer une Stance (remplace la précédente et ajoute automatiquement son feat dédié sur votre fiche ; sous <strong>DT au niv. 14+</strong>, vous pouvez maintenir <strong>2 Stances simultanément</strong>) : <strong>Faucon</strong> (Téléportation 15 ft), <strong>Garde Royale</strong> (Parade Royale + charges pour Libération Royale), <strong>Maître d'Armes</strong> (Enchaînement 1d6), <strong>Flingueur</strong> (Tir Ricochet).</p>" @{
  actFlVirStTrk001 = (New-UtilAct "actFlVirStTrk001" "Activer Stance : Faucon (Mobilité / TP)" "bonus" "")
  actFlVirStRyg001 = (New-UtilAct "actFlVirStRyg001" "Activer Stance : Garde Royale (Parade / Stockage)" "bonus" "")
  actFlVirStSwd001 = (New-UtilAct "actFlVirStSwd001" "Activer Stance : Maître d'Armes (Enchaînement)" "bonus" "")
  actFlVirStGun001 = (New-UtilAct "actFlVirStGun001" "Activer Stance : Flingueur (Tir Ricochet)" "bonus" "")
} "virtuose-stances")

Write-Json "src\packs\class-features\flVirFeat0000006.json" (New-Feat "flVirFeat0000006" "Libération Royale" "icons/magic/defensive/shield-barrier-deflect-gold.webp" "fldFlVirt0000001" "Voie du Virtuose 6" "<p>Dépensez <strong>1 à 3 charges de Garde Royale</strong> (accumulées automatiquement via <em>Parade Royale</em>) pour infliger <strong>2d8 dégâts de Force par charge</strong> (2d8 / 4d8 / 6d8) et gagner +1 rang de Style.</p>" @{
  actFlVirLib00001 = @{
    _id = "actFlVirLib00001"; type = "damage"; name = "Libération Royale (2d8 Force / charge)"
    activation = @{ type = "action"; value = 1; condition = "1 à 3 charges Garde Royale" }
    consumption = @{ targets = @(@{ type = "itemUses"; target = ""; value = "1"; scaling = @{ mode = "amount"; formula = "" } }); scaling = @{ allowed = $true; max = "3" } }
    damage = @{ parts = @(@{ number = 2; denomination = 8; bonus = ""; types = @("force"); custom = @{ enabled = $false; formula = "" }; scaling = @{ mode = "whole"; number = 2; formula = "" } }) }
    range = @{ value = "5"; units = "ft" }
    target = @{ affects = @{ count = "1"; type = "creatures" } }
  }
} "virtuose-liberation" @{ spent = 3; max = "3"; recovery = @() })

Write-Json "src\packs\class-features\flVirFeat0000010.json" (New-Feat "flVirFeat0000010" "Arsenal Infini" "icons/skills/melee/blade-tips-double-blue.webp" "fldFlVirt0000001" "Voie du Virtuose 10" "<p>Lorsque vous changez de Stance et d'arme dans le même tour, infligez <strong>+1d8 dégâts élémentaires</strong> au choix (<strong>Feu</strong>, <strong>Foudre</strong> ou <strong>Force</strong>) et gagnez automatiquement +1 rune DT (1×/tour).</p>" @{
  actFlVirArsFir01 = @{
    _id = "actFlVirArsFir01"; type = "damage"; name = "Arsenal Infini — Feu (+1d8)"
    activation = @{ type = "special"; value = $null; condition = "1×/tour" }
    consumption = @{ targets = @(); scaling = @{ allowed = $false } }
    damage = @{ parts = @(@{ number = 1; denomination = 8; bonus = ""; types = @("fire"); custom = @{ enabled = $false; formula = "" } }) }
    range = @{ value = "60"; units = "ft" }; target = @{ affects = @{ count = "1"; type = "creatures" } }
  }
  actFlVirArsLgt01 = @{
    _id = "actFlVirArsLgt01"; type = "damage"; name = "Arsenal Infini — Foudre (+1d8)"
    activation = @{ type = "special"; value = $null; condition = "1×/tour" }
    consumption = @{ targets = @(); scaling = @{ allowed = $false } }
    damage = @{ parts = @(@{ number = 1; denomination = 8; bonus = ""; types = @("lightning"); custom = @{ enabled = $false; formula = "" } }) }
    range = @{ value = "60"; units = "ft" }; target = @{ affects = @{ count = "1"; type = "creatures" } }
  }
  actFlVirArsFrc01 = @{
    _id = "actFlVirArsFrc01"; type = "damage"; name = "Arsenal Infini — Force (+1d8)"
    activation = @{ type = "special"; value = $null; condition = "1×/tour" }
    consumption = @{ targets = @(); scaling = @{ allowed = $false } }
    damage = @{ parts = @(@{ number = 1; denomination = 8; bonus = ""; types = @("force"); custom = @{ enabled = $false; formula = "" } }) }
    range = @{ value = "60"; units = "ft" }; target = @{ affects = @{ count = "1"; type = "creatures" } }
  }
} "virtuose-arsenal")

Write-Output "Upgraded all 4 Fiel-Lame subclasses and split/automated their features!"
