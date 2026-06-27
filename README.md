# zk-subs

Privacy-preserving subscription access. A subscriber proves, in zero knowledge, that they're in the current epoch's member set without revealing which member. ZK set-membership (Semaphore) + epoch-based roots and nullifiers.

## Run
```bash
npm install
npm run demo 
```
First real run downloads Semaphore artifacts (needs internet). `MOCK_ZK=1 npm run demo` skips that for dev (not real ZK).

### Client–server flow

```bash
npm run relayer       # terminal 1
npm run gateway       # terminal 2
node src/client.js all --secret alice   # terminal 3
```

### On-chain registry 
```bash
cd chain && npm install && npm run node     # terminal A
npm run deploy                              # terminal B
cd .. && USE_CHAIN=true npm run demo
```
Drop `USE_CHAIN` to fall back to a local file privacy properties are identical.

## Layout

- `src/protocol.js` — ZK behind a `prove`/`verify` boundary
- `src/relayer-core.js` — verification + replay / rate-limit policy
- `src/registry.js` — epoch→root store (chain or file)
- `chain/EpochRegistry.sol` — on-chain root registry
- `demo.js` — end-to-end story
