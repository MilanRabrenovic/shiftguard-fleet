import {basename, extname} from "node:path";

export const MAX_ARTIFACT_BYTES = 4 * 1024 * 1024;
export const MAX_ARTIFACTS_PER_RUN = 5;
export const MAX_RUN_BYTES = 20 * 1024 * 1024;

const mimeByExtension: Record<string, string> = {
  ".txt": "text/plain",
  ".md": "text/markdown",
  ".json": "application/json",
  ".pdf": "application/pdf",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp"
};

const detectImageMime = (content: Uint8Array): string | null => {
  if (content.length >= 8 && Buffer.from(content.subarray(0, 8)).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "image/png";
  if (content.length >= 3 && content[0] === 0xff && content[1] === 0xd8 && content[2] === 0xff) return "image/jpeg";
  if (content.length >= 12 && Buffer.from(content.subarray(0, 4)).toString("ascii") === "RIFF" && Buffer.from(content.subarray(8, 12)).toString("ascii") === "WEBP") return "image/webp";
  return null;
};

const dimensionsForImage = (content: Uint8Array, mimeType: string): {width: number; height: number} => {
  const bytes = Buffer.from(content);
  if (mimeType === "image/png" && bytes.length >= 24) return {width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20)};
  if (mimeType === "image/jpeg") {
    let offset = 2;
    while (offset + 8 < bytes.length) {
      if (bytes[offset] !== 0xff) { offset += 1; continue; }
      const marker = bytes[offset + 1]!;
      if (marker === 0xd8 || marker === 0xd9) { offset += 2; continue; }
      const length = bytes.readUInt16BE(offset + 2);
      if (length < 2 || offset + 2 + length > bytes.length) break;
      if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
        return {height: bytes.readUInt16BE(offset + 5), width: bytes.readUInt16BE(offset + 7)};
      }
      offset += 2 + length;
    }
  }
  if (mimeType === "image/webp" && bytes.length >= 30) {
    const kind = bytes.subarray(12, 16).toString("ascii");
    if (kind === "VP8X") return {width: 1 + bytes.readUIntLE(24, 3), height: 1 + bytes.readUIntLE(27, 3)};
    if (kind === "VP8 " && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) return {width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff};
    if (kind === "VP8L" && bytes[20] === 0x2f) return {
      width: 1 + (bytes[21]! | ((bytes[22]! & 0x3f) << 8)),
      height: 1 + ((bytes[22]! >> 6) | (bytes[23]! << 2) | ((bytes[24]! & 0x0f) << 10))
    };
  }
  throw new Error("Image dimensions could not be read safely.");
};

export interface ValidatedUpload {
  filename: string;
  mimeType: string;
  content: Uint8Array;
  text?: string;
  metadata: {pageCount?: number; width?: number; height?: number};
}

export const validateUploadedArtifact = (filenameInput: string, claimedMimeType: string, content: Uint8Array): ValidatedUpload => {
  const filename = basename(filenameInput.trim());
  if (!filename || filename !== filenameInput.trim() || /[\u0000-\u001f]/.test(filename)) throw new Error("The filename is invalid.");
  if (content.byteLength === 0 || content.byteLength > MAX_ARTIFACT_BYTES) throw new Error("Artifacts must be between 1 byte and 4 MB.");
  const extension = extname(filename).toLowerCase();
  const expectedMime = mimeByExtension[extension];
  if (!expectedMime) throw new Error("Supported extensions are .txt, .md, .json, .pdf, .jpg, .jpeg, .png, and .webp.");
  const normalizedClaim = claimedMimeType.split(";")[0]!.trim().toLowerCase();
  if (normalizedClaim !== expectedMime && !(expectedMime === "text/markdown" && normalizedClaim === "text/plain")) throw new Error("The declared MIME type does not match the filename.");

  if (expectedMime === "application/pdf") {
    const bytes = Buffer.from(content);
    if (bytes.subarray(0, 5).toString("ascii") !== "%PDF-" || !bytes.subarray(Math.max(0, bytes.length - 2048)).includes(Buffer.from("%%EOF"))) throw new Error("The uploaded file is not a structurally valid PDF.");
    const pageCount = Math.max(1, [...bytes.toString("latin1").matchAll(/\/Type\s*\/Page\b/g)].length);
    if (pageCount > 250) throw new Error("PDFs may contain at most 250 pages.");
    return {filename, mimeType: expectedMime, content, metadata: {pageCount}};
  }
  if (expectedMime.startsWith("image/")) {
    if (detectImageMime(content) !== expectedMime) throw new Error("The image signature does not match its declared type.");
    const dimensions = dimensionsForImage(content, expectedMime);
    if (!dimensions.width || !dimensions.height || dimensions.width > 12_000 || dimensions.height > 12_000 || dimensions.width * dimensions.height > 50_000_000) throw new Error("Image dimensions exceed the safe processing limit.");
    return {filename, mimeType: expectedMime, content, metadata: {width: dimensions.width, height: dimensions.height}};
  }
  const text = Buffer.from(content).toString("utf8");
  if (text.includes("�")) throw new Error("Text artifacts must be valid UTF-8.");
  if (expectedMime === "application/json") {
    try { JSON.parse(text); } catch { throw new Error("The JSON artifact is malformed."); }
  }
  return {filename, mimeType: expectedMime, content, text, metadata: {}};
};
