/**
 * Shared input/output identity guard for the read-only CLIs.
 *
 * Both preview CLIs (simulate-team, acceptance) must never write their own output over the
 * configuration / board snapshot they are reading. A plain string comparison is not enough on
 * Windows: `board.json` and `BOARD.JSON` (or a short name, or a link) can name the same file.
 * Comparing the resolved real path — plus the device+inode pair when both names already exist —
 * refuses those aliases before any write (v0.7.11 评审 D).
 */
import { realpath, stat } from 'node:fs/promises'
import path from 'node:path'

const fold = value => process.platform === 'win32' ? value.toLowerCase() : value

async function identity(value) {
  const absolute = path.resolve(value)
  try {
    const real = await realpath(absolute)
    // BigInt stats keep the 64-bit Windows file index exact (the Number form loses precision).
    const info = await stat(real, { bigint: true })
    return { path: fold(real), dev: info.dev, ino: info.ino }
  } catch {
    // The output usually does not exist yet; compare the absolute name it would get.
    return { path: fold(absolute), dev: -1n, ino: -1n }
  }
}

/** True when both names refer to (or would create) the same file. */
export async function sameFile(left, right) {
  if (!left || !right) return false
  const [a, b] = await Promise.all([identity(left), identity(right)])
  if (a.path === b.path) return true
  // Hard links share an inode while `realpath` keeps two names; -1n means "did not exist".
  return a.ino > 0n && b.ino > 0n && a.dev === b.dev && a.ino === b.ino
}
