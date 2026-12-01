// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title Surety
/// @notice Escrow for cross-border freelance work. Deal terms are immutable
///         once funded. A stolen client key can only release payment to the
///         freelancer; it cannot cancel, redirect or withdraw.
contract Surety is ReentrancyGuard {
    using SafeERC20 for IERC20;

    enum State { None, Funded, Delivered, Released, Refunded, Cancelled }

    struct Deal {
        address client;
        address freelancer;
        address refundTo;   // fixed at creation; the only place refunds go
        address guardian;   // PQ-protected account; the only one who can cancel
        IERC20 token;
        uint256 amount;
        uint64 deliverBy;
        uint64 reviewUntil;
        State state;
    }

    uint64 public immutable reviewWindow;
    uint256 public dealCount;
    mapping(uint256 => Deal) public deals;

    event DealCreated(uint256 indexed id, address indexed client, address indexed freelancer, uint256 amount);
    event Delivered(uint256 indexed id, uint64 reviewUntil);
    event Released(uint256 indexed id, address indexed freelancer, uint256 amount);
    event Refunded(uint256 indexed id, address indexed refundTo, uint256 amount);
    event Cancelled(uint256 indexed id, address indexed refundTo, uint256 amount);

    error InvalidParams();
    error WrongState();
    error NotAllowed();
    error TooEarly();

    constructor(uint64 _reviewWindow) {
        reviewWindow = _reviewWindow;
    }

    /// @notice Client locks funds. Approve this contract for `amount` first.
    function createDeal(
        address freelancer,
        address refundTo,
        address guardian,
        IERC20 token,
        uint256 amount,
        uint64 deliverBy
    ) external nonReentrant returns (uint256 id) {
        if (
            freelancer == address(0) || refundTo == address(0) || guardian == address(0) ||
            guardian == msg.sender || guardian == freelancer ||
            amount == 0 || deliverBy <= block.timestamp
        ) revert InvalidParams();

        id = ++dealCount;
        deals[id] = Deal({
            client: msg.sender,
            freelancer: freelancer,
            refundTo: refundTo,
            guardian: guardian,
            token: token,
            amount: amount,
            deliverBy: deliverBy,
            reviewUntil: 0,
            state: State.Funded
        });

        token.safeTransferFrom(msg.sender, address(this), amount);
        emit DealCreated(id, msg.sender, freelancer, amount);
    }

    /// @notice Freelancer marks work as delivered; starts the review window.
    function markDelivered(uint256 id) external {
        Deal storage d = deals[id];
        if (d.state != State.Funded) revert WrongState();
        if (msg.sender != d.freelancer) revert NotAllowed();
        d.state = State.Delivered;
        d.reviewUntil = uint64(block.timestamp) + reviewWindow;
        emit Delivered(id, d.reviewUntil);
    }

    /// @notice Client approves; funds go to the fixed freelancer address.
    function approve(uint256 id) external nonReentrant {
        Deal storage d = deals[id];
        if (d.state != State.Delivered) revert WrongState();
        if (msg.sender != d.client) revert NotAllowed();
        _release(id, d);
    }

    /// @notice If the client never responds, the freelancer can claim after review window.
    function claimAfterReview(uint256 id) external nonReentrant {
        Deal storage d = deals[id];
        if (d.state != State.Delivered) revert WrongState();
        if (msg.sender != d.freelancer) revert NotAllowed();
        if (block.timestamp <= d.reviewUntil) revert TooEarly();
        _release(id, d);
    }

    /// @notice If nothing was delivered by the deadline, anyone can trigger the
    ///         refund. Funds always go to the pre-set refundTo address.
    function refundAfterExpiry(uint256 id) external nonReentrant {
        Deal storage d = deals[id];
        if (d.state != State.Funded) revert WrongState();
        if (block.timestamp <= d.deliverBy) revert TooEarly();
        d.state = State.Refunded;
        d.token.safeTransfer(d.refundTo, d.amount);
        emit Refunded(id, d.refundTo, d.amount);
    }

    /// @notice Only the guardian can cancel, and only before delivery.
    function cancel(uint256 id) external nonReentrant {
        Deal storage d = deals[id];
        if (d.state != State.Funded) revert WrongState();
        if (msg.sender != d.guardian) revert NotAllowed();
        d.state = State.Cancelled;
        d.token.safeTransfer(d.refundTo, d.amount);
        emit Cancelled(id, d.refundTo, d.amount);
    }

    function _release(uint256 id, Deal storage d) private {
        d.state = State.Released;
        d.token.safeTransfer(d.freelancer, d.amount);
        emit Released(id, d.freelancer, d.amount);
    }
}