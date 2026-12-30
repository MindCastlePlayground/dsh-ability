import { createHash } from 'node:crypto'
import { mkdir, open, readFile, rename, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { gunzip } from 'node:zlib'
import { githubFetch } from './transport.js'
import { isNewerVersion, normalizeVersion } from './semver.js'

const unpack = promisify(gunzip)
const maxSize = 64 * 1024 * 1024
export class UpdateError extends Error {}

async function discard(response) {
  if (response.body?.cancel) await response.body.cancel()
  else response.body?.destroy()
}

async function metadata(response) {
  if (!response.ok) {
    await discard(response)
    throw new UpdateError('HTTP ' + response.status)
  }
  const chunks = []
  let size = 0
  for await (const chunk of response.body) {
    size += chunk.length
    if (size > 1024 * 1024) throw new UpdateError('invalidRelease')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

function releaseFor(item, tag) {
  if (!item || !/^[a-z0-9][a-z0-9._-]*$/.test(item.name) ||
      !/^[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9][A-Za-z0-9._-]*$/.test(item.repo)) {
    throw new UpdateError('invalidRelease')
  }
  // Hub releases use a numbered hub suffix even though GitHub marks them stable.
  const version = normalizeVersion(tag)
  if (!version || !/^v(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-hub\.(?:0|[1-9]\d*))?$/.test(tag) || tag !== 'v' + version) {
    throw new UpdateError('invalidRelease')
  }
  return {
    version, name: item.name + '-' + version + '.tgz', packageName: item.name,
    url: 'https://github.com/' + item.repo + '/releases/tag/' + tag,
  }
}

function downloadUrl(release) {
  return release.url.replace('/releases/tag/', '/releases/download/') + '/' + release.name
}

function asset(release, digest, size, notes = '', publishedAt = null) {
  const hash = typeof digest === 'string' && /^sha256:([a-f0-9]{64})$/i.exec(digest)
  if (!hash || !Number.isSafeInteger(size) || size < 1 || size > maxSize) throw new UpdateError('invalidAsset')
  return { ...release, sha256: hash[1].toLowerCase(), size, notes: notes.slice(0, 12000), publishedAt }
}

async function checkWeb(item, get, signal, onTrace, current) {
  const base = 'https://github.com/' + item.repo + '/releases'
  const headers = { 'User-Agent': item.name + '-updater' }
  const latest = await get(base + '/latest', { headers, signal, onTrace, redirect: 'manual' })
  const location = latest.headers.get('location')
  await discard(latest)
  if (![301, 302, 303, 307, 308].includes(latest.status) || !location) throw new UpdateError('rateLimit')
  let target
  try { target = new URL(location, base) } catch { throw new UpdateError('invalidRelease') }
  const release = releaseFor(item, target.pathname.split('/').at(-1))
  if (target.href !== release.url) throw new UpdateError('invalidRelease')
  if (current && !isNewerVersion(release.version, current)) return release
  return webAsset(release, get, signal, onTrace, headers)
}

async function webAsset(release, get, signal, onTrace, headers) {
  const base = release.url.split('/tag/')[0]
  const html = await metadata(await get(base + '/expanded_assets/v' + release.version, { headers, signal, onTrace, redirect: 'error' }))
  const path = new URL(downloadUrl(release)).pathname
  const rows = html.split(/<li\b/i).filter(row => row.includes('href="' + path + '"'))
  const digest = rows.length === 1 && /\bvalue="(sha256:[a-f0-9]{64})"/i.exec(rows[0].split('</li>')[0])
  if (!digest) throw new UpdateError('invalidAsset')
  const head = await get(downloadUrl(release), { headers, signal, onTrace, method: 'HEAD' })
  await discard(head)
  if (!head.ok) throw new UpdateError('HTTP ' + head.status)
  return asset(release, digest[1], Number(head.headers.get('content-length')))
}

export async function checkRelease(item, { signal, onTrace, get = githubFetch, current, version } = {}) {
  // Validate the supplied identity before constructing network URLs.
  const target = releaseFor(item, 'v' + (version || '0.0.0'))
  const headers = { 'User-Agent': item.name + '-updater', Accept: 'application/vnd.github+json' }
  if (process.env.GITHUB_TOKEN) headers.Authorization = 'Bearer ' + process.env.GITHUB_TOKEN
  const endpoint = version ? 'tags/v' + target.version : 'latest'
  const res = await get('https://api.github.com/repos/' + item.repo + '/releases/' + endpoint, { headers, redirect: 'error', signal, onTrace })
  if (res.status === 429 || (res.status === 403 && res.headers.get('x-ratelimit-remaining') === '0')) {
    await discard(res)
    if (version) return webAsset(target, get, signal, onTrace, { 'User-Agent': headers['User-Agent'] })
    return checkWeb(item, get, signal, onTrace, current)
  }
  const raw = await metadata(res)
  let data
  try { data = JSON.parse(raw) } catch { throw new UpdateError('invalidRelease') }
  if (!data || data.draft || data.prerelease) throw new UpdateError('invalidRelease')
  const release = releaseFor(item, data.tag_name)
  if (version && release.version !== version) throw new UpdateError('invalidRelease')
  if (current && !isNewerVersion(release.version, current)) return release
  const matches = Array.isArray(data.assets) ? data.assets.filter(a => a?.name === release.name) : []
  if (matches.length !== 1) throw new UpdateError('invalidAsset')
  const a = matches[0]
  if (a.state !== 'uploaded' || a.browser_download_url !== downloadUrl(release)) throw new UpdateError('invalidAsset')
  return asset(release, a.digest, a.size, typeof data.body === 'string' ? data.body : '', data.published_at)
}

export function networkCode(err) {
  const code = err?.cause?.code || err?.code
  return typeof code === 'string' && /^[A-Z0-9_]{2,48}$/.test(code) ? code : 'NETWORK_ERROR'
}

function validateFileRelease(release) {
  if (!release || typeof release.packageName !== 'string' || !/^[a-z0-9][a-z0-9._-]*$/.test(release.packageName) ||
      typeof release.version !== 'string' || !/^\d+\.\d+\.\d+(?:-hub\.\d+)?$/.test(release.version) ||
      release.name !== release.packageName + '-' + release.version + '.tgz' ||
      !/^[a-f0-9]{64}$/.test(release.sha256) || !Number.isSafeInteger(release.size) || release.size < 1 || release.size > maxSize) {
    throw new UpdateError('invalidAsset')
  }
  const match = typeof release.url === 'string' && /^https:\/\/github\.com\/([A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9][A-Za-z0-9._-]*)\/releases\/tag\/v(.+)$/.exec(release.url)
  if (!match || releaseFor({ name: release.packageName, repo: match[1] }, 'v' + release.version).url !== release.url) throw new UpdateError('invalidAsset')
}

// Inspect the manifest in memory. Archive paths are never extracted.
export async function verifyFile(file, release) {
  validateFileRelease(release)
  const info = await stat(file)
  if (!info.isFile() || info.size !== release.size) throw new UpdateError('checksum')
  const bytes = await readFile(file)
  if (createHash('sha256').update(bytes).digest('hex') !== release.sha256) throw new UpdateError('checksum')
  try {
    const tar = await unpack(bytes, { maxOutputLength: 128 * 1024 * 1024 })
    let found = false
    for (let pos = 0; pos + 512 <= tar.length && tar[pos];) {
      const path = tar.toString('utf8', pos, pos + 100).split('\0')[0]
      const sizeText = tar.toString('ascii', pos + 124, pos + 136).replace(/\0.*$/, '').trim()
      if (!/^[0-7]+$/.test(sizeText)) throw new Error()
      const size = parseInt(sizeText, 8)
      if (!Number.isSafeInteger(size) || pos + 512 + size > tar.length) throw new Error()
      if (path === 'package/package.json') {
        if (found || size > 1024 * 1024 || ![0, 48].includes(tar[pos + 156])) throw new Error()
        const pkg = JSON.parse(tar.toString('utf8', pos + 512, pos + 512 + size))
        if (pkg.name !== release.packageName || pkg.version !== release.version || !pkg.dsh?.bundle) throw new Error()
        found = true
      }
      pos += 512 + Math.ceil(size / 512) * 512
    }
    if (!found) throw new Error()
  } catch { throw new UpdateError('wrongPackage') }
}

async function lengthOf(file) {
  try { return (await stat(file)).size }
  catch (err) { if (err.code === 'ENOENT') return 0; throw err }
}

export async function cachedDownload(dir, release) {
  validateFileRelease(release)
  const file = join(dir, release.name)
  if (await lengthOf(file)) {
    try {
      await verifyFile(file, release)
      return { file, received: release.size }
    } catch (err) { if (!(err instanceof UpdateError)) throw err }
  }
  const size = await lengthOf(file + '.part')
  return { file: null, received: size <= release.size ? size : 0 }
}

export async function download(dir, release, { signal, onTrace, onProgress, get = githubFetch, force = false } = {}) {
  validateFileRelease(release)
  signal?.throwIfAborted()
  await mkdir(dir, { recursive: true })
  const file = join(dir, release.name)
  const part = file + '.part'
  if (force) await rm(part, { force: true })
  let received = await lengthOf(part)
  if (received > release.size) received = 0
  if (received < release.size) {
    const headers = { 'User-Agent': release.packageName + '-updater', Accept: 'application/octet-stream' }
    if (received) headers.Range = 'bytes=' + received + '-'
    const res = await get(downloadUrl(release), { headers, signal, onTrace })
    if (res.status === 200) received = 0
    else if (res.status !== 206 || !received || res.headers.get('content-range') !== 'bytes ' + received + '-' + (release.size - 1) + '/' + release.size) {
      await discard(res)
      if (received && [206, 416].includes(res.status)) return download(dir, release, { signal, onTrace, onProgress, get, force: true })
      throw new UpdateError('HTTP ' + res.status)
    }
    const fd = await open(part, received ? 'a' : 'w')
    try {
      for await (const chunk of res.body) {
        signal?.throwIfAborted()
        if (received + chunk.length > release.size) throw new UpdateError('checksum')
        await fd.writeFile(chunk)
        received += chunk.length
        onProgress?.(received)
      }
    } finally { await fd.close() }
    if (received !== release.size) throw new UpdateError('incomplete')
  }
  signal?.throwIfAborted()
  try { await verifyFile(part, release) }
  catch (err) {
    if (err instanceof UpdateError) await rm(part, { force: true })
    throw err
  }
  signal?.throwIfAborted()
  await rename(part, file)
  return file
}
