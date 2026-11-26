/**
 * Accounts for local-fork rehearsals ONLY.
 *
 * anvil's well-known default test keys are a trap on a fork of a real chain.
 * Those addresses have been used on real mainnets by other people and carry
 * code there — on X Layer both defaults are EIP-7702-delegated (23 bytes,
 * 0xef0100 ‖ address). A contract that checks `msg.sender.code.length` then
 * treats the "wallet" as a contract: TapeOut's mint, for one, demands an
 * ERC-1155 receiver hook from it and reverts with ERC1155InvalidReceiver.
 * A rehearsal must therefore use a key that has never been used anywhere.
 *
 * `anvil_setBalance` exists only on anvil. Callers must already have passed
 * the rehearsal branch of the spend guard (local node, anvil fork).
 */
import { toHex, type PublicClient } from 'viem';
import { generatePrivateKey, privateKeyToAccount, type PrivateKeyAccount } from 'viem/accounts';

export async function newForkAccount(publicClient: PublicClient, okb = 1n): Promise<PrivateKeyAccount> {
  const account = privateKeyToAccount(generatePrivateKey());
  await publicClient.request({
    method: 'anvil_setBalance',
    params: [account.address, toHex(okb * 10n ** 18n)],
  } as never);
  return account;
}
