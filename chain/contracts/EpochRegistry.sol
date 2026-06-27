// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @title EpochRegistry
/// @notice Publishes the Merkle root of the active subscriber set per epoch.
/// Observers can read roots but learn only "a set of some size exists for
/// epoch N" — never the membership. Revocation = omit from the next root;
/// renewal = keep. No revocation list, no per-credential revocation proofs.
contract EpochRegistry {
    address public issuer;
    uint256 public currentEpoch;
    mapping(uint256 => uint256) private _roots; // epoch => merkle root

    event RootPublished(uint256 indexed epoch, uint256 root);

    constructor() {
        issuer = msg.sender;
    }

    modifier onlyIssuer() {
        require(msg.sender == issuer, "EpochRegistry: not issuer");
        _;
    }

    function publishRoot(uint256 epoch, uint256 root) external onlyIssuer {
        _roots[epoch] = root;
        if (epoch > currentEpoch) currentEpoch = epoch;
        emit RootPublished(epoch, root);
    }

    function getRoot(uint256 epoch) external view returns (uint256) {
        return _roots[epoch];
    }
}
