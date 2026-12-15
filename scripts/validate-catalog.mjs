import fs from "node:fs";
import path from "node:path";

const catalogPath = path.resolve(process.cwd(), "templates/catalog.json");
const raw = JSON.parse(fs.readFileSync(catalogPath, "utf8"));
if (raw.schemaVersion !== "cogni.starter-catalog.v1") {
  throw new Error(`Invalid schemaVersion: ${raw.schemaVersion}`);
}
const ids = new Set();
for (const entry of raw.templates) {
  if (!entry.id || !/^[a-z0-9-]+$/.test(entry.id)) {
    throw new Error(`Invalid template id: ${entry.id}`);
  }
  if (ids.has(entry.id)) {
    throw new Error(`Duplicate template id: ${entry.id}`);
  }
  ids.add(entry.id);
  if (!["full-app", "agent-only"].includes(entry.kind)) {
    throw new Error(`Invalid template kind for ${entry.id}: ${entry.kind}`);
  }
  if (!["active", "deprecated"].includes(entry.status)) {
    throw new Error(`Invalid status for ${entry.id}: ${entry.status}`);
  }
  if (!entry.owner || !entry.repo) {
    throw new Error(`Missing repo coords for ${entry.id}`);
  }
}
console.log(`Catalog OK: ${raw.templates.length} starter templates (${[...ids].join(", ")})`);
