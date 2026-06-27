// The verification + policy engine, usable both in-process (demo.js) and behind
// an HTTP server (relayer-server.js).
//
// Per access request it checks, in order:
//   1. scope decodes to (epoch, counter); epoch == current; counter in [0, N)
//   2. proof.merkleTreeRoot == the root published for that epoch (the trust root)
//   3. the proof itself is a valid SNARK / nullifier binding
//   4. the nullifier was not already spent this epoch
// then records the nullifier and issues a short-lived token.
//
// Why this gives both rate-limiting AND sharing detection for free:
// nullifier = hash(scope, secret) and scope in {(epoch,0)..(epoch,N-1)}, so a
// single secret yields at most N distinct nullifiers per epoch -> at most N
// tokens, no matter how many people share it. Two sharers picking the same
// counter collide on the nullifier -> the second is rejected (step 4) and
// logged as an anomaly. Replay prevention is the mechanism; rate-limit and
// sharing-detection are emergent policy.

import * as proto from "./protocol.js";
import * as registry from "./registry.js";
import { issueToken } from "./token.js";

export class Relayer {
  constructor({ N = 3 } = {}) {
    this.N = N;
    this.currentEpoch = -1;
    this.spent = new Map(); // epoch -> Set(nullifier)
    this.anomalies = []; // logged collisions
  }

  // Issuer action: build the tree for an epoch and publish its root.
  async publishEpoch(epoch, commitments) {
    const group = proto.buildGroup(commitments);
    await registry.publishRoot(epoch, proto.groupRoot(group));
    this.currentEpoch = Math.max(this.currentEpoch, epoch);
    if (!this.spent.has(epoch)) this.spent.set(epoch, new Set());
    return { epoch, root: proto.groupRoot(group), size: commitments.length };
  }

  // Core SDK call: verifyMembership(proof) -> token | rejection.
  async requestAccess(proof) {
    const { epoch, counter } = proto.decodeScope(proof.scope);

    // 1. context checks (trustless: scope is bound into the proof's nullifier)
    if (epoch !== this.currentEpoch)
      return this.#reject("stale-epoch", `proof for epoch ${epoch}, current is ${this.currentEpoch}`);
    if (counter < 0 || counter >= this.N)
      return this.#reject("rate-limit", `counter ${counter} outside [0, ${this.N})`);

    // 2. root must match the published trust root
    const trustedRoot = await registry.getRoot(epoch);
    if (trustedRoot === null)
      return this.#reject("no-root", `no root published for epoch ${epoch}`);
    if (String(proof.merkleTreeRoot) !== String(trustedRoot))
      return this.#reject("bad-root", "proof root != published root");

    // 3. the proof must verify
    const valid = await proto.checkProof(proof);
    if (!valid) return this.#reject("invalid-proof", "SNARK verification failed");

    // 4. replay / collision check
    const seen = this.spent.get(epoch) ?? new Set();
    if (seen.has(proof.nullifier)) {
      this.anomalies.push({ epoch, nullifier: proof.nullifier });
      return this.#reject(
        "replay",
        "nullifier already spent this epoch (replay, or a shared credential colliding)"
      );
    }
    seen.add(proof.nullifier);
    this.spent.set(epoch, seen);

    const token = issueToken(epoch, proof.scope);
    return {
      ok: true,
      token,
      // what the relayer/observer learns — note: no identity, no leaf index
      observed: { epoch, root: String(trustedRoot), nullifier: proof.nullifier },
    };
  }

  #reject(code, reason) {
    return { ok: false, code, reason };
  }
}
