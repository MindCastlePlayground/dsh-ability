import { createHash } from 'node:crypto'
import { readFile, realpath, stat, mkdir, copyFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { scan, sameInstall, pinned, gitSpec } from './inventory.js'
import { verifyFile, UpdateError } from './release.js'
import { compareSemver } from './semver.js'

function receipt(result) {
  if (result?.failedAt === 'spec-host') throw new UpdateError('gitConnection')
  if (result?.failedAt === 'registry') throw new UpdateError('registry')
  if (result?.error?.code === 'incompatible-version') throw new UpdateError('incompatible')
  if (!['applied', 'restart-required'].includes(result?.application)) throw new UpdateError('installFailed')
  if (result.application === 'applied') return null
  const reasons = ['no-hmr', 'package-moved', 'host-module', 'unmanaged-plugin', 'module-comparison']
  return reasons.includes(result.restartReason) ? result.restartReason : 'restart'
}

// The installer can finish before the client watcher, or keep serving the
// old pnpm directory. Check the same artifact baseline the DSH watcher uses.
export async function reconcileClient(ctx, row) {
  if (!row.enabled || !row.clientFile) return null
  try {
    const registry = ctx.get('clientModules')
    const baseline = () => registry?.artifactBaseline?.(row.installed)
    const current = baseline()
    if (!current) return 'module-comparison'
    const path = await realpath(row.clientFile)
    if (await realpath(current.path) !== path) return 'package-moved'
    const file = await stat(path)
    const matches = b => b && b.size === file.size && b.mtimeMs === file.mtimeMs && b.ctimeMs === file.ctimeMs
    if (matches(current)) return null
    registry.rebuilt(row.installed)
    const refreshed = baseline()
    return matches(refreshed) && await realpath(refreshed.path) === path ? null : 'module-comparison'
  } catch (err) {
    return err.code === 'ENOENT' ? 'package-moved' : 'module-comparison'
  }
}

async function savePrevious(row, cache) {
  const { legacy, installed, current, enabled, spec } = row
  const previous = { legacy, installed, current, enabled, spec }
  if (row.origin === 'git') {
    previous.spec = gitSpec(installed, pinned(spec, installed))
    return previous
  }
  if (legacy) return previous
  const info = await stat(row.original).catch(err => {
    if (err.code !== 'ENOENT') throw err
    return null
  })
  if (!info) return null
  if (!info.isFile() || info.size > 64 * 1024 * 1024) throw new UpdateError('backupFailed')
  const hash = createHash('sha256').update(await readFile(row.original)).digest('hex')
  const dir = join(cache, 'previous', hash)
  const filename = row.installed + '-' + row.current + '.tgz'
  const release = { name: filename, version: row.current, packageName: row.installed, size: info.size,
    sha256: hash, url: 'https://github.com/' + row.repo + '/releases/tag/v' + row.current }
  await verifyFile(row.original, release)
  await mkdir(dir, { recursive: true })
  const path = join(dir, filename)
  if (resolve(row.original) !== path) await copyFile(row.original, path)
  await verifyFile(path, release)
  return { ...previous, path, release }
}

function assertResult(dir, name, enabled, version, pin, file) {
  const result = scan(dir).find(r => r.installed === name)
  if (!result || result.block || result.current !== version || result.enabled !== enabled ||
      (pin ? pinned(result.spec, name) !== pin : result.original !== resolve(file))) throw new UpdateError('changed')
  return result
}

async function toggle(manager, name, value) {
  const result = await manager.setBundleEnabled(name, value)
  return receipt(result)
}

async function replace(manager, dir, name, enabled, version, spec, pin) {
  // installBundle reconciles selected rows through DSH's HMR service.
  const restartReason = receipt(await manager.installBundle(spec, { enabled, expected: { name, version } }))
  return { row: assertResult(dir, name, enabled, version, pin, spec), restartReason }
}

export async function restore(manager, dir, current, previous) {
  sameInstall(dir, current)
  if (previous.legacy) {
    let restart = null
    if (current.enabled) restart = await toggle(manager, current.name, false)
    if (previous.enabled) restart = await toggle(manager, previous.installed, true) || restart
    const row = scan(dir).find(r => r.name === current.name)
    if (row?.installed !== previous.installed || row.current !== previous.current ||
        row.enabled !== previous.enabled || row.block !== 'inactiveNew') throw new UpdateError('restoreFailed')
    return { restartReason: restart, row }
  }
  if (previous.path) await verifyFile(previous.path, previous.release)
  sameInstall(dir, current)
  return replace(manager, dir, previous.installed, previous.enabled, previous.current,
    previous.path || previous.spec, pinned(previous.spec, previous.installed))
}

async function resumeUnchanged(manager, dir, row) {
  const actual = scan(dir).find(x => x.name === row.name)
  if (actual?.installed === row.installed && actual.current === row.current && actual.spec === row.spec && !actual.enabled) {
    await toggle(manager, row.installed, true)
  }
}

export async function install(manager, dir, row, latest, file, cache) {
  sameInstall(dir, row)
  if (!manager?.installBundle) throw new UpdateError('noManager')
  if (file) await verifyFile(file, latest)
  const previous = await savePrevious(row, cache)
  sameInstall(dir, row)
  const pause = row.enabled && (row.legacy ||
    (row.name === 'dsh-acp-bridge' && compareSemver(row.current, '0.8.0') <= 0))
  try {
    if (pause && await toggle(manager, row.installed, false)) throw new UpdateError('pauseFirst')
    const updated = await replace(manager, dir, row.name, row.enabled, latest.version, file || latest.spec, latest.commit)
    return { ...updated, previous }
  } catch (err) {
    // Only roll back our own target. Do not overwrite a concurrent installation.
    try {
      const actual = scan(dir).find(x => x.name === row.name)
      if (actual?.current === latest.version && actual.installed === row.name &&
          (file ? actual.original === resolve(file) : pinned(actual.spec, row.name) === latest.commit)) {
        if (!previous) throw new UpdateError('noBackup')
        await restore(manager, dir, actual, previous)
        throw new UpdateError('reverted')
      }
      if (pause) await resumeUnchanged(manager, dir, row)
    } catch (recovery) {
      if (recovery.message === 'reverted') throw recovery
      throw new UpdateError('restoreFailed')
    }
    throw err instanceof UpdateError ? err : new UpdateError('installFailed')
  }
}
