/**
 * TapeOut write-side ABI — tape-out and transistor minting.
 *
 * Everything in src/chain/abi.ts is read-only. This file is the only place
 * the write path is described, and nothing in the server imports it: only
 * src/tapeout does, and only its CLI ever signs.
 *
 * Every entry was verified against X Layer mainnet on 2026-11-26, read-only:
 * - TAPEOUT_FEE() → 0.0013 OKB; transistors() → 0x8e71FC45…D9e
 * - tapeout(bytes,uint32,uint32) selector 0x7bd3ac1d exists: a zero-value
 *   eth_call reverts with the reason "tapeout fee." (a selector the contract
 *   does not know reverts with no reason at all)
 * - mint(uint256,uint256) selector 0x1b2ef1ca exists: reverts "insufficient."
 * - mintPrice() 0.0001 OKB · protocolFee() 0.00066 OKB · supplyCap() 10000
 * NAND transistors are token id 0 (as used by every working tape-out script
 * in the field); balanceOf(address,uint256) is ERC-1155.
 */

export const tapeoutProcessorAbi = [
  {
    type: 'function',
    name: 'tapeout',
    stateMutability: 'payable',
    inputs: [
      { name: 'nl', type: 'bytes' },
      { name: 'nIn', type: 'uint32' },
      { name: 'nOut', type: 'uint32' },
    ],
    outputs: [{ type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'TAPEOUT_FEE',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'transistors',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'address' }],
  },
] as const;

export const transistorAbi = [
  {
    type: 'function',
    name: 'mint',
    stateMutability: 'payable',
    inputs: [
      { name: 'id', type: 'uint256' },
      { name: 'amount', type: 'uint256' },
    ],
    outputs: [],
  },
  { type: 'function', name: 'mintPrice', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint256' }] },
  { type: 'function', name: 'supplyCap', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint256' }] },
  { type: 'function', name: 'minted', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint256' }] },
  { type: 'function', name: 'protocolFee', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint256' }] },
  {
    type: 'function',
    name: 'balanceOf',
    stateMutability: 'view',
    inputs: [{ name: 'account', type: 'address' }, { name: 'id', type: 'uint256' }],
    outputs: [{ type: 'uint256' }],
  },
] as const;

/** NAND transistors are token id 0. */
export const NAND_TOKEN_ID = 0n;
