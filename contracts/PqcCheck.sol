// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IPqcKeyStatus {
    function pqcKeyStatus(address account)
        external
        view
        returns (bool registered, uint8 algorithmId, bytes memory pubkey);
}

/// @notice Reads an account's post-quantum key status from QoreChain's
///         pqcKeyStatus precompile (0x...0A02).
contract PqcCheck {
    address public constant PRECOMPILE = address(uint160(0xA02));

    function isRegistered(address account) external view returns (bool) {
        (bool registered, , ) = IPqcKeyStatus(PRECOMPILE).pqcKeyStatus(account);
        return registered;
    }

    function algorithmOf(address account) external view returns (uint8) {
        (, uint8 algorithmId, ) = IPqcKeyStatus(PRECOMPILE).pqcKeyStatus(account);
        return algorithmId;
    }
}