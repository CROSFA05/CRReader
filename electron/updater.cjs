const { app, ipcMain, net } = require('electron');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { Readable, Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');

const GITHUB_REPO = 'CROSFA05/CRReader';
const LATEST_RELEASE_URL = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;
const RELEASES_URL = `https://github.com/${GITHUB_REPO}/releases`;
const REQUEST_TIMEOUT_MS = 20000;

let installInFlight = false;

function normalizeVersion(raw) {
  const cleaned = String(raw || '').trim().replace(/^v/i, '');
  const match = cleaned.match(/^\d+(?:\.\d+){0,3}/);
  return match ? match[0] : cleaned;
}

function getCurrentVersion() {
  if (app.isPackaged) return app.getVersion();
  try {
    const packagePath = path.join(__dirname, '..', 'package.json');
    const parsed = JSON.parse(fs.readFileSync(packagePath, 'utf8'));
    if (parsed && typeof parsed.version === 'string' && parsed.version) {
      return parsed.version;
    }
  } catch {}
  return app.getVersion();
}

function parseSha256Digest(digest) {
  if (typeof digest !== 'string') return '';
  const value = digest.trim();
  if (!/^sha256:/i.test(value)) return '';
  const hash = value.slice(value.indexOf(':') + 1).trim().toLowerCase();
  return /^[a-f0-9]{64}$/.test(hash) ? hash : '';
}

function sha256File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

function compareVersions(a, b) {
  const left = String(a || '')
    .split('.')
    .map((part) => {
      const match = String(part).match(/^\d+/);
      return match ? Number(match[0]) : 0;
    });
  const right = String(b || '')
    .split('.')
    .map((part) => {
      const match = String(part).match(/^\d+/);
      return match ? Number(match[0]) : 0;
    });
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i += 1) {
    const x = left[i] || 0;
    const y = right[i] || 0;
    if (x !== y) return x > y ? 1 : -1;
  }
  return 0;
}

function selectDesktopAsset(release) {
  const assets = Array.isArray(release && release.assets) ? release.assets : [];
  if (process.platform === 'win32') {
    return (
      assets.find((asset) => /-setup\.exe$/i.test(asset?.name || '')) ||
      assets.find((asset) => /\.exe$/i.test(asset?.name || '')) ||
      null
    );
  }
  return null;
}

async function fetchLatestRelease() {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    let response;
    try {
      response = await net.fetch(LATEST_RELEASE_URL, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'CRReader',
          'X-GitHub-Api-Version': '2022-11-28',
        },
        signal: controller.signal,
      });
    } catch (error) {
      if (error && error.name === 'AbortError') {
        throw new Error('La comprobación de actualizaciones tardó demasiado. Revisa tu conexión.');
      }
      throw new Error('No se pudo conectar a GitHub. Revisa tu conexión a Internet.');
    }
    if (response.status === 404) {
      throw new Error('No se encontró una versión publicada en GitHub.');
    }
    if (response.status === 403 || response.status === 429) {
      throw new Error('GitHub limitó temporalmente las comprobaciones. Inténtalo de nuevo más tarde.');
    }
    if (!response.ok) {
      throw new Error(`GitHub respondió con error ${response.status}.`);
    }
    try {
      return await response.json();
    } catch (error) {
      if (error && error.name === 'AbortError') {
        throw new Error('La comprobación de actualizaciones tardó demasiado. Revisa tu conexión.');
      }
      throw new Error('GitHub devolvió una respuesta no válida. Inténtalo de nuevo.');
    }
  } finally {
    clearTimeout(timeout);
  }
}

function toCheckResult(release) {
  const currentVersion = getCurrentVersion();
  const latestVersion = normalizeVersion(release.tag_name || release.name);
  if (!/^\d/.test(latestVersion)) {
    throw new Error('La última versión no tiene un número de versión válido.');
  }
  const asset = selectDesktopAsset(release);
  const assetUrl = typeof asset?.browser_download_url === 'string' ? asset.browser_download_url : '';
  return {
    currentVersion,
    latestVersion,
    hasUpdate: compareVersions(latestVersion, currentVersion) > 0,
    releaseName:
      typeof release.name === 'string' && release.name ? release.name : `CRReader ${latestVersion}`,
    releaseUrl:
      typeof release.html_url === 'string' && release.html_url ? release.html_url : RELEASES_URL,
    publishedAt: typeof release.published_at === 'string' ? release.published_at : '',
    notes: typeof release.body === 'string' ? release.body.slice(0, 1200) : '',
    assetName: asset && typeof asset.name === 'string' ? asset.name : '',
    assetUrl,
    assetSize: asset && Number.isFinite(Number(asset.size)) ? Number(asset.size) : 0,
    canAutoUpdate: Boolean(assetUrl),
    platform: 'desktop',
  };
}

async function downloadUpdateFile(url, destination, expectedSize, digest, onProgress) {
  let response;
  try {
    response = await net.fetch(url, {
      headers: {
        Accept: 'application/octet-stream',
        'User-Agent': 'CRReader',
      },
    });
  } catch {
    throw new Error(
      'No se pudo conectar a GitHub para descargar la actualización. Revisa tu conexión a Internet.'
    );
  }
  if (!response.ok || !response.body) {
    throw new Error(`No se pudo descargar la actualización (HTTP ${response.status}).`);
  }
  const total = Number(response.headers.get('content-length')) || expectedSize || 0;
  const expectedHash = parseSha256Digest(digest);
  const hash = expectedHash ? crypto.createHash('sha256') : null;
  let downloaded = 0;
  let lastPercent = -1;
  let lastSentAt = 0;
  const counter = new Transform({
    transform(chunk, _encoding, callback) {
      downloaded += chunk.length;
      if (hash) hash.update(chunk);
      const percent = total > 0 ? Math.min(100, Math.floor((downloaded / total) * 100)) : -1;
      const now = Date.now();
      if (percent !== lastPercent && (now - lastSentAt >= 120 || percent === 100 || percent < 0)) {
        lastPercent = percent;
        lastSentAt = now;
        onProgress({ percent, downloadedBytes: downloaded, totalBytes: total });
      }
      callback(null, chunk);
    },
  });
  try {
    await pipeline(Readable.fromWeb(response.body), counter, fs.createWriteStream(destination));
  } catch {
    try {
      fs.rmSync(destination, { force: true });
    } catch {}
    throw new Error('La descarga de la actualización se interrumpió. Inténtalo de nuevo.');
  }
  if (expectedSize > 0) {
    const actualSize = fs.statSync(destination).size;
    if (actualSize !== expectedSize) {
      fs.rmSync(destination, { force: true });
      throw new Error('La descarga de la actualización está incompleta. Inténtalo de nuevo.');
    }
  }
  if (hash) {
    const actualHash = hash.digest('hex');
    if (actualHash !== expectedHash) {
      fs.rmSync(destination, { force: true });
      throw new Error('El archivo de actualización no superó la verificación de integridad.');
    }
  }
}

async function installUpdate(event) {
  if (installInFlight) {
    throw new Error('Ya hay una actualización en curso.');
  }
  installInFlight = true;
  const sendProgress = (progress) => {
    if (event.sender && !event.sender.isDestroyed()) {
      event.sender.send('crreader:update:progress', progress);
    }
  };
  try {
    const currentVersion = getCurrentVersion();
    const release = await fetchLatestRelease();
    const latestVersion = normalizeVersion(release.tag_name || release.name);
    if (!/^\d/.test(latestVersion)) {
      throw new Error('La última versión no tiene un número de versión válido.');
    }
    if (compareVersions(latestVersion, currentVersion) <= 0) {
      return { status: 'up-to-date', currentVersion, version: latestVersion };
    }
    const asset = selectDesktopAsset(release);
    if (!asset || typeof asset.browser_download_url !== 'string') {
      throw new Error(`La versión ${latestVersion} no incluye un instalador para Windows.`);
    }
    const updatesDir = path.join(app.getPath('temp'), 'CRReader-updates');
    fs.mkdirSync(updatesDir, { recursive: true });
    const fileName = path.basename(asset.name || `CRReader-${latestVersion}-setup.exe`);
    const destination = path.join(updatesDir, fileName);
    const partial = `${destination}.part`;
    for (const entry of fs.readdirSync(updatesDir)) {
      if (entry === fileName || entry === `${fileName}.part`) continue;
      try {
        fs.rmSync(path.join(updatesDir, entry), { recursive: true, force: true });
      } catch {}
    }
    const expectedSize = Number.isFinite(Number(asset.size)) ? Number(asset.size) : 0;
    const expectedDigest = parseSha256Digest(asset.digest);
    let reuse = false;
    if (fs.existsSync(destination)) {
      try {
        const stat = fs.statSync(destination);
        reuse = stat.isFile() && stat.size > 0 && (expectedSize <= 0 || stat.size === expectedSize);
        if (reuse && expectedDigest) {
          reuse = (await sha256File(destination)) === expectedDigest;
        }
      } catch {
        reuse = false;
      }
    }
    if (!reuse) {
      try {
        fs.rmSync(partial, { force: true });
      } catch {}
      sendProgress({ percent: 0, downloadedBytes: 0, totalBytes: expectedSize });
      await downloadUpdateFile(
        asset.browser_download_url,
        partial,
        expectedSize,
        asset.digest,
        sendProgress
      );
      try {
        fs.rmSync(destination, { force: true });
      } catch {}
      fs.renameSync(partial, destination);
    }
    const finalSize = fs.statSync(destination).size;
    sendProgress({ percent: 100, downloadedBytes: finalSize, totalBytes: finalSize });
    const child = spawn(destination, ['/S', '--updated', '--force-run'], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    await new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error('El instalador tardó demasiado en iniciarse.')),
        15000
      );
      child.once('error', (error) => {
        clearTimeout(timer);
        reject(error);
      });
      child.once('spawn', () => {
        clearTimeout(timer);
        resolve();
      });
    });
    child.unref();
    setTimeout(() => app.quit(), 500);
    return { status: 'installing', currentVersion, version: latestVersion };
  } finally {
    installInFlight = false;
  }
}

function registerUpdateIpc() {
  ipcMain.handle('crreader:update:check', async () => toCheckResult(await fetchLatestRelease()));
  ipcMain.handle('crreader:update:install', async (event) => installUpdate(event));
}

module.exports = { registerUpdateIpc };
