import { execFile } from 'node:child_process'
import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import tls from 'node:tls'

const HOSTS = new Set(['api.github.com', 'github.com', 'release-assets.githubusercontent.com', 'objects.githubusercontent.com', 'raw.githubusercontent.com', 'codeload.github.com'])
const MAX_REDIRECTS = 10
const WIN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'
let winProxy, winProxyAt = 0, winProxyQuery

function abortError() {
  return Object.assign(new Error('The operation was aborted'), { name: 'AbortError' })
}

function checkedUrl(input, base) {
  const raw = String(input)
  // URL normalizes explicit default ports and empty userinfo away.
  const authority = /^(?:[a-z][a-z\d+.-]*:)?\/\/([^/?#]*)/i.exec(raw.trim())
  if (raw.includes('\\') || (/^[a-z][a-z\d+.-]*:/i.test(raw.trim()) && !/^https:\/\/[^/]/i.test(raw.trim())) ||
      (raw.trim().startsWith('//') && !authority?.[1])) throw new Error('Invalid GitHub URL')
  if (authority && /[@:]/.test(authority[1])) throw new Error('Invalid GitHub URL')
  const url = new URL(raw, base)
  if (url.protocol !== 'https:' || !HOSTS.has(url.hostname) || url.username || url.password || url.port) {
    throw new Error('Invalid GitHub URL')
  }
  return url
}

function getEnvInsensitive(env, name) {
  if (!env || typeof env !== 'object') return ''
  const upper = env[name.toUpperCase()]
  if (typeof upper === 'string' && upper.trim()) return upper.trim()
  const lower = env[name.toLowerCase()]
  if (typeof lower === 'string' && lower.trim()) return lower.trim()
  return ''
}

function normalizeProxyUrlString(raw) {
  const s = String(raw || '').trim()
  if (!s) return null
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) return s
  return `http://${s}`
}

function isSupportedHttpProxyUrl(raw) {
  const normalized = normalizeProxyUrlString(raw)
  if (!normalized) return null
  try {
    const parsed = new URL(normalized)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
    if (!parsed.hostname) return null
    return parsed
  } catch {
    return null
  }
}

/**
 * Parse Windows WinINET `ProxyServer` value into protocol -> proxy URL.
 * Supports both `"127.0.0.1:7890"` and `"http=127.0.0.1:7890;https=127.0.0.1:7890"`.
 */
function parseWindowsProxyServer(raw, targetProtocol = 'https:') {
  const s = String(raw || '').trim()
  if (!s) return null
  if (!s.includes('=')) {
    return isSupportedHttpProxyUrl(s)
  }
  const map = new Map()
  for (const part of s.split(';')) {
    const idx = part.indexOf('=')
    if (idx <= 0) continue
    const key = part.slice(0, idx).trim().toLowerCase()
    const val = part.slice(idx + 1).trim()
    if (key && val) map.set(key, val)
  }
  const want = targetProtocol === 'http:' ? ['http', 'https'] : ['https', 'http']
  for (const k of want) {
    if (map.has(k)) {
      const parsed = isSupportedHttpProxyUrl(map.get(k))
      if (parsed) return parsed
    }
  }
  return null
}

/**
 * Match a hostname (and optional port) against a comma/semicolon-separated
 * NO_PROXY / Windows ProxyOverride list.
 */
function isHostBypassed(targetUrl, noProxyRaw) {
  if (!noProxyRaw || typeof noProxyRaw !== 'string') return false
  const hostname = String(targetUrl.hostname || '').toLowerCase().replace(/^\[|\]$/g, '')
  const port = targetUrl.port || (targetUrl.protocol === 'https:' ? '443' : '80')
  if (!hostname) return false

  const entries = noProxyRaw.split(/[,;\s]+/).map((s) => s.trim().toLowerCase()).filter(Boolean)
  for (const entry of entries) {
    if (entry === '*') return true
    if (entry === '<local>') {
      if (!hostname.includes('.')) return true
      continue
    }
    if (entry.includes('*')) {
      const reStr = '^' + entry.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$'
      if (new RegExp(reStr, 'i').test(hostname)) return true
      continue
    }
    if (entry.includes('/')) {
      const [baseIp, bitsStr] = entry.split('/')
      const bits = Number(bitsStr)
      if (Number.isInteger(bits) && bits >= 0 && bits <= 32 && net.isIPv4(baseIp) && net.isIPv4(hostname)) {
        const toInt = (ip) => ip.split('.').reduce((acc, oct) => ((acc << 8) | (Number(oct) & 255)) >>> 0, 0)
        const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0
        if (((toInt(baseIp) & mask) >>> 0) === ((toInt(hostname) & mask) >>> 0)) return true
      }
      continue
    }
    let ruleHost = entry
    let rulePort = null
    const colonIdx = entry.lastIndexOf(':')
    if (colonIdx > 0 && !entry.includes(']')) {
      const maybePort = entry.slice(colonIdx + 1)
      if (/^\d+$/.test(maybePort)) {
        ruleHost = entry.slice(0, colonIdx)
        rulePort = maybePort
      }
    }
    if (rulePort && rulePort !== port) continue
    if (ruleHost.startsWith('.')) {
      const suffix = ruleHost.slice(1)
      if (hostname === suffix || hostname.endsWith(ruleHost)) return true
    } else if (hostname === ruleHost || hostname.endsWith(`.${ruleHost}`)) {
      return true
    }
  }
  return false
}


async function windowsProxy() {
  if (process.platform !== 'win32') return null
  if (winProxy && Date.now() - winProxyAt < 30000) return winProxy
  if (!winProxyQuery) {
    winProxyQuery = new Promise(resolve => execFile('reg', ['query', WIN_KEY], { timeout: 1500, windowsHide: true }, (err, stdout) => {
      if (err) return resolve({})
      const enabled = /ProxyEnable\s+REG_DWORD\s+0x([0-9a-f]+)/i.exec(stdout)
      const server = /ProxyServer\s+REG_SZ\s+([^\r\n]+)/i.exec(stdout)
      const override = /ProxyOverride\s+REG_SZ\s+([^\r\n]+)/i.exec(stdout)
      resolve({ enabled: enabled && parseInt(enabled[1], 16), server: server?.[1]?.trim(), override: override?.[1]?.trim() })
    })).then(value => {
      winProxy = value
      winProxyAt = Date.now()
      return value
    }).finally(() => { winProxyQuery = null })
  }
  return winProxyQuery
}

async function proxies(url) {
  const env = process.env
  if (isHostBypassed(url, getEnvInsensitive(env, 'NO_PROXY'))) return { candidates: [], bypass: 'NO_PROXY' }
  const candidates = []
  const add = (source, raw) => {
    const proxy = isSupportedHttpProxyUrl(raw)
    if (proxy && !candidates.some(c => c.url.href === proxy.href)) candidates.push({ source, url: proxy })
  }
  for (const key of ['DSWB_UPDATE_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'HTTP_PROXY']) {
    add(key, getEnvInsensitive(env, key))
  }
  const system = await windowsProxy()
  if (system?.enabled && system.server) {
    if (!isHostBypassed(url, system.override)) add('wininet', parseWindowsProxyServer(system.server, url.protocol))
    else if (!candidates.length) return { candidates, bypass: 'ProxyOverride' }
  }
  return { candidates, bypass: null }
}

function tunnel(proxy, target, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError())
    const authority = target.hostname + ':443'
    const headers = { Host: authority }
    if (proxy.username || proxy.password) {
      headers['Proxy-Authorization'] = 'Basic ' + Buffer.from(decodeURIComponent(proxy.username) + ':' + decodeURIComponent(proxy.password)).toString('base64')
    }
    const req = (proxy.protocol === 'https:' ? https : http).request({
      hostname: proxy.hostname, port: proxy.port || (proxy.protocol === 'https:' ? 443 : 80),
      method: 'CONNECT', path: authority, headers, agent: false,
    })
    const abort = () => { req.destroy(); reject(abortError()) }
    const done = () => signal?.removeEventListener('abort', abort)
    signal?.addEventListener('abort', abort, { once: true })
    req.once('connect', (res, socket, head) => {
      done()
      if (res.statusCode !== 200) {
        socket.destroy()
        return reject(Object.assign(new Error('Proxy CONNECT failed'), { proxyFailure: true }))
      }
      if (head.length) socket.unshift(head)
      resolve(socket)
    })
    req.once('error', err => { done(); reject(signal?.aborted ? abortError() : Object.assign(err, { proxyFailure: true })) })
    req.end()
  })
}

async function request(url, proxy, method, headers, signal) {
  if (signal?.aborted) throw abortError()
  const socket = proxy ? await tunnel(proxy, url, signal) : null
  if (signal?.aborted) { socket?.destroy(); throw abortError() }
  return new Promise((resolve, reject) => {
    // A custom TLS connection has no default HTTPS agent. Set the authority
    // explicitly so Node never sends Host: api.github.com:80 through CONNECT.
    const options = { hostname: url.hostname, port: 443, path: url.pathname + url.search, method, headers: { ...headers, host: url.hostname } }
    if (socket) options.createConnection = () => tls.connect({ socket, servername: url.hostname })
    const req = https.request(options)
    let response
    const abort = () => {
      const error = abortError()
      if (response) response.destroy(error)
      else { req.destroy(); reject(error) }
    }
    const done = () => signal?.removeEventListener('abort', abort)
    signal?.addEventListener('abort', abort, { once: true })
    req.once('error', err => { if (!response) { done(); reject(signal?.aborted ? abortError() : err) } })
    req.once('response', res => {
      response = res
      // An abort can occur before the caller begins consuming the stream.
      res.on('error', () => {})
      res.once('close', done)
      res.once('end', done)
      res.cancel = () => res.destroy()
      const status = res.statusCode || 0
      resolve({ status, ok: status >= 200 && status < 300, headers: new Headers(res.headers), body: res })
    })
    req.end()
  })
}

export async function githubFetch(input, { method = 'GET', headers, signal, redirect = 'follow', onTrace } = {}) {
  if (!['follow', 'manual', 'error'].includes(redirect)) throw new Error('Invalid redirect mode')
  const trace = message => { try { onTrace?.(message) } catch {} }
  let url = checkedUrl(input instanceof URL ? input.href : input?.url || input)
  const currentHeaders = new Headers(headers)
  method = String(method).toUpperCase()
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (signal?.aborted) throw abortError()
    const { candidates } = await proxies(url)
    if (signal?.aborted) throw abortError()
    let result
    for (const candidate of candidates.length ? candidates : [{ source: 'direct' }]) {
      trace(candidate.source)
      try {
        result = await request(url, candidate.url, method, Object.fromEntries(currentHeaders), signal)
        break
      } catch (err) {
        if (signal?.aborted) throw abortError()
        if (err.proxyFailure && candidate !== candidates.at(-1)) continue
        trace('REQUEST_FAILED')
        throw err
      }
    }
    trace(url.hostname + ' HTTP ' + result.status)
    if (![301, 302, 303, 307, 308].includes(result.status) || redirect === 'manual') return result
    const location = result.headers.get('location')
    if (!location) return result
    result.body.destroy()
    if (redirect === 'error') throw new Error('Redirect disallowed')
    const next = checkedUrl(location, url)
    if (next.origin !== url.origin) currentHeaders.delete('authorization')
    if ((result.status === 303 && method !== 'HEAD') || ([301, 302].includes(result.status) && method === 'POST')) method = 'GET'
    url = next
  }
  throw new Error('Too many redirects')
}

// Diagnostics deliberately report only source names, host names and status codes.
const probeUrls = [
  'https://api.github.com/',
  'https://github.com/',
  'https://raw.githubusercontent.com/github/gitignore/main/README.md',
  'https://codeload.github.com/github/gitignore/zip/refs/heads/main',
]

function bounded(promise, signal) {
  if (signal.aborted) return Promise.reject(abortError())
  return new Promise((resolve, reject) => {
    const abort = () => reject(abortError())
    signal.addEventListener('abort', abort, { once: true })
    Promise.resolve(promise).then(resolve, reject).finally(() => signal.removeEventListener('abort', abort))
  })
}

function probeProxy(proxy, signal) {
  return new Promise(resolve => {
    const started = Date.now()
    const socket = net.createConnection({
      host: proxy.hostname.replace(/^\[|\]$/g, ''),
      port: Number(proxy.port) || (proxy.protocol === 'https:' ? 443 : 80),
    })
    let finished = false
    const finish = result => {
      if (finished) return
      finished = true
      signal.removeEventListener('abort', abort)
      socket.destroy()
      resolve(result + ' (' + (Date.now() - started) + 'ms)')
    }
    const abort = () => finish('TIMEOUT')
    if (signal.aborted) return abort()
    signal.addEventListener('abort', abort, { once: true })
    socket.setTimeout(2000, abort)
    socket.once('connect', () => finish('OK'))
    socket.once('error', () => finish('FAIL'))
  })
}

export async function diagnose({ signal, get = githubFetch } = {}) {
  const started = Date.now()
  const control = new AbortController()
  const timer = setTimeout(() => control.abort(), 12000)
  const deadline = signal ? AbortSignal.any([signal, control.signal]) : control.signal
  try {
    if (signal?.aborted) throw abortError()
    const routes = await bounded(Promise.all(probeUrls.map(async url => ({ url, ...await proxies(new URL(url)) }))), deadline)
    const sources = new Map()
    const lines = ['GitHub network diagnostics']
    for (const { url, candidates, bypass } of routes) {
      const host = new URL(url).hostname
      lines.push(host + ' route: ' + (bypass ? 'direct (' + bypass + ')' : candidates.map(c => c.source).join(', ') || 'direct (no proxy)'))
      for (const candidate of candidates) if (!sources.has(candidate.source)) sources.set(candidate.source, candidate.url)
    }
    const tcp = await Promise.all([...sources].map(async ([source, url]) => source + ' TCP: ' + await probeProxy(url, deadline)))
    lines.push(...tcp)
    const probes = await Promise.all(probeUrls.map(async url => {
      const host = new URL(url).hostname
      const begin = Date.now()
      try {
        const response = await bounded(get(url, { method: 'HEAD', redirect: 'manual', signal: deadline }), deadline)
        if (response.body?.cancel) void Promise.resolve(response.body.cancel()).catch(() => {})
        else response.body?.destroy?.()
        return host + ' HTTP ' + (Number.isInteger(response.status) ? response.status : 'UNKNOWN') + ' (' + (Date.now() - begin) + 'ms)'
      } catch {
        return host + ' ' + (deadline.aborted ? 'TIMEOUT' : 'NETWORK_ERROR') + ' (' + (Date.now() - begin) + 'ms)'
      }
    }))
    lines.push(...probes, 'Total: ' + (Date.now() - started) + 'ms')
    if (signal?.aborted) throw abortError()
    return lines.join('\n')
  } catch (error) {
    if (signal?.aborted) throw abortError()
    if (deadline.aborted) return 'GitHub network diagnostics\nTIMEOUT (' + (Date.now() - started) + 'ms)'
    throw error
  } finally {
    clearTimeout(timer)
    control.abort()
  }
}
