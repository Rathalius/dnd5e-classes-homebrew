#!/usr/bin/env node
import fs from "fs";
import path from "path";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const { ClassicLevel } = require("classic-level");

const [sourceDir, destDir, docTypeArg] = process.argv.slice(2);
if (!sourceDir || !destDir) {
  console.error("Usage: node tools/compile-pack.mjs <sourceDir> <destDir> [Item|Actor]");
  process.exit(1);
}

const isActorPack = (docTypeArg || "").toLowerCase() === "actor";

async function compilePack() {
  const absSource = path.resolve(sourceDir);
  const absDest = path.resolve(destDir);

  if (fs.existsSync(absDest)) {
    fs.rmSync(absDest, { recursive: true, force: true });
  }
  fs.mkdirSync(absDest, { recursive: true });

  const db = new ClassicLevel(absDest, { valueEncoding: "json" });
  const files = fs.readdirSync(absSource).filter(f => f.endsWith(".json"));

  let docCount = 0;
  let folderCount = 0;

  const makeStats = () => ({
    coreVersion: "14.368",
    systemId: "dnd5e",
    systemVersion: "6.0.6",
    createdTime: Date.now(),
    modifiedTime: Date.now(),
    lastModifiedBy: "dnd5ebuilder0000"
  });

  for (const f of files) {
    const data = JSON.parse(fs.readFileSync(path.join(absSource, f), "utf8"));

    if (f === "_folders.json") {
      const folders = Array.isArray(data) ? data : [data];
      for (const fld of folders) {
        if (!/^[a-zA-Z0-9]{16}$/.test(fld._id)) {
          throw new Error(`Invalid folder _id: ${fld._id}`);
        }
        fld._stats = makeStats();
        await db.put(`!folders!${fld._id}`, fld);
        folderCount++;
      }
      continue;
    }

    if (!/^[a-zA-Z0-9]{16}$/.test(data._id)) {
      throw new Error(`Invalid document _id in ${f}: ${data._id}`);
    }

    const prefix = isActorPack ? "actors" : "items";

    if (Array.isArray(data.effects)) {
      const effectIds = [];
      for (const eff of data.effects) {
        if (typeof eff === "object" && eff !== null && eff._id) {
          eff._stats = makeStats();
          await db.put(`!${prefix}.effects!${data._id}.${eff._id}`, eff);
          effectIds.push(eff._id);
        } else if (typeof eff === "string") {
          effectIds.push(eff);
        }
      }
      data.effects = effectIds;
    }

    if (isActorPack && Array.isArray(data.items)) {
      const itemIds = [];
      for (const itm of data.items) {
        if (typeof itm === "object" && itm !== null && itm._id) {
          itm._stats = makeStats();
          await db.put(`!actors.items!${data._id}.${itm._id}`, itm);
          itemIds.push(itm._id);
        } else if (typeof itm === "string") {
          itemIds.push(itm);
        }
      }
      data.items = itemIds;
    }

    data._stats = makeStats();
    await db.put(`!${prefix}!${data._id}`, data);
    docCount++;
  }

  await db.close();
  console.log(`Compiled ${docCount} ${prefix}(s) and ${folderCount} folder(s) -> ${destDir}`);
}

compilePack().catch(err => {
  console.error(err);
  process.exit(1);
});
