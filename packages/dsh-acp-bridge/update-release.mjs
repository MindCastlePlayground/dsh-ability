import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, open, rename, rm, stat } from 'node:fs/promises';
import http from 'node:http';
import https from 'node:https';
import tls from 'node:tls';
import { resolve, join } from 'node:path';
import { createGunzip } from 'node:zlib';
import { pipeline } from 'node:stream/promises';
import { Writable } from 'node:stream';

const REPO = 'MindCastlePlayground/aaa-dsh-releases';
const API = `https://api.github.com/repos/${REPO}/releases/latest`;
const WEB = `https://github.com/${REPO}/releases`;
const MAX_ASSET = 64 * 1024 * 1024;
const MAX_UNPACKED = 256 * 1024 * 1024;
const MAX_METADATA = 1024 * 1024;
const VERSION = /^(?:v)?(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/;

function versionParts(value) {
  const match = typeof value === 'string' && VERSION.exec(value);
  if (!match) throw new Error('版本号无效');
  return match.slice(1).map(Number);
}

function newer(a, b) {
  const x = versionParts(a), y = versionParts(b);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

function validateRelease(release) {
  if (!release || typeof release.version !== 'string' || release.version.startsWith('v')) throw new Error('发布信息无效');
  versionParts(release.version);
  if (release.assetName !== `dsh-acp-bridge-${release.version}.tgz` ||
      !Number.isSafeInteger(release.size) || release.size < 1 || release.size > MAX_ASSET ||
      typeof release.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(release.sha256)) {
    throw new Error('发布包信息无效或缺少 SHA256');
  }
}

function envValue(name) {
  const key = Object.keys(process.env).find(k => k.toUpperCase() === name);
  return key ? process.env[key] : '';
}

function proxyFor(url) {
  const bypass = (envValue('NO_PROXY') || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  const host = url.hostname.toLowerCase();
  if (bypass.some(item => {
    if (item === '*') return true;
    const domain = item.replace(/^\*?\./, '').replace(/:\d+$/, '');
    return host === domain || host.endsWith(`.${domain}`);
  })) return null;
  const raw = envValue('HTTPS_PROXY') || envValue('HTTP_PROXY');
  if (!raw) return null;
  let proxy;
  try { proxy = new URL(raw); } catch { throw new Error('代理地址无效'); }
  if (!['http:', 'https:'].includes(proxy.protocol)) throw new Error('仅支持 HTTP 或 HTTPS 代理');
  return proxy;
}

// CONNECT keeps target TLS verification enabled, including with an HTTPS proxy.
function proxyAgent(proxy, target, signal) {
  const agent = new https.Agent({ keepAlive: false });
  agent.createConnection = (_options, callback) => {
    const authority = `${target.hostname}:${target.port || 443}`;
    const headers = { Host: authority };
    if (proxy.username || proxy.password) {
      const auth = `${decodeURIComponent(proxy.username)}:${decodeURIComponent(proxy.password)}`;
      headers['Proxy-Authorization'] = `Basic ${Buffer.from(auth).toString('base64')}`;
    }
    const transport = proxy.protocol === 'https:' ? https : http;
    const req = transport.request({ hostname: proxy.hostname, port: proxy.port || (proxy.protocol === 'https:' ? 443 : 80),
      method: 'CONNECT', path: authority, headers, agent: false, rejectUnauthorized: true });
    let done = false;
    let secure;
    const onAbort = () => {
      req.destroy();
      secure?.destroy();
      finish(new Error('已取消操作'));
    };
    const finish = (error, socket) => {
      if (done) return;
      done = true;
      signal?.removeEventListener('abort', onAbort);
      callback(error, socket);
    };
    req.once('connect', (res, socket, head) => {
      if (res.statusCode !== 200) {
        socket.destroy();
        finish(new Error('代理连接失败'));
        return;
      }
      if (head.length) socket.unshift(head);
      secure = tls.connect({ socket, servername: target.hostname, rejectUnauthorized: true });
      secure.once('secureConnect', () => finish(null, secure));
      secure.once('error', error => finish(error));
    });
    req.once('error', error => finish(error));
    if (signal?.aborted) { onAbort(); return; }
    signal?.addEventListener('abort', onAbort, { once: true });
    req.end();
  };
  return agent;
}

function allowedRedirect(url) {
  return url.protocol === 'https:' && !url.username && !url.password && !url.port &&
    ['github.com', 'release-assets.githubusercontent.com', 'objects.githubusercontent.com'].includes(url.hostname);
}

async function githubFetch(input, options = {}) {
  let url = new URL(input);
  for (let hop = 0; hop < 6; hop++) {
    const proxy = proxyFor(url);
    const res = await new Promise((resolveResponse, reject) => {
      const req = https.request(url, { method: options.method || 'GET', headers: options.headers, signal: options.signal, rejectUnauthorized: true,
        agent: proxy ? proxyAgent(proxy, url, options.signal) : false }, resolveResponse);
      req.once('error', reject);
      req.end();
    });
    const status = res.statusCode || 0;
    if ([301, 302, 303, 307, 308].includes(status)) {
      if (options.redirect === 'manual') return { status, ok: false, headers: new Headers(res.headers), body: res };
      const location = res.headers.location;
      res.destroy();
      if (options.redirect === 'error') throw new Error('GitHub 重定向无效');
      if (!location) throw new Error('GitHub 重定向无效');
      const next = new URL(location, url);
      if (!allowedRedirect(next)) throw new Error('GitHub 重定向地址不受支持');
      url = next;
      continue;
    }
    return { status, ok: status >= 200 && status < 300, headers: new Headers(res.headers), body: res };
  }
  throw new Error('GitHub 重定向次数过多');
}

async function withDeadline(signal, timeout, operation) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  else signal?.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(abort, timeout);
  try {
    if (controller.signal.aborted) throw new Error('已取消操作');
    const result = await operation(controller.signal);
    if (controller.signal.aborted) throw new Error('操作超时');
    return result;
  } catch (error) {
    if (signal?.aborted) throw new Error('已取消操作');
    if (controller.signal.aborted) throw new Error('连接 GitHub 超时，请检查网络或代理');
    if (error instanceof ReleaseError) throw error;
    throw new Error('操作失败，请检查网络、磁盘或代理设置');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

class ReleaseError extends Error {}
function fail(message) { throw new ReleaseError(message); }

async function* chunks(body) {
  if (!body) fail('GitHub 响应缺少内容');
  for await (const chunk of body) yield Buffer.from(chunk);
}

async function discard(response) {
  if (typeof response.body?.destroy === 'function') response.body.destroy();
  else if (typeof response.body?.cancel === 'function') await response.body.cancel().catch(() => {});
}

async function readMetadata(response) {
  const buffers = [];
  let size = 0;
  for await (const chunk of chunks(response.body)) {
    size += chunk.length;
    if (size > MAX_METADATA) fail('发布信息超过大小限制');
    buffers.push(chunk);
  }
  return Buffer.concat(buffers).toString('utf8');
}

async function checkReleaseWeb(currentVersion, fetchImpl, signal) {
  const headers = { 'User-Agent': 'dsh-acp-bridge' };
  const latest = await fetchImpl(`${WEB}/latest`, { signal, redirect: 'manual', headers });
  const location = latest.headers?.get?.('location');
  await discard(latest);
  if (![301, 302, 303, 307, 308].includes(latest.status) || !location) fail('发布页面跳转无效');
  const target = new URL(location, WEB);
  const tag = target.pathname.slice(`/MindCastlePlayground/aaa-dsh-releases/releases/tag/`.length);
  if (target.origin !== 'https://github.com' || target.username || target.password || target.search || target.hash ||
      target.pathname !== `/MindCastlePlayground/aaa-dsh-releases/releases/tag/${tag}` ||
      !tag.startsWith('v') || !VERSION.test(tag)) fail('发布版本无效或不是稳定版本');
  const version = tag.slice(1);
  const assetName = `dsh-acp-bridge-${version}.tgz`;
  const expanded = await fetchImpl(`${WEB}/expanded_assets/${tag}`, { signal, redirect: 'error', headers });
  if (!expanded.ok) { await discard(expanded); fail('无法读取发布包信息'); }
  const html = await readMetadata(expanded);
  const assetPath = `/MindCastlePlayground/aaa-dsh-releases/releases/download/${tag}/${assetName}`;
  // Match the digest within the same GitHub asset row as the exact download link.
  const rows = html.split(/(?=<li\b)/i).filter(row => row.includes(`href="${assetPath}"`));
  if (rows.length !== 1) fail('发布中缺少唯一匹配的安装包');
  const copies = [...rows[0].matchAll(/<clipboard-copy\b[^>]*>/gi)].map(m => m[0]);
  const matches = copies.filter(s => s.includes(`aria-label="Copy to clipboard digest for ${assetName}"`));
  const digest = matches.length === 1 && /\bvalue="sha256:([a-f0-9]{64})"/i.exec(matches[0]);
  if (!digest) fail('发布包缺少有效的 SHA256');
  const head = await fetchImpl(`https://github.com${assetPath}`, { method: 'HEAD', signal, redirect: 'follow', headers });
  const length = head.headers?.get?.('content-length');
  await discard(head);
  if (!head.ok || !length || !/^\d+$/.test(length)) fail('无法获取安装包的准确大小');
  const release = { version, assetName, size: Number(length), sha256: digest[1].toLowerCase(),
    releaseUrl: `${WEB}/tag/${tag}`, notes: '', publishedAt: null, hasUpdate: newer(version, currentVersion) };
  try { validateRelease(release); } catch { fail('发布包信息无效或超过大小限制'); }
  return release;
}

export async function checkRelease(currentVersion, { signal, fetchImpl = githubFetch } = {}) {
  versionParts(currentVersion);
  return withDeadline(signal, 20000, async requestSignal => {
    const response = await fetchImpl(API, { signal: requestSignal, redirect: 'error',
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'dsh-acp-bridge', 'X-GitHub-Api-Version': '2022-11-28' } });
    if (response.status === 429 || (response.status === 403 && response.headers?.get?.('x-ratelimit-remaining') === '0')) {
      await discard(response);
      try { return await checkReleaseWeb(currentVersion, fetchImpl, requestSignal); }
      catch (error) {
        if (requestSignal.aborted) throw error;
        fail(`GitHub API 请求频率受限，官方网页检查失败。请手动访问 ${WEB}/latest`);
      }
    }
    if (!response.ok) { await discard(response); fail(`检查更新失败（HTTP ${Number(response.status) || 0}）`); }
    let data;
    const metadata = await readMetadata(response);
    try { data = JSON.parse(metadata); } catch { fail('发布信息格式无效'); }
    const tag = data?.tag_name;
    if (data?.draft || data?.prerelease || typeof tag !== 'string' || !tag.startsWith('v') || !VERSION.test(tag)) fail('发布版本无效或不是稳定版本');
    const version = tag.slice(1);
    const assetName = `dsh-acp-bridge-${version}.tgz`;
    const matches = Array.isArray(data.assets) ? data.assets.filter(a => a?.name === assetName) : [];
    if (matches.length !== 1) fail('发布中缺少唯一匹配的安装包');
    const asset = matches[0];
    const digest = typeof asset.digest === 'string' && /^sha256:([a-f0-9]{64})$/i.exec(asset.digest);
    if (!digest) fail('发布包缺少有效的 SHA256');
    const release = { version, assetName, size: asset.size, sha256: digest[1].toLowerCase(),
      releaseUrl: `${WEB}/tag/${tag}`, notes: typeof data.body === 'string' ? data.body : '',
      publishedAt: typeof data.published_at === 'string' ? data.published_at : null,
      hasUpdate: newer(version, currentVersion) };
    try { validateRelease(release); } catch { fail('发布包信息无效或超过大小限制'); }
    return release;
  });
}

export async function verifyReleaseFile(filePath, release) {
  validateRelease(release);
  const info = await stat(filePath);
  if (!info.isFile() || info.size !== release.size) throw new Error('安装包大小不符');
  const hash = createHash('sha256');
  let bytes = 0;
  for await (const chunk of createReadStream(filePath)) {
    bytes += chunk.length;
    if (bytes > release.size) throw new Error('安装包大小不符');
    hash.update(chunk);
  }
  if (bytes !== release.size || hash.digest('hex') !== release.sha256) throw new Error('安装包 SHA256 校验失败');
  let unpacked = 0;
  try {
    await pipeline(createReadStream(filePath), createGunzip(), new Writable({
      write(chunk, _encoding, callback) {
        unpacked += chunk.length;
        callback(unpacked > MAX_UNPACKED ? new Error('超出限制') : null);
      },
    }));
  } catch { throw new Error('安装包 gzip 校验失败或解压大小超限'); }
}

export async function downloadRelease(release, directory, { signal, onProgress, fetchImpl = githubFetch } = {}) {
  validateRelease(release);
  const dir = resolve(directory);
  const finalPath = join(dir, release.assetName);
  const temp = join(dir, `${release.assetName}.${randomUUID()}.part`);
  return withDeadline(signal, 120000, async requestSignal => {
    await mkdir(dir, { recursive: true });
    try {
      await verifyReleaseFile(finalPath, release);
      if (!requestSignal.aborted) return finalPath;
      fail('已取消操作');
    } catch { if (requestSignal.aborted) fail('已取消操作'); }
    try {
      const url = `${WEB}/download/v${release.version}/${release.assetName}`;
      const response = await fetchImpl(url, { signal: requestSignal, redirect: 'follow', headers: { 'User-Agent': 'dsh-acp-bridge' } });
      if (!response.ok) fail(`下载更新失败（HTTP ${Number(response.status) || 0}）`);
      const length = response.headers?.get?.('content-length');
      if (length != null && Number(length) !== release.size) fail('下载大小与发布信息不符');
      const file = await open(temp, 'wx');
      let received = 0;
      try {
        for await (const chunk of chunks(response.body)) {
          if (requestSignal.aborted) fail('已取消操作');
          received += chunk.length;
          if (received > release.size) fail('下载大小超过发布信息');
          await file.writeFile(chunk);
          if (typeof onProgress === 'function') onProgress(received, release.size);
        }
      } finally { await file.close(); }
      if (received !== release.size) fail('下载大小与发布信息不符');
      try { await verifyReleaseFile(temp, release); } catch (error) { fail(error.message === '安装包 SHA256 校验失败' ? error.message : '安装包校验失败'); }
      if (requestSignal.aborted) fail('已取消操作');
      await rename(temp, finalPath);
      return finalPath;
    } finally { await rm(temp, { force: true }); }
  });
}
