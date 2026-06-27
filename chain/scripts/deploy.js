// deploy.js  (run with: npm run deploy, after `npm run node` in another terminal)
const { ethers } = require("hardhat");
const fs = require("fs");
const path = require("path");

async function main() {
  const Registry = await ethers.getContractFactory("EpochRegistry");
  const registry = await Registry.deploy();
  await registry.waitForDeployment();
  const address = await registry.getAddress();

  // Hardhat's well-known account #0 private key (LOCAL DEV ONLY).
  const issuerPrivateKey =
    "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";

const isLocal = hre.network.name === "localhost" || hre.network.name === "hardhat";
const deployment = {
  address,
  network: hre.network.name,
  chainId: hre.network.config.chainId ?? 31337,
  rpc: hre.network.config.url || "http://127.0.0.1:8545",
};
// Only the local dev key is safe to write to a file:
if (isLocal) {
  deployment.issuerPrivateKey =
    "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";
}
fs.writeFileSync(path.join(__dirname, "..", "deployment.json"), JSON.stringify(deployment, null, 2));
  console.log("EpochRegistry deployed at", address);
  console.log("wrote chain/deployment.json");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
