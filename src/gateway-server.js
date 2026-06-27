// The metered API. It checks ONLY the bearer token — no ZK on the hot path.
//   GET /data   Authorization: Bearer <token>   -> 200 payload | 401

import express from "express";
import { verifyToken } from "./token.js";

const app = express();

app.get("/data", (req, res) => {
  const auth = req.headers.authorization || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : null;
  if (!token) return res.status(401).json({ error: "missing bearer token" });
  const v = verifyToken(token);
  if (!v.ok) return res.status(401).json({ error: v.reason });
  res.json({
    data: "ALPHA SIGNAL: BTC funding flips negative in 4h (sample payload)",
    servedFor: { epoch: v.claims.epoch }, // note: no identity
  });
});

const PORT = process.env.GATEWAY_PORT || 4100;
app.listen(PORT, () => console.log(`gateway on http://127.0.0.1:${PORT}`));
