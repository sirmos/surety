const { ethers } = require("hardhat");

async function main() {
  const surety = await (await ethers.getContractFactory("Surety")).deploy(3 * 86400);
  await surety.waitForDeployment();
  console.log("Surety deployed to:", await surety.getAddress());
}

main().catch((e) => { console.error(e); process.exit(1); });