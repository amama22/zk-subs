// A subscriber's CLI. Holds an identity, enrolls, proves current-epoch
// membership, and calls the gated API with the returned token.
//
//   node src/client.js all                 (full happy path)
//   node src/client.js all --secret alice   (deterministic identity)
//
// Requires the relayer (port 4000) and gateway (port 4100) running.

import * as proto from "./protocol.js";

const RELAYER = process.env.RELAYER_URL || "http://127.0.0.1:4000";
const GATEWAY = process.env.GATEWAY_URL || "http://127.0.0.1:4100";

const args = process.argv.slice(2);
const cmd = args[0] || "all";
const secretIdx = args.indexOf("--secret");
const secret = secretIdx >= 0 ? args[secretIdx + 1] : undefined;
const counterIdx = args.indexOf("--counter");
const counter = counterIdx >= 0 ? Number(args[counterIdx + 1]) : 0;

async function jpost(url, body) {
  const r = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: r.status, body: await r.json() };
}

async function main() {
  const id = proto.createIdentity(secret);
  const commitment = proto.commitmentOf(id);
  console.log("identity commitment:", String(commitment).slice(0, 18) + "…");

  // enroll
  const enr = await jpost(`${RELAYER}/enroll`, { commitment });
  console.log("enroll:", enr.body);

  if (cmd === "enroll") return;

  // fetch current group + epoch
  const g = await (await fetch(`${RELAYER}/group`)).json();
  console.log(`group: epoch ${g.epoch}, ${g.members.length} members`);

  // prove membership for (epoch, counter)
  const group = proto.buildGroup(g.members);
  const proof = await proto.makeProof(id, group, g.epoch, counter);
  console.log(`proof made for epoch ${g.epoch}, counter ${counter}`);

  // request access
  const acc = await jpost(`${RELAYER}/access`, { proof });
  if (acc.status !== 200) {
    console.log("access REJECTED:", acc.body);
    return;
  }
  console.log("access GRANTED. relayer observed (no identity):", acc.body.observed);

  // call the gated API
  const r = await fetch(`${GATEWAY}/data`, {
    headers: { authorization: `Bearer ${acc.body.token}` },
  });
  console.log(`gateway ${r.status}:`, await r.json());
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
