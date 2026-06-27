// The trust root of the system: maps epoch -> Merkle root.
// In production the issuer publishes here on-chain; observers can read it but it
// reveals only "a set of size K exists for epoch N", never who is in it.
//
// Two backends, selected by USE_CHAIN:
//   - "chain": a local Hardhat node running EpochRegistry.sol  (the real story)
//   - "local": a JSON file                                     (guaranteed fallback)
// The protocol/privacy properties are identical either way — the chain is just
// *where* the root is published.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import "dotenv/config";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const USE_CHAIN = process.env.USE_CHAIN === "true";

// ---------------- local file backend ----------------
const LOCAL_FILE = path.join(__dirname, "..", "roots.json");
function localRead() {
  try {
    return JSON.parse(fs.readFileSync(LOCAL_FILE, "utf8"));
  } catch {
    return { currentEpoch: -1, roots: {} };
  }
}
function localWrite(state) {
  fs.writeFileSync(LOCAL_FILE, JSON.stringify(state, null, 2));
}

// ---------------- chain backend ----------------
const ABI = [
  "function publishRoot(uint256 epoch, uint256 root) external",
  "function getRoot(uint256 epoch) external view returns (uint256)",
  "function currentEpoch() external view returns (uint256)",
];
let chain = null;
async function chainInit() {
  if (chain) return chain;
  const { ethers } = await import("ethers");
  const deployment = JSON.parse(
    fs.readFileSync(path.join(__dirname, "..", "chain", "deployment.json"), "utf8")
  );
  const rpc = process.env.RPC_URL || deployment.rpc;
  const pk = process.env.ISSUER_PRIVATE_KEY || deployment.issuerPrivateKey;
  if (!pk) throw new Error("ISSUER_PRIVATE_KEY not set (required for non-local networks)");
  const provider = new ethers.JsonRpcProvider(rpc);
  const wallet = new ethers.Wallet(pk, provider);
  const contract = new ethers.Contract(deployment.address, ABI, wallet);
  chain = { contract };
  return chain;
}

// ---------------- public API ----------------
export async function publishRoot(epoch, root) {
  if (USE_CHAIN) {
    const { contract } = await chainInit();
    const tx = await contract.publishRoot(epoch, BigInt(root));
    await tx.wait();
    return;
  }
  const s = localRead();
  s.roots[epoch] = String(root);
  if (epoch > s.currentEpoch) s.currentEpoch = epoch;
  localWrite(s);
}

export async function getRoot(epoch) {
  if (USE_CHAIN) {
    const { contract } = await chainInit();
    const r = await contract.getRoot(epoch);
    return r === 0n ? null : r.toString();
  }
  const s = localRead();
  return s.roots[epoch] ?? null;
}

export async function currentEpoch() {
  if (USE_CHAIN) {
    const { contract } = await chainInit();
    return Number(await contract.currentEpoch());
  }
  return localRead().currentEpoch;
}

export const backend = USE_CHAIN ? "chain (Hardhat)" : "local file";
