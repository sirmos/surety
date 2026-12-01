// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";

contract MockToken is ERC20 {
    constructor() ERC20("Mock fUSD", "fUSD") {}
    function mint(address to, uint256 amt) external { _mint(to, amt); }
}