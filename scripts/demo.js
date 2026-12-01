const { ethers } = require("hardhat");

async function attempt(label, fn) {
  try { await fn(); console.log(`✅ ${label}`); }
  catch (e) { console.log(`❌ BLOCKED: ${label}`); }
}

async function main() {
  const [client, freelancer, refundTo, guardian] = await ethers.getSigners();
  const token = await (await ethers.getContractFactory("MockToken")).deploy();
  const surety = await (await ethers.getContractFactory("Surety")).deploy(3 * 86400);
  const amount = ethers.parseUnits("1000", 18);

  await token.mint(client.address, amount);
  await token.connect(client).approve(await surety.getAddress(), amount);
  const deliverBy = Math.floor(Date.now() / 1000) + 7 * 86400;
  await surety.connect(client).createDeal(
    freelancer.address, refundTo.address, guardian.address,
    await token.getAddress(), amount, deliverBy
  );
  console.log("🔒 1,000 fUSD locked in Surety escrow\n");

  console.log("--- Client key stolen. Attacker tries: ---");
  await attempt("Cancel escrow", () => surety.connect(client).cancel(1));
  await attempt("Refund early", () => surety.connect(client).refundAfterExpiry(1));
  await attempt("Mark delivered as client", () => surety.connect(client).markDelivered(1));
  console.log("(No function exists to change recipient or withdraw funds)\n");

  console.log("--- Normal completion ---");
  await surety.connect(freelancer).markDelivered(1);
  await surety.connect(client).approve(1);
  const bal = await token.balanceOf(freelancer.address);
  console.log(`✅ Freelancer received ${ethers.formatUnits(bal, 18)} fUSD`);
}

main().catch((e) => { console.error(e); process.exit(1); });