// The gated resource is a short-lived signed token. ZK runs ONCE per (epoch,
// counter); the token is what the API gateway checks on every subsequent call.
// This keeps expensive verification off the hot path — a deliberate engineering
// choice, not a demo shortcut.
//
// The token carries epoch + scope but NOT identity: it cannot be linked to a
// subscriber.

import jwt from "jsonwebtoken";

const SECRET = process.env.RELAYER_SECRET || "dev-only-relayer-secret";
const TTL_SECONDS = 120;

export function issueToken(epoch, scope) {
  return jwt.sign({ epoch, scope: String(scope) }, SECRET, {
    expiresIn: TTL_SECONDS,
  });
}

export function verifyToken(token) {
  try {
    return { ok: true, claims: jwt.verify(token, SECRET) };
  } catch (e) {
    return { ok: false, reason: e.message };
  }
}

export const tokenTtlSeconds = TTL_SECONDS;
