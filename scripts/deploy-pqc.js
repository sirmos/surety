const { ethers } = require("hardhat");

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

async function main() {
  const [me] = await ethers.getSigners();
  const factory = await ethers.getContractFactory("PqcCheck");
  const c = await retry(() => factory.deploy({ gasLimit: 1000000 }), "deploy");
  const hash = c.deploymentTransaction().hash;
  console.log("Deployment tx:", hash);

  const receipt = await waitTx(hash);
  if (receipt.status !== 1) throw new Error("Deployment failed on chain");
  const addr = receipt.contractAddress;
  console.log("PqcCheck deployed at:", addr);

  try {
    const pc = await ethers.getContractAt("PqcCheck", addr);
    const reg = await retry(() => pc.isRegistered(me.address), "read");
    console.log("pqcKeyStatus says registered:", reg);
  } catch (e) {
    console.log("Read failed (deployment still stands):", e.shortMessage || e.message);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});