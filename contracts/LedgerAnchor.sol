// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title Append-only anchors for off-chain hash-chained ledgers.
/// @notice Writes an off-chain ledger's head hash on chain so the ledger is
///         independently timestamped: entry #4 must have existed before the
///         block that carries its root.
///
/// Every anchoring address owns its own sequence. That differs from a single
/// global sequence on purpose: with one shared `lastSeq`, a permissionless
/// `anchor()` lets anyone post one huge sequence number and permanently
/// block every other ledger from anchoring, and lets one ledger's numbering
/// collide with another's. Keyed by sender, a ledger can only ever block
/// itself. No owner, no key to manage.
///
/// A sequence number is monotonic per anchorer, so an anchor can never be
/// overwritten — only superseded by a later one.
contract LedgerAnchor {
    event Anchored(uint256 indexed seq, bytes32 root, address indexed by, uint256 at);

    /// anchorer -> ledger seq -> ledger head hash
    mapping(address => mapping(uint256 => bytes32)) public rootAt;
    /// anchorer -> highest seq anchored so far
    mapping(address => uint256) public lastSeq;

    function anchor(uint256 seq, bytes32 root) external {
        require(seq > lastSeq[msg.sender], "seq must increase");
        lastSeq[msg.sender] = seq;
        rootAt[msg.sender][seq] = root;
        emit Anchored(seq, root, msg.sender, block.timestamp);
    }
}
