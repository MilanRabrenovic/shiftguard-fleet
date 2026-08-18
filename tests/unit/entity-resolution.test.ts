import {describe, expect, it} from "vitest";
import {resolveOperationalChange} from "@shadow-moc/domain";
import {InMemoryGraphRepository} from "@shadow-moc/local";
import type {OperationalChange} from "@shadow-moc/contracts";

const base: OperationalChange = {
  changeId: "change-1",
  eventId: "evt-1",
  kind: "EQUIPMENT_SUBSTITUTION",
  assetIds: ["p31", "P18"],
  before: {installedAssetId: "p18"},
  after: {installedAssetId: "P31"},
  temporary: true,
  occurredAt: "2026-08-12T08:15:00.000Z",
  observedAt: "2026-08-12T08:16:00.000Z",
  citations: [{artifactId: "artifact-1", location: "Document body", excerpt: "P18 to P31", checksum: "checksum"}],
  facts: [],
  entityResolutions: [],
  extractionConfidence: 0.9,
  unresolvedMentions: []
};

describe("deterministic entity resolution", () => {
  it("canonicalizes only graph-backed tags and aliases before policy evaluation", async () => {
    expect(await resolveOperationalChange(base, new InMemoryGraphRepository())).toMatchObject({
      assetIds: ["P-31", "P-18"],
      before: {installedAssetId: "P-18"},
      after: {installedAssetId: "P-31"},
      unresolvedMentions: []
    });
  });

  it("makes unrecognized identifiers explicit rather than guessing a graph match", async () => {
    const resolved = await resolveOperationalChange({...base, assetIds: ["Pump West"], after: {installedAssetId: "Pump West"}}, new InMemoryGraphRepository());
    expect(resolved.assetIds).toEqual(["UNKNOWN"]);
    expect(resolved.after.installedAssetId).toBe("UNKNOWN");
    expect(resolved.unresolvedMentions).toContain("Unmapped asset identifier: Pump West");
  });
});
