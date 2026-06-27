//   node demo.js                  (local-file registry; MOCK_ZK optional)
//   USE_CHAIN=true node demo.js   (reads/writes roots on the local Hardhat node)

import * as proto from "./src/protocol.js";
import * as registry from "./src/registry.js";
import { Relayer } from "./src/relayer-core.js";
import { verifyToken } from "./src/token.js";

const line = (s = "") => console.log(s);
const hr = () => line("-".repeat(64));
const short = (x) => String(x).slice(0, 14) + "…";

async function main() {
  line(`ZK Subscriptions demo  |  ZK backend: ${proto.usingMock ? "MOCK (dev only!)" : "Semaphore (real)"}  |  registry: ${registry.backend}`);
  hr();

  const relayer = new Relayer({ N: 3 });

  // --- Enrollment (issuer side; trusted). Three subscribers. ---
  // "Alice" = a famous fund whose subscription would be valuable intel.
  const alice = proto.createIdentity("alice-fund-secret");
  const bob = proto.createIdentity("bob-fund-secret");
  const carol = proto.createIdentity("carol-fund-secret");
  const members0 = [alice, bob, carol].map(proto.commitmentOf);

  line("STEP 1 — Issuer enrolls 3 subscribers and publishes the epoch-0 root.");
  const e0 = await relayer.publishEpoch(0, members0);
  line(`  published root for epoch 0: ${short(e0.root)}  (set size ${e0.size})`);
  line("  An on-chain observer sees: a root + that 3 commitments exist.");
  line("  It does NOT see which real-world fund maps to which commitment.");
  hr();

  // --- Access. Alice proves membership without revealing she is the prover. ---
  line("STEP 2 — Alice requests access (counter 0). Generates a ZK proof.");
  const pAlice = await proto.makeProof(alice, proto.buildGroup(members0), 0, 0);
  const rAlice = await relayer.requestAccess(pAlice);
  line(`  relayer -> ${rAlice.ok ? "ACCESS GRANTED, token issued" : "REJECTED " + rAlice.code}`);
  line(`  relayer observed: epoch=${rAlice.observed.epoch}, root=${short(rAlice.observed.root)}, nullifier=${short(rAlice.observed.nullifier)}`);
  line("  ^ no identity, no leaf index. The relayer cannot tell this was Alice.");
  hr();

  line("STEP 3 — Bob requests access (counter 0). Same shape, different person.");
  const pBob = await proto.makeProof(bob, proto.buildGroup(members0), 0, 0);
  const rBob = await relayer.requestAccess(pBob);
  line(`  relayer -> ${rBob.ok ? "ACCESS GRANTED, token issued" : "REJECTED " + rBob.code}`);
  line("  THE PRIVACY PROPERTY: from the relayer's view, Alice's and Bob's");
  line("  requests are indistinguishable as to *who* — only *that* a valid");
  line("  subscriber accessed. (Different nullifiers, but unlinkable to identity.)");
  hr();

  // --- Token gates the API (no ZK on the hot path). ---
  line("STEP 4 — Alice calls the metered API with her token (no ZK on hot path).");
  const v = verifyToken(rAlice.token);
  line(`  gateway -> ${v.ok ? "200 OK, data served" : "401 " + v.reason}  (token claims: epoch=${v.claims?.epoch}, no identity)`);
  hr();

  // --- Replay prevention. ---
  line("STEP 5 — Replay: Alice resubmits her exact proof.");
  const replay = await relayer.requestAccess(pAlice);
  line(`  relayer -> ${replay.ok ? "GRANTED (BUG!)" : "REJECTED " + replay.code + " — " + replay.reason}`);
  hr();

  // --- Rate limit / emergent sharing detection. ---
  line(`STEP 6 — Rate limit (N=${relayer.N}): Alice burns counters 1 and 2, then tries 3.`);
  for (const c of [1, 2]) {
    const p = await proto.makeProof(alice, proto.buildGroup(members0), 0, c);
    const r = await relayer.requestAccess(p);
    line(`  counter ${c}: ${r.ok ? "granted" : "REJECTED " + r.code}`);
  }
  const pOver = await proto.makeProof(alice, proto.buildGroup(members0), 0, 3);
  const rOver = await relayer.requestAccess(pOver);
  line(`  counter 3: ${rOver.ok ? "granted (BUG!)" : "REJECTED " + rOver.code + " — " + rOver.reason}`);
  line("  A SHARED secret is bounded the same way: only N tokens per epoch exist");
  line("  for it, and two sharers reusing a counter collide on the nullifier.");
  line("  NOTE (failure mode): this DETECTS/BOUNDS sharing; it does not PREVENT");
  line("  it, and cannot distinguish a shared secret from one heavy honest user.");
  hr();

  // --- Epoch rotation: renewal + revocation + cross-epoch unlinkability. ---
  line("STEP 7 — Epoch rotation. Issuer revokes Carol, renews Alice & Bob.");
  const members1 = [alice, bob].map(proto.commitmentOf); // Carol dropped
  const e1 = await relayer.publishEpoch(1, members1);
  line(`  published root for epoch 1: ${short(e1.root)}  (set size ${e1.size})`);

  line("  Carol tries to access in epoch 1 (no longer in the tree):");
  let carolFailed = false;
  try {
    const pC = await proto.makeProof(carol, proto.buildGroup(members1), 1, 0);
    const rC = await relayer.requestAccess(pC);
    line(`  relayer -> ${rC.ok ? "GRANTED (BUG!)" : "REJECTED " + rC.code}`);
  } catch (err) {
    carolFailed = true;
    line(`  proof generation refused: ${err.message}  (she is not in the set)`);
  }

  line("  Alice accesses in epoch 1 with a fresh nullifier (scope includes epoch):");
  const pA1 = await proto.makeProof(alice, proto.buildGroup(members1), 1, 0);
  const rA1 = await relayer.requestAccess(pA1);
  line(`  relayer -> ${rA1.ok ? "ACCESS GRANTED" : "REJECTED " + rA1.code}`);
  line("  Her epoch-0 and epoch-1 nullifiers differ and are unlinkable: the");
  line("  relayer cannot tell it is the same subscriber across epochs.");
  hr();
  line("Done. Revocation = drop from next root. Renewal = stay. No revocation list.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
