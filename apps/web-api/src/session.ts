import {createHash, createHmac, randomUUID, timingSafeEqual} from "node:crypto";

const digest = (value: string): Buffer => createHash("sha256").update(value).digest();

export interface JudgeSession {
  id: string;
  expiresAt: string;
}

export class JudgeSessionManager {
  public constructor(
    private readonly accessCode: string,
    private readonly signingSecret: string,
    private readonly ttlMs = 86_400_000
  ) {
    if (!accessCode || !signingSecret) throw new Error("Judge access code and session signing secret are required.");
  }

  public validateCode(candidate: string): boolean {
    return timingSafeEqual(digest(candidate), digest(this.accessCode));
  }

  public issue(): {token: string; session: JudgeSession} {
    const session: JudgeSession = {id: randomUUID(), expiresAt: new Date(Date.now() + this.ttlMs).toISOString()};
    const payload = Buffer.from(JSON.stringify(session)).toString("base64url");
    return {token: `${payload}.${this.sign(payload)}`, session};
  }

  public verify(token: string | undefined): JudgeSession | null {
    if (!token) return null;
    const [payload, signature, extra] = token.split(".");
    if (!payload || !signature || extra) return null;
    const expected = this.sign(payload);
    const actualBytes = Buffer.from(signature);
    const expectedBytes = Buffer.from(expected);
    if (actualBytes.length !== expectedBytes.length || !timingSafeEqual(actualBytes, expectedBytes)) return null;
    try {
      const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as JudgeSession;
      if (typeof parsed.id !== "string" || typeof parsed.expiresAt !== "string" || parsed.expiresAt <= new Date().toISOString()) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  public hashSessionId(sessionId: string): string { return createHash("sha256").update(sessionId).digest("hex"); }
  private sign(payload: string): string { return createHmac("sha256", this.signingSecret).update(payload).digest("base64url"); }
}
