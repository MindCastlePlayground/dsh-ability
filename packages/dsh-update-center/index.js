import { join } from 'node:path'
import { existsSync } from 'node:fs'
import { isNewerVersion, compareSemver } from './src/semver.js'
import { scan, sameInstall, fetchIndex, fromIndex } from './src/inventory.js'
import { checkRelease, cachedDownload, download, networkCode, UpdateError } from './src/release.js'
import { diagnose } from './src/transport.js'
import { install, restore, reconcileClient } from './src/install.js'

export const name = 'dsh-update-center'
const path = '/mindcastle-updates'
// DSH can reload every bundle while installBundle is still awaiting its receipt.
const installs = globalThis[Symbol.for('dsh-update-center.installing')] ??= new Map()
const fail = message => { throw new UpdateError(message) }
const label = err => err instanceof UpdateError ? err.message : networkCode(err)
const key = row => JSON.stringify([row.installed, row.spec, row.current, row.enabled, row.block])
const requiresReview = row => row.legacy ||
  (row.name === 'dsh-acp-bridge' && row.enabled && compareSemver(row.current, '0.8.0') <= 0) ||
  (row.name === 'dsh-session-workbench' && !!row.latest && compareSemver(row.current, '2.0.0') < 0 &&
    compareSemver(row.latest?.version, '2.0.0') >= 0)

export function createCenter(ctx, { get, probe = diagnose } = {}) {
  const profile = ctx.get('profileContext')
  const dir = profile?.dir
  const cache = dir && join(dir, name, 'updates')
  let rows = [], running = '', diagnostic = '', trace = [], active, stopped = false
  const log = msg => { trace = [...trace.slice(-79), msg] }
  function refresh() {
    if (!dir) fail('profile')
    rows = scan(dir).map(item => {
      const old = rows.find(candidate => candidate.name === item.name)
      if (old && key(old) === key(item)) return old
      const error = !item.block && old?.error
      return { ...item, state: item.block ? 'blocked' : error ? 'error' : 'idle', error, received: 0 }
    })
  }
  const available = row => !row.block && Boolean(row.latest && !row.installedNow &&
    (row.legacy || isNewerVersion(row.latest.version, row.current)))
  const ready = row => Boolean(row.file && existsSync(row.file))
  function snapshot() {
    if (!running) refresh()
    return { profile: profile.name, running, diagnostic, log: trace.join('\n'),
      cancellable: Boolean(active && !active.signal.aborted && !rows.some(r => r.state === 'installing')),
      rows: rows.map(row => ({
        name: row.name, installed: row.installed, current: row.current, enabled: row.enabled, origin: row.origin,
        state: row.state, issue: row.error || row.block, checked: row.checked, latest: row.latest?.version,
        url: row.latest?.url, notes: row.asset?.notes ?? row.latest?.notes, received: row.received, size: row.asset?.size,
        ready: ready(row), legacy: row.legacy, review: requiresReview(row), available: available(row),
        applied: row.applied, restartReason: row.restartReason,
        missing: Boolean(!row.legacy && row.original && !existsSync(row.original)), previous: row.previous?.current,
        previousName: row.previous?.installed,
      })) }
  }

  async function check(control, list) {
    const signal = AbortSignal.any([control.signal, AbortSignal.timeout(30000)])
    const options = { get, signal, onTrace: log }
    let git
    await Promise.all(list.map(async row => {
      const prior = row.state
      if (row.state === 'restart') return
      Object.assign(row, { state: 'checking', error: null, received: 0, latest: null, asset: null, file: null, checked: null })
      const opts = { ...options, current: row.legacy ? undefined : row.current,
        onTrace: line => log(row.name + ' · ' + line) }
      try {
        const release = row.origin === 'git'
          ? await fromIndex(row, await (git ??= fetchIndex(options)), opts)
          : await checkRelease(row, opts)
        signal.throwIfAborted()
        row.latest = release
        row.checked = Date.now()
        row.installedNow = false
        if (available(row)) {
          const local = join(cache, row.name + '-' + release.version + '.tgz')
          if (row.origin === 'file') row.asset = release
          else if (existsSync(local) || existsSync(local + '.part')) {
            try { row.asset = await checkRelease(row, { ...opts, version: release.version }) }
            catch (err) { signal.throwIfAborted(); log(row.name + ' · ' + label(err)) }
          }
          if (row.asset) Object.assign(row, await cachedDownload(cache, row.asset))
        }
        row.state = available(row) ? (row.file ? 'downloaded' : 'available') : 'current'
      } catch (err) {
        row.state = control.signal.aborted ? 'idle' : 'error'
        row.latest = null
        if (!control.signal.aborted) row.error = signal.aborted ? 'timeout' : label(err)
        if (prior === 'installed' && row.state === 'idle') row.state = prior
      }
    }))
  }

  async function execute(row, action, control) {
    const signal = AbortSignal.any([control.signal, AbortSignal.timeout(180000)])
    const manager = ctx.get('pluginManager')
    row.error = null
    try {
      sameInstall(dir, row)
      const useArchive = action === 'installCached' || (action === 'install' && row.origin === 'file')
      if ((action === 'download' || useArchive) && !ready(row)) {
        if (action === 'installCached') fail('ENOENT')
        row.state = 'downloading'
        const options = { signal, get, onTrace: line => log(row.name + ' · ' + line) }
        row.asset ??= await checkRelease(row, { ...options, version: row.latest.version })
        row.file = await download(cache, row.asset, { ...options, onProgress: n => { row.received = n } })
        row.received = row.asset.size
        sameInstall(dir, row)
      }
      signal.throwIfAborted()
      if (action === 'download') { row.state = 'downloaded'; return }
      row.state = 'installing'
      installs.set(dir, center)
      const result = action === 'rollback'
        ? await restore(manager, dir, row, row.previous)
        : await install(manager, dir, row, useArchive ? row.asset : row.latest, useArchive ? row.file : null, cache)
      const restartReason = result.restartReason || await reconcileClient(ctx, result.row)
      const next = { ...result.row, previous: result.previous, installedNow: true, received: 0,
        applied: !restartReason && result.row.enabled, restartReason,
        state: restartReason ? 'restart' : action === 'rollback' ? 'restored' : 'installed' }
      rows[rows.indexOf(row)] = next
      log(row.name + ' · ' + (next.restartReason || (next.applied ? 'HMR' : 'disabled')) + ' · ' + next.current)
    } catch (err) {
      if (control.signal.aborted && row.state === 'downloading') {
        row.state = 'available'
        return
      }
      row.error = signal.aborted && row.state !== 'installing' ? 'timeout' : label(err)
      row.state = 'error'
      if (['checksum', 'wrongPackage', 'ENOENT'].includes(row.error)) { row.file = null; row.received = 0 }
      log(row.name + ' · ' + row.error)
    } finally {
      if (installs.get(dir) === center) installs.delete(dir)
    }
  }

  function request(action, payload = {}) {
    if (action === 'status') return snapshot()
    if (action === 'cancel') {
      if (!rows.some(r => r.state === 'installing')) active?.abort()
      return snapshot()
    }
    if (running || stopped) fail('busy')
    if (!['check', 'download', 'downloadAll', 'install', 'installCached', 'all', 'diagnose', 'rollback'].includes(action)) fail('badAction')
    refresh()
    const list = rows.filter(r => !r.block && (!payload.name || r.name === payload.name))
    if ((action === 'all' || action === 'downloadAll') && payload.name) fail('badAction')
    const targets = action === 'downloadAll' ? list.filter(r => available(r) && !ready(r))
      : action === 'all' ? list.filter(r => available(r) && !requiresReview(r) &&
      (!r.original || existsSync(r.original))) : list
    if (!['diagnose', 'check', 'all', 'downloadAll'].includes(action)) {
      const [row] = targets
      if (!payload.name || !row || row.current !== payload.current) fail('changed')
      if (action === 'rollback') {
        if (!row.previous || row.previous.current !== payload.target) fail('changed')
      } else if (!available(row) || row.latest.version !== payload.target ||
        (action === 'installCached' && (row.origin !== 'git' || !ready(row)))) fail('checkFirst')
    }
    if (action !== 'diagnose' && !targets.length) fail('checkFirst')
    const control = active = new AbortController()
    running = action
    async function task() {
      if (action === 'diagnose') {
        diagnostic = await probe({ signal: control.signal, get })
      } else if (action === 'check') {
        trace = []
        await check(control, targets)
        if (payload.prefetch === true) {
          for (const row of targets) {
            if (stopped || control.signal.aborted) break
            if (available(row) && !ready(row)) await execute(row, 'download', control)
          }
        }
      } else {
        const operation = action === 'all' ? 'install' : action === 'downloadAll' ? 'download' : action
        for (const row of targets) {
          if (stopped || control.signal.aborted) break
          await execute(row, operation, control)
          if (row.error === 'restoreFailed') break
        }
      }
    }
    void task().catch(err => { diagnostic = label(err) }).finally(() => { running = ''; active = null })
    return snapshot()
  }
  const center = {
    request,
    attach(web) { ctx = web; stopped = false },
    dispose(web) {
      if (web && web !== ctx) return
      stopped = true
      if (installs.get(dir) !== center) active?.abort()
    },
  }
  return center
}

export function apply(ctx) {
  ctx.inject(['connection', 'webServer'], web => {
    const center = installs.get(web.get('profileContext')?.dir) ?? createCenter(web)
    center.attach(web)
    web.effect(() => () => center.dispose(web))
    web.connection.rpc.handle(path, (action, payload, _signal, peer) => {
      const error = code => ({ ok: false, error: { code, message: code, details: {} } })
      if (peer?.principal?.kind !== 'owner') return error('ownerOnly')
      try { return { ok: true, value: center.request(action, payload) } }
      catch (err) { return error(err instanceof UpdateError ? err.message : 'profile') }
    })
  })
}
