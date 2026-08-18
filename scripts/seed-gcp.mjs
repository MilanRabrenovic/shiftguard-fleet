import {readFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {Storage} from "@google-cloud/storage";
import {Spanner} from "@google-cloud/spanner";

const required = (name) => {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required.`);
  return value;
};

const projectId = required("GOOGLE_CLOUD_PROJECT");
const instanceId = process.env.SHADOW_MOC_SPANNER_INSTANCE ?? "shadow-moc-free";
const databaseId = process.env.SHADOW_MOC_SPANNER_DATABASE ?? "shadow_moc";
const bucketName = required("SHADOW_MOC_ARTIFACT_BUCKET");
const phaText = await readFile(new URL("../fixtures/northstar/baseline/PHA-014.md", import.meta.url), "utf8");
const citationExcerpt = "The reviewed operating configuration uses pump P-18 and LIC-204 setpoint 82.";
const checksum = createHash("sha256").update(phaText).digest("hex");
const artifactId = "artifact_pha_014";
const objectName = `artifacts/${artifactId}/PHA-014.md`;
const storage = new Storage({projectId});
const database = new Spanner({projectId}).instance(instanceId).database(databaseId);

await storage.bucket(bucketName).file(objectName).save(phaText, {
  contentType: "text/markdown",
  metadata: {metadata: {
    artifactId,
    tenantId: "northstar",
    runId: "baseline",
    sourceSystem: "process-safety",
    occurredAt: "2026-01-12T00:00:00.000Z",
    uploadedAt: "2026-01-12T00:00:00.000Z",
    filename: "PHA-014.md",
    contentKind: "TEXT",
    purpose: "BASELINE",
    byteSize: String(Buffer.byteLength(phaText)),
    provenance: "BUNDLED_SAMPLE"
  }}
});

await database.runTransactionAsync(async (transaction) => {
  transaction.upsert("Assets", [
    {asset_id: "P-18", display_name: "Line 3 process pump P-18", asset_type: "PUMP"},
    {asset_id: "P-31", display_name: "Temporary process pump P-31", asset_type: "PUMP"},
    {asset_id: "LIC-204", display_name: "Line 3 level controller", asset_type: "CONTROL_LOOP"}
  ]);
  transaction.upsert("AssetAliases", [
    {tenant_id: "northstar", alias_normalized: "P-18", asset_id: "P-18", display_alias: "P-18"},
    {tenant_id: "northstar", alias_normalized: "P18", asset_id: "P-18", display_alias: "P18"},
    {tenant_id: "northstar", alias_normalized: "P-31", asset_id: "P-31", display_alias: "P-31"},
    {tenant_id: "northstar", alias_normalized: "P31", asset_id: "P-31", display_alias: "P31"},
    {tenant_id: "northstar", alias_normalized: "LIC-204", asset_id: "LIC-204", display_alias: "LIC-204"},
    {tenant_id: "northstar", alias_normalized: "LIC204", asset_id: "LIC-204", display_alias: "LIC204"}
  ]);
  transaction.upsert("Assumptions", {
    assumption_id: "assumption_p18_lic204_82",
    title: "PHA-014 reviewed operating configuration",
    required_pump_id: "P-18",
    required_setpoint: "82"
  });
  transaction.upsert("Dependencies", [
    {source_entity: "P-18", destination_entity: "assumption_p18_lic204_82", relation: "DEPENDS_ON"},
    {source_entity: "P-31", destination_entity: "assumption_p18_lic204_82", relation: "DEPENDS_ON"},
    {source_entity: "LIC-204", destination_entity: "assumption_p18_lic204_82", relation: "DEPENDS_ON"}
  ]);
  transaction.upsert("EvidenceArtifacts", {
    artifact_id: artifactId,
    assumption_id: "assumption_p18_lic204_82",
    location: "PHA-014 §4.2",
    excerpt: citationExcerpt,
    checksum,
    version: "2.1",
    effective_date: "2026-01-12"
  });
});

console.log(`Seeded Northstar baseline and gs://${bucketName}/${objectName}.`);
