$utf8NoBom = New-Object System.Text.UTF8Encoding $false

function New-DamagePart($num, $denom, $bonus, $types, $customFormula = $null) {
  if ($customFormula) {
    return @{
      number = $null; denomination = $null; bonus = ""; types = @($types)
      custom = @{ enabled = $true; formula = $customFormula }
    }
  }
  return @{
    number = $num; denomination = $denom; bonus = $bonus; types = @($types)
    custom = @{ enabled = $false; formula = "" }
  }
}

function New-DamageAct($id, $name, $actType, $parts, $rangeVal = "5", $rangeUnits = "ft") {
  return @{
    _id = $id; type = "damage"; name = $name
    activation = @{ type = $actType; value = 1; condition = "" }
    consumption = @{ targets = @(); scaling = @{ allowed = $false } }
    damage = @{ parts = @($parts) }
    range = @{ value = $rangeVal; units = $rangeUnits }
    target = @{ affects = @{ count = "1"; type = "creatures" } }
  }
}

function New-SaveAct($id, $name, $actType, $saveAbil, $onSave, $parts, $rangeVal = "5", $rangeUnits = "ft", $tmplType = "", $tmplSize = "", $tmplWidth = "") {
  $tmpl = @{ type = $tmplType; size = $tmplSize; width = $tmplWidth; units = "ft" }
  return @{
    _id = $id; type = "save"; name = $name
    activation = @{ type = $actType; value = 1; condition = "" }
    consumption = @{ targets = @(); scaling = @{ allowed = $false } }
    save = @{ ability = @($saveAbil); dc = @{ calculation = "cha"; formula = "" } }
    damage = @{ onSave = $onSave; parts = @($parts) }
    range = @{ value = $rangeVal; units = $rangeUnits }
    target = @{ template = $tmpl; affects = @{ type = "creatures" } }
  }
}

function New-AttackAct($id, $name, $actType, $abil, $atkVal, $atkClass, $parts, $rangeVal = "5", $rangeUnits = "ft") {
  return @{
    _id = $id; type = "attack"; name = $name
    activation = @{ type = $actType; value = 1; condition = "" }
    consumption = @{ targets = @(); scaling = @{ allowed = $false } }
    attack = @{ ability = $abil; bonus = ""; flat = $false; type = @{ value = $atkVal; classification = $atkClass } }
    damage = @{ includeBase = $false; parts = @($parts) }
    range = @{ value = $rangeVal; units = $rangeUnits }
    target = @{ affects = @{ count = "1"; type = "creatures" } }
  }
}

function Add-Activities($featId, $newActs) {
  $path = Join-Path (Get-Location) "src\packs\class-features\$featId.json"
  $doc = Get-Content $path -Raw -Encoding UTF8 | ConvertFrom-Json
  $actHash = [ordered]@{}
  if ($doc.system.activities) {
    foreach ($p in $doc.system.activities.PSObject.Properties) {
      $actHash[$p.Name] = $p.Value
    }
  }
  foreach ($a in $newActs) {
    $actHash[$a._id] = $a
  }
  $doc.system.activities = $actHash
  $json = $doc | ConvertTo-Json -Depth 14
  [System.IO.File]::WriteAllText($path, $json, $utf8NoBom)
}

# Classe de base
Add-Activities "flFeat0000000001" @(
  (New-DamageAct "actFlStyleDie001" "Dé de Style (1×/tour)" "special" @((New-DamagePart $null $null "" "force" "@scale.fiel-lame.style-die")))
)
Add-Activities "flFeat0000000012" @(
  (New-SaveAct "actFlSdtBlast001" "Frappe Apocalyptique (Zone SDT)" "action" "dex" "half" @((New-DamagePart 6 10 "" "force")) "" "self" "radius" "20")
)

# 10 Techniques Démoniaques (Moveset)
Add-Activities "flMove0000000001" @(
  (New-SaveAct "actFlMoveStng001" "Dard Perforant (1 DT)" "action" "str" "none" @((New-DamagePart 1 8 "" "piercing")) "20" "ft")
)
Add-Activities "flMove0000000002" @(
  (New-SaveAct "actFlMoveHigh001" "Ascension — Projection (1 DT)" "action" "str" "none" @() "5" "ft")
)
Add-Activities "flMove0000000003" @(
  (New-SaveAct "actFlMoveHelm001" "Plongée Météore (1 DT)" "action" "dex" "half" @((New-DamagePart 2 6 "" "bludgeoning")) "" "self" "radius" "5")
)
Add-Activities "flMove0000000004" @(
  (New-DamageAct "actFlMoveDans001" "Danse Macabre — Frappe rapide (2 DT)" "bonus" @((New-DamagePart 1 6 "" "slashing")))
)
Add-Activities "flMove0000000006" @(
  (New-SaveAct "actFlMoveDriv001" "Onde Tranchante (2 DT)" "action" "dex" "half" @((New-DamagePart 3 8 "@abilities.cha.mod" "force")) "" "self" "line" "30" "5")
)
Add-Activities "flMove0000000008" @(
  (New-SaveAct "actFlMoveRain001" "Pluie de Balles (2 DT)" "action" "dex" "half" @((New-DamagePart 3 6 "@abilities.dex.mod" "piercing")) "" "self" "cylinder" "10")
)
Add-Activities "flMove0000000009" @(
  (New-SaveAct "actFlMoveReal001" "Impact Sismique (3 DT)" "action" "con" "none" @((New-DamagePart 5 8 "" "fire")) "5" "ft")
)
Add-Activities "flMove0000000010" @(
  (New-DamageAct "actFlMoveShow001" "Rupture Démoniaque — 3 frappes (4 DT)" "action" @((New-DamagePart 3 8 "" "force")))
)

# Voie du Virtuose (Dante)
Add-Activities "flVirFeat0000003" @(
  (New-DamageAct "actFlVirSwrd0001" "Maître d'Armes — Frappe bonus" "bonus" @((New-DamagePart 1 6 "" "slashing"))),
  @{
    _id = "actFlVirGrd00001"; type = "utility"; name = "Garde Royale — Réduction dégâts"
    activation = @{ type = "reaction"; value = 1; condition = "" }
    consumption = @{ targets = @(); scaling = @{ allowed = $false } }
    roll = @{ formula = "1d8 + @abilities.cha.mod"; name = "Réduction Garde Royale"; prompt = $false; visible = $false }
  }
)
Add-Activities "flVirFeat0000006" @(
  (New-DamageAct "actFlVirLib00001" "Libération Royale (par charge)" "action" @((New-DamagePart 2 8 "" "force")))
)
Add-Activities "flVirFeat0000010" @(
  (New-DamageAct "actFlVirArs00001" "Arsenal Infini (+1d8 élémentaire)" "special" @((New-DamagePart 1 8 "" "fire")))
)
Add-Activities "flVirFeat0000017" @(
  (New-SaveAct "actFlVirFin00001" "Jugement du Virtuose (SSS — 4 DT)" "action" "dex" "half" @((New-DamagePart 10 10 "" "force")) "" "self" "radius" "15")
)

# Voie du Néant (Vergil)
Add-Activities "flNeaFeat0000003" @(
  (New-AttackAct "actFlNeaLam00001" "Lames Spectrales (1 DT)" "bonus" "cha" "ranged" "spell" @((New-DamagePart 1 6 "" "force")) "60" "ft")
)
Add-Activities "flNeaFeat0000006" @(
  (New-SaveAct "actFlNeaEnt00001" "Entaille Dimensionnelle (2 DT)" "action" "dex" "half" @((New-DamagePart 3 8 "@abilities.cha.mod" "force")) "60" "ft" "sphere" "10")
)
Add-Activities "flNeaFeat0000010" @(
  (New-DamageAct "actFlNeaGrd00001" "Garde Spectrale — Riposte (1 DT)" "reaction" @((New-DamagePart 1 6 "" "force")))
)
Add-Activities "flNeaFeat0000017" @(
  (New-SaveAct "actFlNeaFin00001" "Jugement Final — JCE (SSS — 4 DT)" "action" "con" "half" @((New-DamagePart 12 8 "" "force")) "" "self" "radius" "30")
)

# Voie du Catalyseur (Nero)
Add-Activities "flCatFeat0000003" @(
  (New-SaveAct "actFlCatBus00001" "Bras Démoniaque — Buster (1 DT)" "action" "str" "none" @((New-DamagePart 2 8 "@abilities.cha.mod" "bludgeoning")) "20" "ft"),
  (New-DamageAct "actFlCatExc00001" "Surcharge Exceed (+1d6 Feu/niv.)" "bonus" @((New-DamagePart 1 6 "" "fire")))
)
Add-Activities "flCatFeat0000010" @(
  (New-SaveAct "actFlCatCol00001" "Briseur de Colosse — Buster" "action" "str" "none" @((New-DamagePart 4 8 "@abilities.cha.mod" "bludgeoning")) "20" "ft")
)
Add-Activities "flCatFeat0000014" @(
  (New-AttackAct "actFlCatAil00001" "Griffe Spectrale (DT)" "special" "cha" "melee" "spell" @((New-DamagePart 1 10 "@abilities.cha.mod" "force")) "5" "ft")
)
Add-Activities "flCatFeat0000017" @(
  (New-SaveAct "actFlCatFin00001" "Buster Apocalyptique (SSS — 4 DT)" "action" "str" "half" @((New-DamagePart 10 10 "" "bludgeoning"), (New-DamagePart 3 6 "" "fire")) "5" "ft"),
  (New-SaveAct "actFlCatShk00001" "Onde de choc Buster (15 ft)" "special" "dex" "half" @((New-DamagePart 4 8 "" "force")) "" "self" "radius" "15")
)

# Voie du Grimoire (V)
Add-Activities "flGriFeat0000003" @(
  (New-AttackAct "actFlGriOmb00001" "Familier d'Ombre (Mêlée)" "action" "cha" "melee" "spell" @((New-DamagePart 1 8 "@abilities.cha.mod" "slashing")) "5" "ft"),
  (New-AttackAct "actFlGriFou00001" "Familier de Foudre (Distance)" "bonus" "cha" "ranged" "spell" @((New-DamagePart 1 8 "@abilities.cha.mod" "lightning")) "60" "ft")
)
Add-Activities "flGriFeat0000014" @(
  (New-SaveAct "actFlGriCau00001" "Cauchemar — Chute du Colosse (3 DT)" "action" "dex" "half" @((New-DamagePart 5 8 "" "force")) "60" "ft" "radius" "15"),
  (New-AttackAct "actFlGriCol00001" "Cauchemar — Frappe du Colosse" "action" "cha" "melee" "spell" @((New-DamagePart 2 10 "@abilities.cha.mod" "force")) "5" "ft")
)
Add-Activities "flGriFeat0000017" @(
  (New-SaveAct "actFlGriFin00001" "Échec et Mat Royal — Barrage (SSS — 4 DT)" "action" "dex" "half" @((New-DamagePart 8 10 "" "force")) "" "self" "radius" "30"),
  (New-DamageAct "actFlGriChk00001" "Checkmate Royal (+4d8 par cible)" "special" @((New-DamagePart 4 8 "" "force")) "20" "ft")
)

Write-Output "Added automated dnd5e Activities to 25 Fiel-Lame features!"
