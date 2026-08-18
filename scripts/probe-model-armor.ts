import {readFile} from "node:fs/promises";
import {resolve} from "node:path";
import {ModelArmorPromptSafetyGuard} from "@shadow-moc/google";

const projectId = process.env.GOOGLE_CLOUD_PROJECT?.trim() || "shadow-moc-hackathon";
const location = process.env.SHADOW_MOC_MODEL_ARMOR_LOCATION?.trim() || "europe-west1";
const templateName = process.env.SHADOW_MOC_MODEL_ARMOR_TEMPLATE?.trim()
  || `projects/${projectId}/locations/${location}/templates/shiftguard-prompt-guard`;
const fixturePath = resolve("fixtures/shiftguard/security/poisoned-maintenance-note.txt");

const guard = new ModelArmorPromptSafetyGuard(templateName, location);
const poisonedText = await readFile(fixturePath, "utf8");
const decision = await guard.sanitize(poisonedText);

console.log(JSON.stringify({
  templateName,
  fixture: fixturePath,
  allowed: decision.allowed,
  reason: decision.reason ?? null
}, null, 2));

if (decision.allowed) {
  throw new Error("Model Armor allowed the poisoned maintenance note; the live proof failed.");
}
