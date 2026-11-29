// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title Append-only anchors and attestations for off-chain hash-chained ledgers.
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
///
/// `attest` is the same idea for findings that are not a sequence: a sweep
/// result, a policy-drift set, a gate run. Event-only on purpose — the log is
/// the record, so there is no storage to grief and almost no gas, and the
/// `by` address in the event says whose claim it is.
contract LedgerAnchor {
    event Anchored(uint256 indexed seq, bytes32 root, address indexed by, uint256 at);
    event Attested(bytes32 indexed kind, bytes32 root, address indexed by, uint256 at);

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

    /// @notice An append-only attestation of an artifact. No storage: the log
    ///         is the record, and anyone can filter by `kind` and `by`.
    /// @param kind what is being attested, e.g. keccak256("sweep.v1")
    /// @param root hash over the artifact being attested
    function attest(bytes32 kind, bytes32 root) external {
        emit Attested(kind, root, msg.sender, block.timestamp);
    }
}
