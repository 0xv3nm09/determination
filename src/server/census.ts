/**
 * Census scanner — shared by the API route and the seed script (audit H2/H5).
 * Batched at 8, capped, every row cached with the block hash it was read at.
 */
import { createHash } from 'node:crypto';
import { client } from '../chain/client.js';
import { processorAbi } from '../chain/abi.js';
import { decodeNetlist } from '../engine/netlist.js';
import { db } from './db.js';

const CHUNK = 8;
const sha = (s: string | Buffer) => createHash('sha256').update(s).digest('hex');

export async function scanProcessor(addr: `0x${string}`, cap = 200): Promise<{
  scanned: number;
  errors: number;
  total: number;
  blockHash: string;
}> {
  const head = await client.getBlock({ blockTag: 'latest' });
  const nextId = Number(
    await client.readContract({ address: addr, abi: processorAbi, functionName: 'nextId' }),
  );
  // nextId is the LAST ASSIGNED id (circuit #49 exists while nextId reads 49)
  const total = Math.min(nextId, cap);

  const upsert = db.prepare(
    `INSERT INTO circuits (processor, circuitId, nIn, nOut, nState, gateCount, netlistHex, netlistSha256, blockHash, verifiedAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(processor, circuitId) DO UPDATE SET
       nIn=excluded.nIn, nOut=excluded.nOut, nState=excluded.nState,
       gateCount=excluded.gateCount, netlistHex=excluded.netlistHex,
       netlistSha256=excluded.netlistSha256, blockHash=excluded.blockHash,
       verifiedAt=excluded.verifiedAt`,
  );

  let scanned = 0;
  let errors = 0;
  for (let start = 1; start <= total; start += CHUNK) {
    const batch = Array.from({ length: Math.min(CHUNK, total - start + 1) }, (_, k) => {
      const id = start + k;
      return Promise.all([
        client.readContract({ address: addr, abi: processorAbi, functionName: 'circuitInfo', args: [BigInt(id)] }),
        client.readContract({ address: addr, abi: processorAbi, functionName: 'netlist', args: [BigInt(id)] }),
      ])
        .then(([info, netlistHex]) => {
          const [nIn, nOut, nState] = (info as [bigint, bigint, bigint]).map(Number) as [number, number, number];
          let gateCount = 0;
          try {
            gateCount = decodeNetlist(netlistHex as string).length;
          } catch {
            gateCount = -1;
          }
          upsert.run(
            addr.toLowerCase(),
            id,
            nIn,
            nOut,
            nState,
            gateCount,
            netlistHex as string,
            sha(Buffer.from((netlistHex as string).slice(2), 'hex')),
            head.hash,
            Date.now(),
          );
          return true;
        })
        .catch(() => false);
    });
    const results = await Promise.all(batch);
    scanned += results.filter(Boolean).length;
    errors += results.filter((r) => !r).length;
  }
  return { scanned, errors, total: nextId, blockHash: head.hash };
}
