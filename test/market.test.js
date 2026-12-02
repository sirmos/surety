const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("SuretyMarket", () => {
  let surety, token, market, freelancer, client, guardian, other;
  const DAY = 86400;

  const profile = (over = {}) => ({
    name: "Ada Okafor",
    bio: "Full-stack developer in Lagos.",
    skills: "Solidity, React",
    country: "Nigeria",
    link: "https://example.com/ada",
    isFreelancer: true,
    isClient: false,
    ...over,
  });

  const service = (tokenAddr, over = {}) => ({
    title: "Build your landing page",
    description: "Responsive page, delivered in a week.",
    category: "Development",
    token: tokenAddr,
    price: ethers.parseUnits("250", 18),
    deliveryDays: 7,
    ...over,
  });

  beforeEach(async () => {
    [freelancer, client, guardian, other] = await ethers.getSigners();
    token = await (await ethers.getContractFactory("MockToken")).deploy();
    surety = await (await ethers.getContractFactory("Surety")).deploy(3 * DAY);
    market = await (await ethers.getContractFactory("SuretyMarket")).deploy(await surety.getAddress());
  });

  it("stores and returns a profile, and counts members once", async () => {
    expect(await market.hasProfile(freelancer.address)).to.equal(false);
    await market.connect(freelancer).setProfile(profile());
    await market.connect(freelancer).setProfile(profile({ bio: "Updated bio" }));
    expect(await market.hasProfile(freelancer.address)).to.equal(true);
    const p = await market.getProfile(freelancer.address);
    expect(p.name).to.equal("Ada Okafor");
    expect(p.bio).to.equal("Updated bio");
    expect(p.isFreelancer).to.equal(true);
    expect(await market.memberCount()).to.equal(1n);
    const members = await market.getMembers(0, 10);
    expect(members.length).to.equal(1);
    expect(members[0]).to.equal(freelancer.address);
  });

  it("rejects bad profiles", async () => {
    await expect(market.connect(freelancer).setProfile(profile({ name: "" })))
      .to.be.revertedWithCustomError(market, "InvalidInput");
    await expect(market.connect(freelancer).setProfile(profile({ name: "x".repeat(61) })))
      .to.be.revertedWithCustomError(market, "InvalidInput");
    await expect(market.connect(freelancer).setProfile(profile({ bio: "x".repeat(601) })))
      .to.be.revertedWithCustomError(market, "InvalidInput");
    await expect(market.connect(freelancer).setProfile(profile({ isFreelancer: false, isClient: false })))
      .to.be.revertedWithCustomError(market, "InvalidInput");
  });

  it("only freelancers can create services", async () => {
    const t = await token.getAddress();
    await expect(market.connect(other).createService(service(t)))
      .to.be.revertedWithCustomError(market, "NotFreelancer");
    await market.connect(client).setProfile(profile({ name: "Client Co", isFreelancer: false, isClient: true }));
    await expect(market.connect(client).createService(service(t)))
      .to.be.revertedWithCustomError(market, "NotFreelancer");
  });

  it("validates service input", async () => {
    const t = await token.getAddress();
    await market.connect(freelancer).setProfile(profile());
    await expect(market.connect(freelancer).createService(service(t, { title: "" })))
      .to.be.revertedWithCustomError(market, "InvalidInput");
    await expect(market.connect(freelancer).createService(service(t, { price: 0n })))
      .to.be.revertedWithCustomError(market, "InvalidInput");
    await expect(market.connect(freelancer).createService(service(t, { deliveryDays: 0 })))
      .to.be.revertedWithCustomError(market, "InvalidInput");
    await expect(market.connect(freelancer).createService(service(t, { deliveryDays: 366 })))
      .to.be.revertedWithCustomError(market, "InvalidInput");
    await expect(market.connect(freelancer).createService(service(ethers.ZeroAddress)))
      .to.be.revertedWithCustomError(market, "InvalidInput");
  });

  it("creates, lists (with paging) and toggles services", async () => {
    const t = await token.getAddress();
    await market.connect(freelancer).setProfile(profile());
    await market.connect(freelancer).createService(service(t));
    await market.connect(freelancer).createService(service(t, { title: "Logo design", category: "Design" }));
    await market.connect(freelancer).createService(service(t, { title: "Translate to Yoruba", category: "Translation" }));
    expect(await market.serviceCount()).to.equal(3n);

    const all = await market.getServices(1, 50);
    expect(all.length).to.equal(3);
    expect(all[0].id).to.equal(1n);
    expect(all[1].title).to.equal("Logo design");
    expect(all[2].owner).to.equal(freelancer.address);
    expect(all[0].active).to.equal(true);

    const page2 = await market.getServices(3, 50);
    expect(page2.length).to.equal(1);
    expect((await market.getServices(4, 50)).length).to.equal(0);

    await expect(market.connect(other).setServiceActive(2, false))
      .to.be.revertedWithCustomError(market, "NotOwner");
    await market.connect(freelancer).setServiceActive(2, false);
    expect((await market.getServices(2, 1))[0].active).to.equal(false);
    await expect(market.connect(freelancer).setServiceActive(9, false))
      .to.be.revertedWithCustomError(market, "NoSuchService");
  });

  it("mirrors Surety deals through getDeals", async () => {
    const t = await token.getAddress();
    const amount = ethers.parseUnits("250", 18);
    await token.mint(client.address, amount);
    await token.connect(client).approve(await surety.getAddress(), amount);
    const latest = (await ethers.provider.getBlock("latest")).timestamp;
    await surety.connect(client).createDeal(
      freelancer.address, client.address, guardian.address, t, amount, latest + 7 * DAY
    );

    const deals = await market.getDeals(1, 50);
    expect(deals.length).to.equal(1);
    expect(deals[0].id).to.equal(1n);
    expect(deals[0].client).to.equal(client.address);
    expect(deals[0].freelancer).to.equal(freelancer.address);
    expect(deals[0].guardian).to.equal(guardian.address);
    expect(deals[0].amount).to.equal(amount);
    expect(deals[0].state).to.equal(1n); // Funded

    await surety.connect(freelancer).markDelivered(1);
    expect((await market.getDeals(1, 50))[0].state).to.equal(2n); // Delivered
    await surety.connect(client).approve(1);
    expect((await market.getDeals(1, 50))[0].state).to.equal(3n); // Released

    expect((await market.getDeals(2, 50)).length).to.equal(0);
  });
});
