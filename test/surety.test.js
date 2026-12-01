const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");

describe("Surety", () => {
  let surety, token, client, freelancer, refundTo, guardian, attacker, amount, id;
  const DAY = 86400;

  beforeEach(async () => {
    [client, freelancer, refundTo, guardian, attacker] = await ethers.getSigners();
    token = await (await ethers.getContractFactory("MockToken")).deploy();
    surety = await (await ethers.getContractFactory("Surety")).deploy(3 * DAY);
    amount = ethers.parseUnits("1000", 18);
    await token.mint(client.address, amount);
    await token.connect(client).approve(await surety.getAddress(), amount);
    const deliverBy = (await time.latest()) + 7 * DAY;
    await surety.connect(client).createDeal(
      freelancer.address, refundTo.address, guardian.address,
      await token.getAddress(), amount, deliverBy
    );
    id = 1;
  });

  it("happy path: deliver, approve, freelancer paid", async () => {
    await surety.connect(freelancer).markDelivered(id);
    await surety.connect(client).approve(id);
    expect(await token.balanceOf(freelancer.address)).to.equal(amount);
  });

  it("stolen client key cannot cancel", async () => {
    // attacker holds the client's key => acts as `client`
    await expect(surety.connect(client).cancel(id)).to.be.revertedWithCustomError(surety, "NotAllowed");
  });

  it("stolen client key cannot refund early or redirect funds", async () => {
    await expect(surety.connect(client).refundAfterExpiry(id)).to.be.revertedWithCustomError(surety, "TooEarly");
    await surety.connect(freelancer).markDelivered(id);
    // even if the attacker releases, money only goes to the freelancer
    await surety.connect(client).approve(id);
    expect(await token.balanceOf(attacker.address)).to.equal(0n);
    expect(await token.balanceOf(freelancer.address)).to.equal(amount);
  });

  it("only the freelancer can mark delivered", async () => {
    await expect(surety.connect(client).markDelivered(id)).to.be.revertedWithCustomError(surety, "NotAllowed");
  });

  it("guardian can cancel before delivery; funds go to refundTo", async () => {
    await surety.connect(guardian).cancel(id);
    expect(await token.balanceOf(refundTo.address)).to.equal(amount);
  });

  it("freelancer can claim after review window if client is silent", async () => {
    await surety.connect(freelancer).markDelivered(id);
    await expect(surety.connect(freelancer).claimAfterReview(id)).to.be.revertedWithCustomError(surety, "TooEarly");
    await time.increase(3 * DAY + 1);
    await surety.connect(freelancer).claimAfterReview(id);
    expect(await token.balanceOf(freelancer.address)).to.equal(amount);
  });

  it("refund after expiry goes to refundTo", async () => {
    await time.increase(7 * DAY + 1);
    await surety.connect(attacker).refundAfterExpiry(id);
    expect(await token.balanceOf(refundTo.address)).to.equal(amount);
  });
});