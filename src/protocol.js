// Thin boundary over the ZK layer. The rest of the system only ever sees
// "make a proof" / "verify a proof" — so the proving system (Semaphore today,
// raw Groth16/PLONK later) is swappable without touching the protocol code.
//
// Set MOCK_ZK=1 to use a fake-but-deterministic stand-in (no artifact download,
// no real zero-knowledge). Use it ONLY for wiring/dev. The real demo runs with
// MOCK_ZK unset.

import crypto from "node:crypto";

const MOCK = process.env.MOCK_ZK === "1";

// scope = epoch * 1_000_000 + counter   (counter is small, bounded by N)
const SCOPE_BASE = 1_000_000n;
export function encodeScope(epoch, counter) {
  return BigInt(epoch) * SCOPE_BASE + BigInt(counter);
}
export function decodeScope(scope) {
  const s = BigInt(scope);
  return { epoch: Number(s / SCOPE_BASE), counter: Number(s % SCOPE_BASE) };
}

// ---- helpers for the mock backend ----
function h(...parts) {
  const hash = crypto.createHash("sha256");
  for (const p of parts) hash.update(String(p));
  return BigInt("0x" + hash.digest("hex")).toString();
}


let SemIdentity, SemGroup, generateProof, verifyProof;
if (!MOCK) {
  ({ Identity: SemIdentity } = await import("@semaphore-protocol/identity"));
  ({ Group: SemGroup } = await import("@semaphore-protocol/group"));
  ({ generateProof, verifyProof } = await import("@semaphore-protocol/proof"));
}

// Create an identity. `secret` (a string) makes it deterministic; omit for random.
export function createIdentity(secret) {
  if (MOCK) {
    const s = secret ?? crypto.randomBytes(16).toString("hex");
    return { _mock: true, secret: s, commitment: h("commit", s) };
  }
  const id = secret ? new SemIdentity(secret) : new SemIdentity();
  return id;
}

export function commitmentOf(identity) {
  return identity._mock ? identity.commitment : identity.commitment.toString();
}

// Build a group (Merkle tree) from a list of commitments.
export function buildGroup(commitments) {
  if (MOCK) {
    const members = commitments.map(String);
    return { _mock: true, members, root: h("root", members.join(",")) };
  }
  return new SemGroup(commitments.map((c) => BigInt(c)));
}

export function groupRoot(group) {
  return group._mock ? group.root : group.root.toString();
}

// Generate a membership proof bound to (epoch, counter) via the scope.
export async function makeProof(identity, group, epoch, counter) {
  const scope = encodeScope(epoch, counter);
  const message = BigInt(epoch); // echo; not security-critical

  if (MOCK) {
    if (!group.members.includes(String(identity.commitment)))
      throw new Error("mock: identity not in group");
    return {
      _mock: true,
      merkleTreeRoot: group.root,
      nullifier: h("null", scope.toString(), identity.secret),
      scope: scope.toString(),
      message: message.toString(),
    };
  }

  const proof = await generateProof(identity, group, message, scope);
  return {
    merkleTreeDepth: proof.merkleTreeDepth,
    merkleTreeRoot: proof.merkleTreeRoot.toString(),
    nullifier: proof.nullifier.toString(),
    scope: proof.scope.toString(),
    message: proof.message.toString(),
    points: proof.points,
  };
}

// Verify a proof is internally valid (the SNARK / nullifier binding).
// NOTE: this does NOT check the root against the trusted registry — the relayer
// does that separately. This only answers "is this a well-formed valid proof".
export async function checkProof(proof) {
  if (proof._mock || MOCK) {
    // mock: structural sanity only — NOT real zero-knowledge
    return Boolean(proof.nullifier && proof.scope && proof.merkleTreeRoot);
  }
  const sem = {
    merkleTreeDepth: proof.merkleTreeDepth,
    merkleTreeRoot: String(proof.merkleTreeRoot),
    nullifier: String(proof.nullifier),
    message: String(proof.message),
    scope: String(proof.scope),
    points: proof.points,
  };
  // The installed Semaphore proof package expects string values for the
  // merkleTreeRoot/nullifier/message/scope fields.
  return await verifyProof(sem);
}

export const usingMock = MOCK;
