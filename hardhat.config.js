require("@nomicfoundation/hardhat-toolbox");
require("dotenv").config();

const key = process.env.PRIVATE_KEY;
const accounts = /^0x[0-9a-fA-F]{64}$/.test(key || "") ? [key] : [];

module.exports = {
  solidity: {
    version: "0.8.24",
    settings: { evmVersion: "paris", optimizer: { enabled: true, runs: 200 } },
  },
  networks: {
    qoretestnet: {
      url: "https://evm-testnet.qore.host",
      chainId: 9800,
      accounts,
    },
  },
};