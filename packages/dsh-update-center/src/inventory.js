import { readFileSync, realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { githubFetch } from './transport.js'
import { normalizeVersion, isNewerVersion } from './semver.js'
import { UpdateError } from './release.js'

export const catalog = [
  ['dsh-session-workbench', 'dsh-session-workbench'],
  ['dsh-inkmotion', 'dsh-ink-motion', 'dsh-display'],
  ['dsh-acp-bridge', 'aaa-dsh-releases'],
  ['dsh-longturn', 'dsh-long-turn', 'dsh-persistent-mode'],
  ['stop-that-shit-dsh', 'dsh-stop-that-shit'],
  ['dsh-sse-agent', 'dsh-sse-agent'],
].map(([name, repo, old]) => ({ name, repo: 'MindCastlePlayground/' + repo, old }))

const repo = 'MindCastlePlayground/dsh-ability'
const raw = 'https://raw.githubusercontent.com/' + repo
const manifest = dir => JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8').replace(/^\uFEFF/, ''))

export const gitSpec = (name, commit) => 'git+https://github.com/' + repo + '.git#' + commit + '&path:/packages/' + name

export function pinned(spec, name) {
  if (typeof spec !== 'string') return null
  const parts = spec.split('#')
  if (parts.length !== 2 || !/^(?:github:|(?:git\+)?https:\/\/github\.com\/|(?:git\+)?ssh:\/\/git@github\.com\/|git@github\.com:)MindCastlePlayground\/dsh-(?:ability|plugins)(?:\.git)?\/?$/i.test(parts[0])) return null
  const params = parts[1].split('&')
  const commit = params.find(p => /^[a-f0-9]{40}$/i.test(p))
  const path = params.find(p => p.startsWith('path:'))?.slice(5).replace(/^\/+|\/+$/g, '')
  return params.length === 2 && commit && path === 'packages/' + name ? commit.toLowerCase() : null
}

export function scan(dir) {
  const profile = manifest(dir)
  const deps = profile.dependencies ?? {}
  const selected = profile.dsh?.profile?.bundles
  if (!Array.isArray(selected)) throw new UpdateError('profile')
  const found = name => name && (Object.hasOwn(deps, name) || selected.includes(name))
  return catalog.flatMap(item => {
    const { name, old } = item
    const useOld = found(old) && (!found(name) || (selected.includes(old) && !selected.includes(name)))
    const installed = useOld ? old : found(name) ? name : null
    if (!installed) return []
    const spec = deps[installed] || ''
    const enabled = selected.includes(installed)
    const legacy = installed !== name
    const origin = pinned(spec, installed) ? 'git' : /^file:.+\.tgz$/i.test(spec) ? 'file' : 'external'
    const row = { ...item, installed, spec, enabled, legacy, origin }
    try {
      const modules = realpathSync(join(dir, 'node_modules'))
      const actual = realpathSync(join(modules, installed))
      const location = relative(modules, actual)
      const pkg = manifest(actual)
      if (pkg.name !== installed || !normalizeVersion(pkg.version) || !pkg.dsh?.bundle) throw new Error()
      row.current = pkg.version
      const client = pkg.exports?.['./client']
      if (pkg.dsh.client && typeof client === 'string' && client.startsWith('./')) {
        const path = resolve(actual, client)
        if (path.startsWith(actual + sep)) row.clientFile = path
      }
      if (origin === 'external' || (legacy && origin !== 'file') || isAbsolute(location) ||
          location === '..' || location.startsWith('..' + sep)) row.block = 'unmanaged'
      if (!legacy && old && selected.includes(old)) row.block = 'conflict'
      if (legacy && found(name)) row.block = 'inactiveNew'
      if (legacy && !enabled) row.block = 'inactiveLegacy'
      if (origin === 'file') row.original = resolve(dir, spec.slice(5).replace(/^~(?=[\\/])/, () => homedir()))
    } catch { row.block = 'incompleteProfile' }
    return [row]
  })
}

export function sameInstall(dir, row) {
  const actual = scan(dir).find(r => r.name === row.name)
  if (!actual || actual.block || actual.current !== row.current || actual.spec !== row.spec ||
      actual.enabled !== row.enabled || actual.installed !== row.installed) throw new UpdateError('changed')
}

async function readPublic(url, { get = githubFetch, signal, onTrace }) {
  const response = await get(url, { signal, onTrace, redirect: 'error', headers: { 'User-Agent': 'dsh-update-center' } })
  if (!response.ok) {
    await response.body?.cancel?.()
    throw new UpdateError('HTTP ' + response.status)
  }
  let bytes = 0
  const chunks = []
  for await (const chunk of response.body) {
    bytes += chunk.length
    if (bytes > 3 * 1024 * 1024) throw new UpdateError('badIndex')
    chunks.push(chunk)
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')) }
  catch { throw new UpdateError('badIndex') }
}

export const fetchIndex = options => readPublic(raw + '/main/index.json', options)

export async function fromIndex(item, index, options) {
  const entries = index?.plugins?.filter?.(plugin => plugin.name === item.name)
  const latest = entries?.length === 1 && entries[0].versions?.[0]
  const pin = latest?.source
  if (!pin || pin.type !== 'git' || pin.url !== 'https://github.com/' + repo ||
      pin.path !== 'packages/' + item.name || !/^[a-f0-9]{40}$/.test(pin.commit) ||
      !/^\d+\.\d+\.\d+(?:-hub\.\d+)?$/.test(latest.version)) throw new UpdateError('badIndex')
  const version = latest.version
  if (isNewerVersion(version, item.current)) {
    const pkg = await readPublic(raw + '/' + pin.commit + '/' + pin.path + '/package.json', options)
    if (pkg.name !== item.name || pkg.version !== version || !pkg.dsh?.bundle ||
        pkg.engines?.dsh !== latest.engines?.dsh) throw new UpdateError('badIndex')
  }
  return { version, commit: pin.commit, spec: gitSpec(item.name, pin.commit),
    url: 'https://github.com/' + item.repo + '/releases/tag/v' + version }
}
