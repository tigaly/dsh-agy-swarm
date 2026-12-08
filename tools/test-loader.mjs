/**
 * Test loader for running this package's suites straight from source.
 *
 * The package's DSH peers (`@deepseek-ai/*`) are not installed next to the
 * source tree — they live inside the running Harness installation. This loader
 * keeps bare `@deepseek-ai/*` specifiers resolving from that installation while
 * everything else (including `zod`, which IS a normal dependency here) resolves
 * normally.
 *
 * Usage:
 *   node --import ./tools/register-test-loader.mjs --test test/*.test.js test/*.test.mjs
 *
 * Override the runtime entry with DSH_RUNTIME_ENTRY when the installation moves.
 */
import { existsSync } from 'node:fs'

// An app.asar archive cannot satisfy bare package resolution, so the peers must
// come from an extracted copy of the installed runtime. `tools/extract-runtime.mjs`
// produces one; lead's scratch copy is the conventional fallback.
const CANDIDATES = [
  'N:/pi-tmp/dsh-asar/dsh/index.js',
  'D:/pi/dsh-agy-swarm/.runtime/dsh/index.js',
  'C:/Users/Admin/AppData/Local/Programs/DeepSeek Harness/resources/app.asar.unpacked/dsh/index.js',
]

function pickRuntime() {
  if (process.env.DSH_RUNTIME_ENTRY) return process.env.DSH_RUNTIME_ENTRY
  for (const candidate of CANDIDATES) {
    if (existsSync(candidate)) return `file:///${candidate}`
  }
  return `file:///${CANDIDATES[0]}`
}

const runtimeEntry = pickRuntime()

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith('@deepseek-ai/')) {
    return nextResolve(specifier, { ...context, parentURL: runtimeEntry })
  }
  return nextResolve(specifier, context)
}
