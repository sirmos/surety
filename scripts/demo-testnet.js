const { ethers } = require("hardhat");

const SURETY = "0x97aF5176FFDC5B643C11cC0087504c098C789d94";
// If a run stops partway, paste what it printed here so the next run resumes:
const TOKEN_ADDR = "";
const DEAL_ID = "";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BUSY = /too many concurrent|429|503|timeout|ECONNRESET|fetch failed|HH110/i;

async function retry(fn, label, tries = 10) {
  for (let i = 1; i <= tries; i++) {
    try {
      return await fn();
    } catch (e) {
      if (BUSY.test(String(e.message || e)) && i < tries) {
        console.log(`   (${label}: RPC busy, retry ${i}/${tries - 1})`);
        await sleep(i * 3000);
        continue;
      }
      throw e;
    }
  }
}

// Own receipt polling instead of tx.wait()
async function waitTx(hash) {
  for (let i = 0; i < 80; i++) {
    try {
      const r = await ethers.provider.getTransactionReceipt(hash);
      if (r) return r;
    } catch (e) {
      /* RPC busy, keep polling */
    }
    await sleep(3000);
  }
  throw new Error("Timed out waiting for " + hash);
}

function hashOf(tx) {
  return tx.hash || tx.deploymentTransaction().hash;
}

async function sendTx(label, fn) {
  const tx = await retry(fn, label);
  const hash = hashOf(tx);
  console.log(`   ${label} tx: ${hash}`);
  const r = await waitTx(hash);
  if (r.status !== 1) throw new Error(label + " failed on chain");
  await sleep(2000);
  return { tx, r };
}

async function attack(label, fn) {
  try {
    const tx = await retry(fn, label);
    const hash = hashOf(tx);
    console.log(`   ${label} tx: ${hash}`);
    const r = await waitTx(hash);
    console.log(
      r.status === 1
        ? `✅ UNEXPECTED SUCCESS: ${label}`
        : `❌ BLOCKED: ${label} (failed on chain)`
    );
  } catch (e) {
    console.log(`❌ BLOCKED: ${label}`);
  }
  await sleep(2000);
}

async function main() {
  const [me] = await ethers.getSigners();
  console.log("Client (and freelancer for this demo):", me.address);
  const surety = await ethers.getContractAt("Surety", SURETY);
  const amount = ethers.parseUnits("1000", 18);

  let token, tokenAddr;
  if (TOKEN_ADDR) {
    token = await ethers.getContractAt("MockToken", TOKEN_ADDR);
    tokenAddr = TOKEN_ADDR;
    console.log("\n1) Reusing test token:", tokenAddr);
  } else {
    console.log("\n1) Deploy test token and fund the client");
    const factory = await ethers.getContractFactory("MockToken");
    const { r } = await sendTx("deploy token", () =>
      factory.deploy({ gasLimit: 1500000 })
    );
    tokenAddr = r.contractAddress;
    token = await ethers.getContractAt("MockToken", tokenAddr);
    console.log("   >>> TOKEN_ADDR =", tokenAddr);
    await sendTx("mint", () => token.mint(me.address, amount, { gasLimit: 150000 }));
    await sendTx("approve", () => token.approve(SURETY, amount, { gasLimit: 150000 }));
  }

  let id;
  if (DEAL_ID) {
    id = BigInt(DEAL_ID);
    console.log("\n2) Reusing deal id:", id.toString());
  } else {
    console.log("\n2) Client locks 1,000 test tokens in Surety");
    const refundTo = ethers.Wallet.createRandom().address;
    const guardian = ethers.Wallet.createRandom().address;
    const deliverBy = Math.floor(Date.now() / 1000) + 7 * 86400;
    await sendTx("createDeal", () =>
      surety.createDeal(me.address, refundTo, guardian, tokenAddr, amount, deliverBy, {
        gasLimit: 500000,
      })
    );
    id = await retry(() => surety.dealCount(), "dealCount");
    console.log("   >>> DEAL_ID =", id.toString());
  }

  console.log("\n3) Client key 'stolen' - attacker tries:");
  await attack("Cancel escrow", () => surety.cancel(id, { gasLimit: 150000 }));
  await attack("Refund early", () => surety.refundAfterExpiry(id, { gasLimit: 150000 }));
  console.log("   (No function exists to change the recipient or withdraw funds)");

  console.log("\n4) Normal completion");
  await sendTx("markDelivered", () => surety.markDelivered(id, { gasLimit: 150000 }));
  await sendTx("approve deal", () => surety.approve(id, { gasLimit: 200000 }));
  const bal = await retry(() => token.balanceOf(me.address), "balance");
  console.log(`✅ Released. Balance: ${ethers.formatUnits(bal, 18)} tokens`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});