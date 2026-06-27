// HTTP face of the relayer. The SDK boundary the slides describe:
//   verifyApiKey()  ->  verifyMembership(proof)
//
//   POST /enroll        { commitment }      (issuer role, co-located for the demo)
//   GET  /group         -> { epoch, members }   (public set, used to build proofs)
//   POST /access        { proof }           -> { token } | rejection
//   POST /epoch/advance { drop?: [commitment] }  (revoke + rotate)
//   GET  /status

import express from "express";
import { Relayer } from "./relayer-core.js";

const app = express();
app.use(express.json({ limit: "1mb" }));

const relayer = new Relayer({ N: 3 });
let members = []; // current commitment set (issuer state)
let epoch = 0;

await relayer.publishEpoch(epoch, members); // empty epoch 0 to start

app.post("/enroll", async (req, res) => {
  const { commitment } = req.body || {};
  if (!commitment) return res.status(400).json({ error: "commitment required" });
  if (!members.includes(String(commitment))) members.push(String(commitment));
  const info = await relayer.publishEpoch(epoch, members); // republish for demo
  res.json({ enrolled: true, ...info });
});

app.get("/group", (req, res) => {
  res.json({ epoch, members });
});

app.post("/access", async (req, res) => {
  const { proof } = req.body || {};
  if (!proof) return res.status(400).json({ error: "proof required" });
  const result = await relayer.requestAccess(proof);
  if (!result.ok) return res.status(403).json(result);
  res.json(result);
});

app.post("/epoch/advance", async (req, res) => {
  const drop = new Set((req.body?.drop || []).map(String));
  members = members.filter((m) => !drop.has(m));
  epoch += 1;
  const info = await relayer.publishEpoch(epoch, members);
  res.json({ advanced: true, ...info, members });
});

app.get("/status", (req, res) => {
  res.json({ epoch, size: members.length, N: relayer.N, anomalies: relayer.anomalies.length });
});

const PORT = process.env.RELAYER_PORT || 4000;
app.listen(PORT, () => console.log(`relayer on http://127.0.0.1:${PORT}`));
