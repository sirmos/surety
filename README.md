[![Built on QoreChain](https://build.qorechain.io/badge/surety.svg)](https://build.qorechain.io/p/surety)

# Surety

**Escrow for cross-border freelance work, built to survive a stolen key.**

A freelancer in Lagos and a client in the US don't trust each other. The client says "I'll pay when you deliver." The freelancer says "I won't start until the money is locked." Marketplaces take fees, bank transfers are slow, and plain crypto payments are irreversible. Surety is a small escrow contract on QoreChain where the deal terms can't be rewritten after funding, even by someone holding the client's key.

Built for the **Build Before Q-Day** hackathon (category: Post-Quantum dApps).

## How it works

1. **Create:** the client locks funds. The freelancer, refund address, guardian, token, amount and deadline are fixed at creation. No function can change them.
2. **Deliver:** only the freelancer can mark the work delivered, which starts a review window.
3. **Approve:** only the client can approve, and funds go to the freelancer address fixed at creation.
4. **If the client goes silent:** the freelancer can claim after the review window.
5. **If nothing is delivered by the deadline:** anyone can trigger the refund, and it always goes to the pre-set refund address.
6. **Cancel:** only the pre-set guardian can cancel, and only before delivery. Funds go to the refund address.

## Why a stolen key is not enough

Two layers:

**1. On the chain.** QoreChain's EVM lane admits a transaction only from an account that has a registered ML-DSA-87 post-quantum key **and** an open authorisation window, which only that PQ key can open. During development, a classical key alone was refused by the chain: *"no usable registered post-quantum key... no open EVM authorisation window."*

**2. In the contract.** Even if a window is open and the client key is stolen, the attacker can only do what the client role allows: approve payment **to the freelancer**. They cannot cancel, refund early, change the recipient or withdraw. There is no function that does any of those.

Honest limits: an open window does not cap token amounts, and the guardian role in Surety is an ordinary address, not an on-chain post-quantum signature check. See the roadmap.

## PqcCheck: reading PQ key status from Solidity

`contracts/PqcCheck.sol` is a small separate contract that calls QoreChain's `pqcKeyStatus` precompile (`0x...0A02`) and returns whether an account has a registered post-quantum key. On testnet it reported `registered: true` for the demo account. It is the first step toward making Surety's guardian role depend on a real post-quantum check; Surety itself does not call it yet.

## Testnet proof (qorechain-diana)

| Item | Value |
|---|---|
| Surety contract | `0x97aF5176FFDC5B643C11cC0087504c098C789d94` (`qor1j7h4zahlm3dkg0q3esqgw5zvpxx838v5rlrg6a`) |
| Test token (MockToken) | `0x7DDe6AB6b3C0434Fd8183073a444F38bD9BCB1dC` (`qor10h0x4d4ncpp5lkqcxpe6g38n30vmevwugjqwfa`) |
| PqcCheck contract | `0x566B325E3E71333B77BbD3d8067aebb3F55f5150` (`qor12e4nyh37wyenkaam60vqv7htk064752sdf38k6`) |
| Demo account | `qor19v76tqnmklycx2grdh4p5nr2z2m3n72rd4ezld` |

PqcCheck deployment tx: `0x185dea733019abb7348b51eac274ce259e00768e1d70a04fa04b6ea259546d1d`

Demo run (deal #1, 1,000 test tokens):

| Step | Result | Tx |
|---|---|---|
| createDeal | funds locked | `0x2c7c89647d21eb3ec2f297222f7e23fb54ed108f801b92fbc2ac232c8b2d2bf1` |
| cancel (not the guardian) | **reverted** | `0x0c11f6b4a54d7614465a53ef0fa22da39ded9c2d11cbfa7a814cd0381bcd00b0` |
| refund before deadline | **reverted** | `0x1c7155fb7bde50a062e5addcffb99562fdee9911948bafb9447d1e00c61bf7d4` |
| markDelivered | ok | `0xdde674fe71a5bd515dc3b2595dac709b5310b5a939999c278f89583034ecc966` |
| approve | funds released | `0x1d64142448be49a9a94026de787c61f5251d5f20d87a83d6062114e83a4a810c` |

Note: the testnet demo uses one funded account as both client and freelancer, because only that account has a PQ key and an open window. The guardian and refund addresses are throwaway addresses. The local test suite covers the separate roles.

## Run it

Requires Node 20+.

```bash
npm install
npx hardhat test        # 7 tests
npm run demo            # local attack demo
```

Testnet (needs a funded account with a registered PQ key and an open EVM window with "Any contract"):

```bash
# .env
PRIVATE_KEY=0x...        # throwaway testnet key only

npm run deploy:testnet
npx hardhat run scripts/demo-testnet.js --network qoretestnet
npx hardhat run scripts/deploy-pqc.js --network qoretestnet
```

## Tech

Solidity 0.8.24, Hardhat, OpenZeppelin 5.0.2. No QoreChain SDK kits are used in this repository; it runs on the QoreChain EVM lane (chain id 9800).

## Roadmap: QorePay

- Make Surety's guardian actions depend on an on-chain post-quantum check, using the PQC Verify precompile (documented as active on testnet) and the key-status read from PqcCheck.
- Real fUSD settlement (fUSD has 6 decimals and needs a bank-coin to ERC-20 conversion).
- Protected payments with expiry, purpose and refund rules for Nigeria to Ghana trade and freelancer payouts.
- A simple arbiter for disputes.

## Licence

MIT
