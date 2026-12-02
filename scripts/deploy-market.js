const fs = require("fs");
const path = require("path");
const { ethers } = require("hardhat");

const SURETY = "0x97aF5176FFDC5B643C11cC0087504c098C789d94";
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
  console.log("Deploying SuretyMarket from:", me.address);

  const factory = await ethers.getContractFactory("SuretyMarket");
  const c = await retry(() => factory.deploy(SURETY, { gasLimit: 5000000 }), "deploy");
  const hash = c.deploymentTransaction().hash;
  console.log("Deployment tx:", hash);

  const receipt = await waitTx(hash);
  if (receipt.status !== 1) throw new Error("Deployment failed on chain");
  const addr = receipt.contractAddress;
  console.log("SuretyMarket deployed at:", addr);

  // Sanity read
  try {
    const m = await ethers.getContractAt("SuretyMarket", addr);
    const n = await retry(() => m.serviceCount(), "read");
    const s = await retry(() => m.surety(), "read");
    console.log("serviceCount:", n.toString(), "| linked Surety:", s);
  } catch (e) {
    console.log("Sanity read failed (deployment still stands):", e.shortMessage || e.message);
  }

  // Put the address into the web app automatically
  const html = path.join(__dirname, "..", "docs", "index.html");
  if (fs.existsSync(html)) {
    const src = fs.readFileSync(html, "utf8");
    const re = /(market:\s*")[^"]*(")/;
    if (re.test(src)) {
      fs.writeFileSync(html, src.replace(re, `$1${addr}$2`));
      console.log("Updated docs/index.html with the new market address.");
    } else {
      console.log("Could not find the market line in docs/index.html. Paste the address in by hand.");
    }
  } else {
    console.log("docs/index.html not found. Paste the address into the app config by hand.");
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
