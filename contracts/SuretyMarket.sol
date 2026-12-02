// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Minimal view of the deployed Surety escrow. `deals(id)` in Surety returns
///         nine static values, which is byte-for-byte the same as one static struct.
interface ISurety {
    struct DealRaw {
        address client;
        address freelancer;
        address refundTo;
        address guardian;
        address token;
        uint256 amount;
        uint64 deliverBy;
        uint64 reviewUntil;
        uint8 state;
    }

    function dealCount() external view returns (uint256);

    function deals(uint256 id) external view returns (DealRaw memory);
}

/// @title SuretyMarket
/// @notice Public profiles and service listings for the Surety escrow marketplace.
///         It never holds funds: money only ever moves inside the Surety escrow.
///         Everything stored here is public on chain.
contract SuretyMarket {
    ISurety public immutable surety;

    uint256 public constant MAX_PAGE = 50;
    uint256 public constant MAX_NAME = 60;
    uint256 public constant MAX_BIO = 600;
    uint256 public constant MAX_SKILLS = 200;
    uint256 public constant MAX_COUNTRY = 40;
    uint256 public constant MAX_LINK = 120;
    uint256 public constant MAX_TITLE = 100;
    uint256 public constant MAX_DESC = 800;
    uint256 public constant MAX_CATEGORY = 40;

    struct ProfileInput {
        string name;
        string bio;
        string skills;
        string country;
        string link;
        bool isFreelancer;
        bool isClient;
    }

    struct Profile {
        string name;
        string bio;
        string skills;
        string country;
        string link;
        bool isFreelancer;
        bool isClient;
        uint64 updatedAt; // 0 means "no profile"
    }

    struct ServiceInput {
        string title;
        string description;
        string category;
        address token;
        uint256 price;
        uint32 deliveryDays;
    }

    struct Service {
        uint256 id;
        address owner;
        string title;
        string description;
        string category;
        address token;
        uint256 price;
        uint32 deliveryDays;
        bool active;
        uint64 createdAt;
    }

    struct DealView {
        uint256 id;
        address client;
        address freelancer;
        address refundTo;
        address guardian;
        address token;
        uint256 amount;
        uint64 deliverBy;
        uint64 reviewUntil;
        uint8 state;
    }

    mapping(address => Profile) private _profiles;
    address[] private _members;
    mapping(uint256 => Service) private _services;
    uint256 public serviceCount;

    event ProfileSet(address indexed user, bool isFreelancer, bool isClient);
    event ServiceCreated(uint256 indexed id, address indexed owner, uint256 price);
    event ServiceStatus(uint256 indexed id, bool active);

    error InvalidInput();
    error NotFreelancer();
    error NotOwner();
    error NoSuchService();

    constructor(address surety_) {
        if (surety_ == address(0)) revert InvalidInput();
        surety = ISurety(surety_);
    }

    // ---------------------------------------------------------------- profiles

    function setProfile(ProfileInput calldata input) external {
        uint256 n = bytes(input.name).length;
        if (n == 0 || n > MAX_NAME) revert InvalidInput();
        if (bytes(input.bio).length > MAX_BIO) revert InvalidInput();
        if (bytes(input.skills).length > MAX_SKILLS) revert InvalidInput();
        if (bytes(input.country).length > MAX_COUNTRY) revert InvalidInput();
        if (bytes(input.link).length > MAX_LINK) revert InvalidInput();
        if (!input.isFreelancer && !input.isClient) revert InvalidInput();

        Profile storage p = _profiles[msg.sender];
        if (p.updatedAt == 0) _members.push(msg.sender);

        p.name = input.name;
        p.bio = input.bio;
        p.skills = input.skills;
        p.country = input.country;
        p.link = input.link;
        p.isFreelancer = input.isFreelancer;
        p.isClient = input.isClient;
        p.updatedAt = uint64(block.timestamp);

        emit ProfileSet(msg.sender, input.isFreelancer, input.isClient);
    }

    function hasProfile(address user) external view returns (bool) {
        return _profiles[user].updatedAt != 0;
    }

    function getProfile(address user) external view returns (Profile memory) {
        return _profiles[user];
    }

    function getProfiles(address[] calldata users) external view returns (Profile[] memory out) {
        if (users.length > MAX_PAGE) revert InvalidInput();
        out = new Profile[](users.length);
        for (uint256 i = 0; i < users.length; i++) {
            out[i] = _profiles[users[i]];
        }
    }

    function memberCount() external view returns (uint256) {
        return _members.length;
    }

    /// @param start zero-based index into the member list
    function getMembers(uint256 start, uint256 count) external view returns (address[] memory out) {
        uint256 total = _members.length;
        if (count > MAX_PAGE) count = MAX_PAGE;
        if (start >= total || count == 0) return new address[](0);
        uint256 end = start + count;
        if (end > total) end = total;
        out = new address[](end - start);
        for (uint256 i = start; i < end; i++) {
            out[i - start] = _members[i];
        }
    }

    // ---------------------------------------------------------------- services

    function createService(ServiceInput calldata s) external returns (uint256 id) {
        if (!_profiles[msg.sender].isFreelancer) revert NotFreelancer();

        uint256 t = bytes(s.title).length;
        if (t == 0 || t > MAX_TITLE) revert InvalidInput();
        if (bytes(s.description).length > MAX_DESC) revert InvalidInput();
        if (bytes(s.category).length > MAX_CATEGORY) revert InvalidInput();
        if (s.token == address(0) || s.price == 0) revert InvalidInput();
        if (s.deliveryDays == 0 || s.deliveryDays > 365) revert InvalidInput();

        id = ++serviceCount;
        Service storage v = _services[id];
        v.id = id;
        v.owner = msg.sender;
        v.title = s.title;
        v.description = s.description;
        v.category = s.category;
        v.token = s.token;
        v.price = s.price;
        v.deliveryDays = s.deliveryDays;
        v.active = true;
        v.createdAt = uint64(block.timestamp);

        emit ServiceCreated(id, msg.sender, s.price);
    }

    function setServiceActive(uint256 id, bool active) external {
        if (id == 0 || id > serviceCount) revert NoSuchService();
        Service storage v = _services[id];
        if (v.owner != msg.sender) revert NotOwner();
        v.active = active;
        emit ServiceStatus(id, active);
    }

    /// @param start first service id to return (ids start at 1)
    function getServices(uint256 start, uint256 count) external view returns (Service[] memory out) {
        uint256 total = serviceCount;
        if (start == 0) start = 1;
        if (count > MAX_PAGE) count = MAX_PAGE;
        if (start > total || count == 0) return new Service[](0);
        uint256 end = start + count - 1;
        if (end > total) end = total;
        out = new Service[](end - start + 1);
        for (uint256 i = start; i <= end; i++) {
            out[i - start] = _services[i];
        }
    }

    // ------------------------------------------------------------------- deals

    /// @notice Batch read of Surety deals so a page needs one call, not one per deal.
    /// @param start first deal id to return (ids start at 1)
    function getDeals(uint256 start, uint256 count) external view returns (DealView[] memory out) {
        uint256 total = surety.dealCount();
        if (start == 0) start = 1;
        if (count > MAX_PAGE) count = MAX_PAGE;
        if (start > total || count == 0) return new DealView[](0);
        uint256 end = start + count - 1;
        if (end > total) end = total;
        out = new DealView[](end - start + 1);
        for (uint256 i = start; i <= end; i++) {
            out[i - start] = _dealView(i);
        }
    }

    function _dealView(uint256 id) private view returns (DealView memory v) {
        ISurety.DealRaw memory r = surety.deals(id);
        v.id = id;
        v.client = r.client;
        v.freelancer = r.freelancer;
        v.refundTo = r.refundTo;
        v.guardian = r.guardian;
        v.token = r.token;
        v.amount = r.amount;
        v.deliverBy = r.deliverBy;
        v.reviewUntil = r.reviewUntil;
        v.state = r.state;
    }
}
