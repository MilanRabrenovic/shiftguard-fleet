import {describe, expect, it} from "vitest";
import {readFile} from "node:fs/promises";
import {JudgeSessionManager} from "../../apps/web-api/src/session.js";
import {MAX_ARTIFACT_BYTES, validateUploadedArtifact} from "../../apps/web-api/src/upload-validation.js";

describe("judge session and artifact validation", () => {
  it("authenticates exact access codes and verifies signed 24-hour sessions", () => {
    const manager = new JudgeSessionManager("northstar-judge", "cookie-secret");
    expect(manager.validateCode("northstar-judge")).toBe(true);
    expect(manager.validateCode("wrong-code")).toBe(false);
    const issued = manager.issue();
    expect(manager.verify(issued.token)?.id).toBe(issued.session.id);
    expect(new JudgeSessionManager("northstar-judge", "wrong-secret").verify(issued.token)).toBeNull();
    const expired = new JudgeSessionManager("northstar-judge", "cookie-secret", -1).issue();
    expect(manager.verify(expired.token)).toBeNull();
  });

  it("rejects MIME spoofing, malformed JSON, unsafe filenames, and oversized artifacts", () => {
    expect(() => validateUploadedArtifact("input.pdf", "application/pdf", Buffer.from("not a pdf"))).toThrow(/valid PDF/i);
    expect(() => validateUploadedArtifact("input.json", "application/json", Buffer.from("{bad"))).toThrow(/malformed/i);
    expect(() => validateUploadedArtifact("../input.txt", "text/plain", Buffer.from("hello"))).toThrow(/filename/i);
    expect(() => validateUploadedArtifact("input.txt", "text/plain", Buffer.alloc(MAX_ARTIFACT_BYTES + 1))).toThrow(/4 MB/i);
    expect(() => validateUploadedArtifact("input.jpg", "image/jpeg", Buffer.from("plain text"))).toThrow(/signature/i);
  });

  it("accepts genuine text and minimal structurally valid PDF bytes", () => {
    expect(validateUploadedArtifact("input.txt", "text/plain", Buffer.from("P-18 was replaced.")).text).toContain("P-18");
    const pdf = Buffer.from("%PDF-1.4\n1 0 obj<</Type /Page>>endobj\n%%EOF");
    expect(validateUploadedArtifact("input.pdf", "application/pdf", pdf).metadata.pageCount).toBe(1);
  });

  it("accepts the three post-freeze multimodal challenge documents", async () => {
    const shiftLog = await readFile(new URL("../../output/pdf/northstar-unseen-shift-log.pdf", import.meta.url));
    const nameplate = await readFile(new URL("../../output/pdf/northstar-unseen-nameplate.pdf", import.meta.url));
    const controlAudit = await readFile(new URL("../../output/images/northstar-unseen-control-audit.png", import.meta.url));
    expect(validateUploadedArtifact("shift-log.pdf", "application/pdf", shiftLog).metadata.pageCount).toBe(1);
    expect(validateUploadedArtifact("nameplate.pdf", "application/pdf", nameplate).metadata.pageCount).toBe(1);
    expect(validateUploadedArtifact("control-audit.png", "image/png", controlAudit).metadata).toEqual({width: 1600, height: 900});
  });
});
