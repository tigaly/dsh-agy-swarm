/**
 * Resolve DSH packages for source tests without depending on one machine's layout.
 *
 * Normal source regression (preferred, deterministic RC channel):
 *   npm ci --ignore-scripts
 *   npm test
 *
 * Host-channel contract regression:
 *   DSH_RUNTIME_ENTRY=/path/to/extracted/dsh/index.js npm test
 *
 * Local devDependencies are used first unless a runtime is explicitly selected.
 * DSH_ASAR may point at app.asar when a matching app.asar.unpacked runtime exists.
 */
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve as resolvePath } from 'node:path'
import { pathToFileURL } from 'node:url'

const unpackedEntry = root => join(root, 'resources', 'app.asar.unpacked', 'dsh', 'index.js')

export function runtimeCandidates(env = process.env, platform = process.platform) {
  const candidates = [resolvePath('.runtime', 'dsh', 'index.js')]
  if (platform === 'win32') {
    for (const root of [
      env.LOCALAPPDATA && join(env.LOCALAPPDATA, 'Programs', 'DeepSeek Harness'),
      env.ProgramFiles && join(env.ProgramFiles, 'DeepSeek Harness'),
      env['ProgramFiles(x86)'] && join(env['ProgramFiles(x86)'], 'DeepSeek Harness'),
    ].filter(Boolean)) candidates.push(unpackedEntry(root))
  } else if (platform === 'darwin') {
    candidates.push(
      join('/Applications', 'DeepSeek Harness.app', 'Contents', 'Resources', 'app.asar.unpacked', 'dsh', 'index.js'),
      join(homedir(), 'Applications', 'DeepSeek Harness.app', 'Contents', 'Resources', 'app.asar.unpacked', 'dsh', 'index.js'),
    )
  } else {
    for (const root of ['/opt/DeepSeek Harness', '/opt/deepseek-harness', '/usr/lib/deepseek-harness']) {
      candidates.push(unpackedEntry(root))
    }
  }
  return [...new Set(candidates)]
}

function explicitRuntimeEntry(env) {
  if (env.DSH_RUNTIME_ENTRY) return resolvePath(env.DSH_RUNTIME_ENTRY)
  if (!env.DSH_ASAR) return null
  const archive = resolvePath(env.DSH_ASAR)
  return join(dirname(archive), 'app.asar.unpacked', 'dsh', 'index.js')
}

/** Return a file URL, or null when only optional host-dependent checks must be skipped. */
export function findRuntimeEntry(env = process.env) {
  const explicit = explicitRuntimeEntry(env)
  if (explicit) {
    if (!existsSync(explicit)) {
      throw new Error(`The selected DSH runtime does not exist: ${explicit}\n`
        + 'Set DSH_RUNTIME_ENTRY to an extracted dsh/index.js. DSH_ASAR requires a sibling app.asar.unpacked directory; '
        + 'an app.asar archive alone cannot satisfy Node package resolution.')
    }
    return pathToFileURL(explicit).href
  }
  const discovered = runtimeCandidates(env).find(candidate => existsSync(candidate))
  return discovered ? pathToFileURL(discovered).href : null
}

function missingRuntime(specifier, cause) {
  return new Error(`Cannot resolve ${specifier} from local devDependencies, and no extracted DSH runtime was found.\n`
    + 'Run `npm ci --ignore-scripts` for the locked offline RC regression, or set DSH_RUNTIME_ENTRY to an extracted '
    + 'dsh/index.js for a host-channel contract run. Host-only matrix checks may be skipped when that channel is unavailable.',
  { cause })
}

export async function resolve(specifier, context, nextResolve) {
  if (!specifier.startsWith('@deepseek-ai/')) return nextResolve(specifier, context)

  // An explicit runtime is a channel assertion: never mix it with another local DSH version.
  if (process.env.DSH_RUNTIME_ENTRY || process.env.DSH_ASAR) {
    return nextResolve(specifier, { ...context, parentURL: findRuntimeEntry() })
  }

  try {
    return await nextResolve(specifier, context)
  } catch (error) {
    if (error?.code !== 'ERR_MODULE_NOT_FOUND') throw error
    const runtimeEntry = findRuntimeEntry()
    if (!runtimeEntry) throw missingRuntime(specifier, error)
    return nextResolve(specifier, { ...context, parentURL: runtimeEntry })
  }
}
