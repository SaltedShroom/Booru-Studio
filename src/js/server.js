const http = require('http');
const https = require('https');
const net = require('net');
const fs = require('fs');
const fsPromises = require('fs').promises;
const path = require('path');
const url = require('url');
const puppeteer = require('puppeteer');
const cheerio = require('cheerio');
const { SocksProxyAgent } = require('socks-proxy-agent');
const HttpProxyAgent = require('http-proxy-agent');
const HttpsProxyAgent = require('https-proxy-agent');
const database = require('./database');
const { Worker } = require('worker_threads');

// Increase thread pool size for faster file I/O and image processing
// Default is 4, increase to 18 for faster mosaic generation
if (!process.env.UV_THREADPOOL_SIZE) {
  process.env.UV_THREADPOOL_SIZE = 18;
}

const { app: electronApp } = (() => {
  try {
    return require('electron');
  } catch (err) {
    return {};
  }
})();

const DOCUMENTS_PATH = electronApp && typeof electronApp.getPath === 'function'
  ? electronApp.getPath('documents')
  : process.env.USERPROFILE
    ? path.join(process.env.USERPROFILE, 'Documents')
    : process.env.HOME
      ? path.join(process.env.HOME, 'Documents')
      : path.join(__dirname, '..', 'Documents');

// Helper function to find and read TOR control auth cookie
function getTorControlAuthCookie() {
  // This function is no longer used - cookie authentication has been removed
  // Kept for backwards compatibility only
  return null;
}

// Helper function to get authentication command for TOR control port
function getTorAuthCommand() {
  // Check if user provided a hashed password (priority)
  if (proxySettings.torHashedPassword && proxySettings.torHashedPassword.trim()) {
    const hashedPwd = proxySettings.torHashedPassword.trim();
    // Hashed passwords must be wrapped in quotes per TOR control protocol
    return `AUTHENTICATE "${hashedPwd}"\r\n`;
  }
  
  // Final fallback to empty authentication
  return 'AUTHENTICATE ""\r\n';
}

const USER_DATA_BASE = path.join(DOCUMENTS_PATH, 'My Games', 'BS');

function ensureDirectoryExists(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

ensureDirectoryExists(USER_DATA_BASE);

const PORT = 3001;
const DEFAULT_DOWNLOAD_FOLDER = path.join(USER_DATA_BASE, 'downloads');
let browser = null;
const FALLBACK_THUMBNAIL_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVQYV2NgYAAAAAMAAWgmWQ0AAAAASUVORK5CYII=', 'base64');

// Mosaic progress tracking
const mosaicProgressMap = new Map();

// Proxy configuration
let proxySettings = {
  active: false,
  type: 'HTTP',
  host: '',
  port: '',
  user: '',
  password: '',
  // Anonymity options (all on by default)
  uaRotation: true,
  jitterMin: 20,
  jitterMax: 250,
  torRotateCount: 100,
  torRotateMins: 300,
  torControlPort: 9051,
  torHashedPassword: ''
};

let blacklistTags = [];
// blacklistingString will be computed on demand when needed

// ----- server-side logging helpers & SSE broadcast -----
// keep a small buffer of recent log lines so new clients can catch up
const logBuffer = [];
const sseClients = new Set();

function broadcastLog(message) {
  // normalize newline
  const lines = message.toString().split("\n");
  lines.forEach(line => {
    logBuffer.push(line);
    if (logBuffer.length > 500) logBuffer.shift();
    sseClients.forEach(res => {
      res.write(`data: ${line.replace(/\n/g, '\\ndata: ')}\n\n`);
    });
  });
}

function broadcastCircuitRotated() {
  sseClients.forEach(res => {
    res.write('event: circuit-rotated\ndata: {}\n\n');
  });
}

// wrap console methods to mirror output to SSE buffer
const origConsoleLog = console.log.bind(console);
const origConsoleWarn = console.warn.bind(console);
const origConsoleError = console.error.bind(console);

function serializeArg(arg) {
  if (arg instanceof Error) {
    return arg.stack || arg.message;
  }
  if (typeof arg === 'object') {
    try { return JSON.stringify(arg); } catch (e) { return String(arg); }
  }
  return String(arg);
}

function formatArgs(args) {
  return args.map(serializeArg).join(' ');
}

console.log = (...args) => {
  origConsoleLog(...args);
  try { broadcastLog(formatArgs(args)); } catch(e){}
};
console.warn = (...args) => {
  origConsoleWarn(...args);
  try { broadcastLog('[WARN] ' + formatArgs(args)); } catch(e){}
};
console.error = (...args) => {
  origConsoleError(...args);
  try { broadcastLog('[ERROR] ' + formatArgs(args)); } catch(e){}
};


// Track what proxy settings the browser was launched with
let browserProxyConfig = null;

// Initialize Puppeteer browser (with proxy support)
async function getBrowser() {
  // Check if we need to restart browser due to proxy settings change
  const currentProxyKey = proxySettings.active 
    ? `${proxySettings.type}:${proxySettings.host}:${proxySettings.port}`
    : 'none';
  
  if (browser && browserProxyConfig !== currentProxyKey) {
    console.log('🌐 Proxy settings changed, restarting browser...');
    await browser.close();
    browser = null;
  }
  
  if (!browser) {
    const launchArgs = ['--no-sandbox', '--disable-setuid-sandbox'];
    
    // Add proxy server if configured
    if (proxySettings.active && proxySettings.host && proxySettings.port) {
      if (proxySettings.type === 'SOCKS5') {
        launchArgs.push(`--proxy-server=socks5://${proxySettings.host}:${proxySettings.port}`);
        // Force remote DNS resolution through proxy
        launchArgs.push('--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost');
      } else {
        launchArgs.push(`--proxy-server=http://${proxySettings.host}:${proxySettings.port}`);
      }
      console.log('🌐 Launching Puppeteer with proxy:', proxySettings.type, proxySettings.host + ':' + proxySettings.port);
    } else {
      console.log('🌐 Launching Puppeteer without proxy');
    }
    
    browser = await puppeteer.launch({
      headless: true,
      args: launchArgs
    });
    browserProxyConfig = currentProxyKey;
  }
  return browser;
}

async function restartBrowser() {
  if (browser) {
    try {
      await browser.close();
    } catch (err) {
      console.warn('Failed to close existing Puppeteer browser during proxy restart:', err.message);
    }
    browser = null;
    browserProxyConfig = null;
  }
}

// Fetch a binary image through a real Puppeteer browser page — used as fallback when
// Cloudflare TLS-fingerprint-blocks the plain https.request path.
async function fetchImageViaPuppeteer(imageUrl, matchingSource) {
  const browser = await getBrowser();
  const page = await browser.newPage();
  try {
    const parsedHost = new URL(imageUrl).hostname;

    // Apply source cookies if available (same pattern as HTML page fetching)
    if (matchingSource?.cookies) {
      const pairs = matchingSource.cookies.split(';').map(c => c.trim()).filter(Boolean);
      for (const pair of pairs) {
        const [name, ...rest] = pair.split('=');
        if (!name) continue;
        await page.setCookie({ name: name.trim(), value: rest.join('=').trim(), domain: parsedHost });
      }
    }

    if (matchingSource?.userAgent) {
      await page.setUserAgent(matchingSource.userAgent);
    }

    // Navigate to a blank page first to establish the browser context
    await page.goto('about:blank');

    // Use page.evaluate to fetch the image via fetch() API (works through Cloudflare TLS fingerprint check)
    const result = await page.evaluate(async (imageUrl) => {
      try {
        const response = await fetch(imageUrl);
        if (!response.ok) {
          throw new Error(`HTTP ${response.status} from ${imageUrl}`);
        }

        const contentType = response.headers.get('content-type') || 'image/jpeg';
        if (contentType.includes('text/html')) {
          throw new Error('Received HTML instead of image (likely Cloudflare challenge page)');
        }

        const arrayBuffer = await response.arrayBuffer();
        return {
          buffer: Array.from(new Uint8Array(arrayBuffer)),
          contentType: contentType,
          status: response.status
        };
      } catch (err) {
        throw new Error(`Fetch failed in browser context: ${err.message}`);
      }
    }, imageUrl);

    if (!result || !result.buffer) {
      throw new Error('Failed to fetch image data via Puppeteer');
    }

    const buffer = Buffer.from(result.buffer);
    await page.close();
    return { buffer, contentType: result.contentType };
  } catch (err) {
    await page.close();
    throw err;
  }
}

// Create proxy agent based on settings
function getProxyAgent(protocol = 'http') {
  if (!proxySettings.active || !proxySettings.host || !proxySettings.port) {
    return null;
  }

  const auth = proxySettings.user && proxySettings.password 
    ? `${proxySettings.user}:${proxySettings.password}@` 
    : '';
  
  if (proxySettings.type === 'SOCKS5') {
    // CRITICAL: Use 'socks5h://' (with 'h') to force REMOTE DNS resolution
    // This prevents DNS leaks - hostname resolution happens through SOCKS proxy
    const proxyUrl = `socks5h://${auth}${proxySettings.host}:${proxySettings.port}`;
    return new SocksProxyAgent(proxyUrl);
  } else {
    // HTTP proxy
    const proxyUrl = `${proxySettings.type.toLowerCase()}://${auth}${proxySettings.host}:${proxySettings.port}`;
    if (protocol === 'https') {
      return new HttpsProxyAgent(proxyUrl);
    } else {
      return new HttpProxyAgent(proxyUrl);
    }
  }
}

function requireProxyAgent(protocol = 'http') {
  const agent = getProxyAgent(protocol);
  if (proxySettings.active && !agent) {
    throw new Error('Proxy is enabled but no proxy agent could be constructed');
  }
  return agent;
}

// Create proxy agent from provided settings (for testing)
function getProxyAgentFromSettings(settings, protocol = 'http') {
  if (!settings || !settings.host || !settings.port) {
    return null;
  }

  const auth = settings.user && settings.password 
    ? `${settings.user}:${settings.password}@` 
    : '';

  if (settings.type === 'SOCKS5') {
    // Use 'socks5h://' for remote DNS resolution
    const proxyUrl = `socks5h://${auth}${settings.host}:${settings.port}`;
    return new SocksProxyAgent(proxyUrl);
  } else {
    // HTTP proxy
    const proxyUrl = `${settings.type.toLowerCase()}://${auth}${settings.host}:${settings.port}`;
    if (protocol === 'https') {
      return new HttpsProxyAgent(proxyUrl);
    } else {
      return new HttpProxyAgent(proxyUrl);
    }
  }
}

// ─── Anonymity Helpers ─────────────────────────────────────────────────────

// Pool of realistic, current browser User-Agent strings
const UA_POOL = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:136.0) Gecko/20100101 Firefox/136.0',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:134.0) Gecko/20100101 Firefox/134.0',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_6; rv:136.0) Gecko/20100101 Firefox/136.0',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
  'Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:136.0) Gecko/20100101 Firefox/136.0',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36 Edg/134.0.0.0',
];

function getRandomUA() {
  return UA_POOL[Math.floor(Math.random() * UA_POOL.length)];
}

// Random jitter delay (20–250 ms) before outgoing requests to impede timing correlation
function requestJitter() {
  return new Promise(resolve => setTimeout(resolve, 20 + Math.floor(Math.random() * 250)));
}

// Returns true when the active proxy looks like a local Tor SOCKS5 instance
function isTorProxy() {
  return proxySettings.active &&
    proxySettings.type === 'SOCKS5' &&
    (proxySettings.host === '127.0.0.1' || proxySettings.host === 'localhost') &&
    (String(proxySettings.port) === '9050' || String(proxySettings.port) === '9150');
}

// Send SIGNAL NEWNYM to the Tor control port to rotate the exit circuit.
// Returns true only when the control endpoint exists and accepts the command.
function rotateTorCircuit() {
  if (!isTorProxy()) return Promise.resolve(false);
  return new Promise((resolve) => {
    const socket = new net.Socket();
    socket.setTimeout(2000);
    const controlPort = parseInt(proxySettings.torControlPort) || 9051;
    let response = '';
    socket.connect(controlPort, '127.0.0.1', () => {
      socket.write(getTorAuthCommand() + 'SIGNAL NEWNYM\r\nQUIT\r\n');
    });
    socket.on('data', (data) => {
      response += data.toString();
    });
    socket.on('close', () => {
      const hasSuccessCode = /(^|\r?\n)250\b/.test(response);
      const hasFailureCode = /(^|\r?\n)5\d\d\b/.test(response);
      resolve(hasSuccessCode && !hasFailureCode);
    });
    socket.on('error', () => resolve(false));
    socket.on('timeout', () => { socket.destroy(); resolve(false); });
  });
}

let downloadCount = 0;

// Download progress tracking
const downloadProgress = new Map();

function setDownloadProgress(taskId, bytesReceived, totalBytes, status) {
  const percentage = totalBytes > 0 ? Math.round((bytesReceived / totalBytes) * 100) : 0;
  downloadProgress.set(taskId, {
    bytesReceived,
    totalBytes,
    percentage: isNaN(percentage) ? 0 : Math.max(0, Math.min(100, percentage)),
    status,
    timestamp: Date.now()
  });
}

function getDownloadProgress(taskId) {
  const progress = downloadProgress.get(taskId);
  if (!progress) return null;
  // Clean up old entries (older than 5 minutes)
  if (Date.now() - progress.timestamp > 300000) {
    downloadProgress.delete(taskId);
    return null;
  }
  return progress;
}

function clearDownloadProgress(taskId) {
  downloadProgress.delete(taskId);
}

// Periodic Tor circuit rotation (interval driven by torRotateMins setting)
let torRotateTimer = null;

function resetTorRotateTimer() {
  if (torRotateTimer) clearTimeout(torRotateTimer);
  torRotateTimer = null;
  if (!isTorProxy()) return;
  const ms = (parseInt(proxySettings.torRotateMins) || 0) * 1000;
  if (ms <= 0) return;
  torRotateTimer = setTimeout(() => {
    rotateTorCircuit().then((rotated) => {
      if (rotated) {
        console.log(`\uD83D\uDD04 Tor circuit rotated (${ms / 1000}s timer)`);
        broadcastCircuitRotated();
      }
      resetTorRotateTimer();
    });
  }, ms);
}

// Call after each successful download. Rotates the Tor circuit every N downloads.
function trackDownload() {
  downloadCount++;
  const every = parseInt(proxySettings.torRotateCount) || 0;
  if (every > 0 && downloadCount % every === 0) {
    rotateTorCircuit().then((rotated) => {
      if (rotated) {
        console.log(`\uD83D\uDD04 Tor circuit rotated after ${downloadCount} downloads`);
        broadcastCircuitRotated();
      }
      resetTorRotateTimer();
    });
  }
}

// Returns a User-Agent: random when UA rotation is on, fixed fallback otherwise
function getActiveUA() {
  return proxySettings.uaRotation !== false ? getRandomUA()
    : 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36';
}

// Returns browser-like headers for image requests to bypass basic bot detection (e.g. Cloudflare)
function buildImageHeaders(hostname) {
  return {
    'User-Agent': getActiveUA(),
    'Accept': 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9',
    'Referer': `https://${hostname}/`,
    'sec-fetch-dest': 'image',
    'sec-fetch-mode': 'no-cors',
    'sec-fetch-site': 'same-origin',
    'Connection': 'keep-alive'
  };
}

// Jitter respects the user-configured min/max (both 0 = disabled)
function activeRequestJitter() {
  const min = Math.max(0, parseInt(proxySettings.jitterMin) || 0);
  const max = Math.max(0, parseInt(proxySettings.jitterMax) || 0);
  if (min === 0 && max === 0) return Promise.resolve();
  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  const delay = hi === lo ? lo : lo + Math.floor(Math.random() * (hi - lo));
  return new Promise(resolve => setTimeout(resolve, delay));
}

// ─────────────────────────────────────────────────────────────────────────────

const OUTPUT_DIR = path.join(USER_DATA_BASE, 'output');
const CONFIGS_DIR = path.join(USER_DATA_BASE, 'customConfigs');
const MOSAIC_FOLDER = path.join(USER_DATA_BASE, 'mosaic');

// Ensure directories exist
ensureDirectoryExists(OUTPUT_DIR);
ensureDirectoryExists(CONFIGS_DIR);
ensureDirectoryExists(DEFAULT_DOWNLOAD_FOLDER);
ensureDirectoryExists(MOSAIC_FOLDER);

// Download folder will be loaded after database init
let downloadFolder = null;

// Check if we're in worker mode
const { isMainThread, parentPort, workerData } = require('worker_threads');
const isWorkerMode = !isMainThread && workerData && workerData.isWorker;

// Only create HTTP server if we're in the main thread
const server = isWorkerMode ? null : http.createServer((req, res) => {
  // Enable CORS
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Filename, X-TaskId');

  // Prevent browser caching for all responses
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');

  if (req.method === 'OPTIONS') {
    res.writeHead(200);
    res.end();

    return;
  }

  // Server-Sent Events for live log streaming
  if (req.method === 'GET' && req.url === '/api/server-logs') {
    // set headers for SSE
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'Access-Control-Allow-Origin': '*'
    });
    // send existing buffer
    logBuffer.forEach(line => {
      res.write(`data: ${line.replace(/\n/g, '\\ndata: ')}\n\n`);
    });
    // keep the connection open
    sseClients.add(res);
    req.on('close', () => {
      sseClients.delete(res);
    });
    return;
  }

  // Handle proxy settings endpoint
  if (req.method === 'POST' && req.url === '/api/set-proxy') {
    let body = '';
    req.on('data', chunk => {
      body += chunk.toString();
    });

    req.on('end', async () => {
      try {
        const newSettings = JSON.parse(body);
        const forceRestart = newSettings.forceRestart === true;
        const previousProxyKey = proxySettings.active ? `${proxySettings.type}:${proxySettings.host}:${proxySettings.port}` : 'none';
        const nextProxyKey = newSettings.active ? `${newSettings.type}:${newSettings.host}:${newSettings.port}` : 'none';

        proxySettings = newSettings;
        // Persist proxy settings to database
        database.saveSetting('proxySettings', proxySettings);

        if (forceRestart || (browser && browserProxyConfig !== nextProxyKey)) {
          await restartBrowser();
        }

        // Restart the 5-minute rotation timer to reflect new proxy state
        resetTorRotateTimer();
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true }));
      } catch (error) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: error.message }));
      }
    });
    return;
  }

  // Manual Tor circuit rotation endpoint (triggered from Settings UI)
  if (req.method === 'POST' && req.url === '/api/rotate-circuit') {
    rotateTorCircuit().then((rotated) => {
      if (rotated) {
        broadcastCircuitRotated();
      }
      resetTorRotateTimer();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        ok: rotated,
        message: rotated ? undefined : 'Tor control endpoint unavailable or command rejected'
      }));
    }).catch(err => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, message: err.message }));
    });
    return;
  }

  // Test proxy connectivity endpoint
  if (req.method === 'POST' && req.url === '/api/test-proxy') {
    let body = '';
    req.on('data', chunk => {
      body += chunk.toString();
    });

    req.on('end', () => {
      try {
        const settings = JSON.parse(body);
        
        // If host and port are not provided, consider it unavailable
        if (!settings.host || !settings.port) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ available: false }));
          return;
        }

        // Try to connect to proxy by making a simple request through it
        // Uses example.com (IANA reference domain) — no tracking, no commercial logging
        const testUrl = 'https://example.com';
        const agent = getProxyAgentFromSettings(settings, 'https');
        
        let responseSent = false;
        
        const testReq = https.get(testUrl, { agent, timeout: 5000 }, (testRes) => {
          if (responseSent) return;
          responseSent = true;
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ available: true }));
          testRes.on('data', () => {}); // Drain response
          testRes.on('end', () => {});
        });

        testReq.on('error', (error) => {
          if (responseSent) return;
          responseSent = true;
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ available: false }));
        });

        testReq.on('timeout', () => {
          testReq.destroy();
          if (responseSent) return;
          responseSent = true;
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ available: false }));
        });
      } catch (error) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ available: false, error: error.message }));
      }
    });
    return;
  }

  // ============== TOR CONTROL PORT TEST ENDPOINTS ==============

  // Get current TOR configuration
  if (req.method === 'GET' && req.url === '/api/tor-test/config') {
    try {
      const hasHashedPassword = proxySettings.torHashedPassword && proxySettings.torHashedPassword.trim().length > 0;
      let authInfo = 'None';
      let authMethod = 'None (authentication disabled)';
      
      if (hasHashedPassword) {
        const hashedPwd = proxySettings.torHashedPassword.trim();
        authInfo = `Hashed Password (${hashedPwd.substring(0, 20)}...)`;
        authMethod = 'HashedControlPassword';
      } else {
        authMethod = 'Empty authentication';
        authInfo = 'No credentials';
      }
      
      const config = {
        ok: true,
        config: {
          type: proxySettings.type,
          host: proxySettings.host,
          port: proxySettings.port,
          controlPort: proxySettings.torControlPort,
          isTor: isTorProxy(),
          active: proxySettings.active,
          authMethod: authMethod,
          userCookie: authInfo
        }
      };
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(config));
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, message: error.message }));
    }
    return;
  }

  // Test connection to TOR control port
  if (req.method === 'POST' && req.url === '/api/tor-test/connect') {
    let body = '';
    req.on('data', chunk => {
      body += chunk.toString();
    });

    req.on('end', () => {
      try {
        const { port = 9051, host = '127.0.0.1' } = JSON.parse(body);
        const socket = new net.Socket();
        socket.setTimeout(3000);
        let connected = false;
        let version = null;
        let protocol = null;

        socket.on('connect', () => {
          connected = true;
          socket.write('AUTHENTICATE ""\r\n');
        });

        socket.on('data', (data) => {
          const response = data.toString();
          if (!version && response.includes('Tor is running on')) {
            const match = response.match(/version (\d+\.\d+\.\d+\.\d+)/i);
            version = match ? match[1] : 'unknown';
            protocol = response.includes('250') ? 'v3' : 'v2';
          }
          socket.destroy();
        });

        socket.on('error', () => {
          if (!connected) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: false, message: 'Connection refused' }));
          }
        });

        socket.on('timeout', () => {
          socket.destroy();
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, message: 'Connection timeout' }));
        });

        socket.on('close', () => {
          if (connected) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: true, version, protocol }));
          }
        });

        socket.connect(port, host);
      } catch (error) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, message: error.message }));
      }
    });
    return;
  }

  // Send SIGNAL command to TOR control port
  if (req.method === 'POST' && req.url === '/api/tor-test/signal') {
    let body = '';
    req.on('data', chunk => {
      body += chunk.toString();
    });

    req.on('end', () => {
      try {
        const { signal = 'NEWNYM' } = JSON.parse(body);
        const port = parseInt(proxySettings.torControlPort) || 9051;
        const socket = new net.Socket();
        socket.setTimeout(3000);
        let response = '';
        let responseSent = false;

        socket.on('connect', () => {
          socket.write(getTorAuthCommand() + `SIGNAL ${signal}\r\nQUIT\r\n`);
        });

        socket.on('data', (data) => {
          response += data.toString();
        });

        socket.on('error', () => {
          if (responseSent) return;
          responseSent = true;
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, message: 'Connection error' }));
        });

        socket.on('timeout', () => {
          socket.destroy();
          if (responseSent) return;
          responseSent = true;
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, message: 'Timeout' }));
        });

        socket.on('close', () => {
          if (responseSent) return;
          responseSent = true;
          const success = response.includes('250');
          let warning = '';
          let errorMsg = '';
          
          // Check for specific error codes
          if (response.includes('552')) {
            errorMsg = 'Unrecognized signal';
          } else if (response.includes('553')) {
            errorMsg = 'Failed to send signal (rate limited or other issue)';
            warning = 'TOR rate limit: Wait 10+ seconds between NEWNYM signals';
          } else if (response.includes('515')) {
            errorMsg = 'Authentication failed - check hashed password';
          }
          
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ 
            ok: success, 
            response: response.trim(),
            error: errorMsg,
            warning: warning
          }));
        });

        socket.connect(port, '127.0.0.1');
      } catch (error) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, message: error.message }));
      }
    });
    return;
  }

  // Send GETINFO command to TOR control port
  if (req.method === 'POST' && req.url === '/api/tor-test/getinfo') {
    let body = '';
    req.on('data', chunk => {
      body += chunk.toString();
    });

    req.on('end', () => {
      try {
        const { key = 'version' } = JSON.parse(body);
        const port = parseInt(proxySettings.torControlPort) || 9051;
        const socket = new net.Socket();
        socket.setTimeout(3000);
        let response = '';
        let responseSent = false;

        socket.on('connect', () => {
          socket.write(getTorAuthCommand() + `GETINFO ${key}\r\nQUIT\r\n`);
        });

        socket.on('data', (data) => {
          response += data.toString();
        });

        socket.on('error', () => {
          if (responseSent) return;
          responseSent = true;
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, message: 'Connection error' }));
        });

        socket.on('timeout', () => {
          socket.destroy();
          if (responseSent) return;
          responseSent = true;
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, message: 'Timeout' }));
        });

        socket.on('close', () => {
          if (responseSent) return;
          responseSent = true;
          const success = response.includes('250');
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: success, value: response.trim() }));
        });

        socket.connect(port, '127.0.0.1');
      } catch (error) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, message: error.message }));
      }
    });
    return;
  }

  // Send raw command to TOR control port
  if (req.method === 'POST' && req.url === '/api/tor-test/command') {
    let body = '';
    req.on('data', chunk => {
      body += chunk.toString();
    });

    req.on('end', () => {
      try {
        const { command = '' } = JSON.parse(body);
        if (!command) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, message: 'No command provided' }));
          return;
        }

        const port = parseInt(proxySettings.torControlPort) || 9051;
        const socket = new net.Socket();
        socket.setTimeout(3000);
        let response = '';
        let responseSent = false;

        socket.on('connect', () => {
          socket.write(getTorAuthCommand() + `${command}\r\nQUIT\r\n`);
        });

        socket.on('data', (data) => {
          response += data.toString();
        });

        socket.on('error', () => {
          if (responseSent) return;
          responseSent = true;
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, message: 'Connection error' }));
        });

        socket.on('timeout', () => {
          socket.destroy();
          if (responseSent) return;
          responseSent = true;
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, message: 'Timeout' }));
        });

        socket.on('close', () => {
          if (responseSent) return;
          responseSent = true;
          const success = response.includes('250');
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: success, response: response.trim() }));
        });

        socket.connect(port, '127.0.0.1');
      } catch (error) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, message: error.message }));
      }
    });
    return;
  }

  // Get circuit information
  if (req.method === 'GET' && req.url === '/api/tor-test/circuit-info') {
    try {
      const port = parseInt(proxySettings.torControlPort) || 9051;
      const socket = new net.Socket();
      socket.setTimeout(3000);
      let response = '';
      let responseSent = false;

      socket.on('connect', () => {
        socket.write(getTorAuthCommand() + 'GETINFO circuit-status\r\nQUIT\r\n');
      });

      socket.on('data', (data) => {
        response += data.toString();
      });

      socket.on('error', () => {
        if (responseSent) return;
        responseSent = true;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, message: 'Connection error' }));
      });

      socket.on('timeout', () => {
        socket.destroy();
        if (responseSent) return;
        responseSent = true;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, message: 'Timeout' }));
      });

      socket.on('close', () => {
        if (responseSent) return;
        responseSent = true;
        const success = response.includes('250');
        
        // Parse circuit info from response
        // Format: CircuitID BUILT $FINGERPRINT~NAME,$FINGERPRINT~NAME,... FLAGS...
        // Look for any line containing BUILT (more flexible than strict regex)
        const lines = response.split('\r\n');
        const firstCircuit = lines.find(line => line.includes('BUILT'));
        
        let circuitInfo = 'N/A';
        let nodes = [];
        
        if (firstCircuit) {
          circuitInfo = firstCircuit;
          // Extract the path part (between "BUILT " and the next flag)
          // This handles the format: CIRCUITID BUILT $FP1~NAME1,$FP2~NAME2,$FP3~NAME3 PURPOSE=...
          const pathMatch = firstCircuit.match(/BUILT\s+(\$[^\s]+)/);
          if (pathMatch) {
            const pathStr = pathMatch[1]; // e.g., "$FP1~NAME1,$FP2~NAME2,$FP3~NAME3"
            const nodeStrs = pathStr.split(',').map(s => s.trim()).filter(s => s.length > 0);
            nodes = nodeStrs.map((nodeStr, index) => {
              // Parse "$FINGERPRINT~NAME"
              const match = nodeStr.match(/\$([A-F0-9]+)~(.+)/i);
              const fingerprint = match ? match[1] : nodeStr;
              const name = match ? match[2] : 'Unknown';
              const position = index === 0 ? 'Entry' : index === nodeStrs.length - 1 ? 'Exit' : 'Middle';
              return { id: fingerprint, name, position };
            });
          }
        }
        
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          ok: success,
          circuitStatus: circuitInfo,
          address: 'N/A',
          nodes: nodes,
          rawResponse: response.trim()
        }));
      });

      socket.connect(port, '127.0.0.1');
    } catch (error) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, message: error.message }));
    }
    return;
  }

  // Debug endpoint to check circuit diagnostics and NEWNYM status
  if (req.method === 'GET' && req.url === '/api/tor-test/circuit-diagnostics') {
    try {
      const port = parseInt(proxySettings.torControlPort) || 9051;
      const socket = new net.Socket();
      socket.setTimeout(3000);
      let response = '';
      let responseSent = false;

      socket.on('connect', () => {
        // Get all circuits (not just BUILT) and timing info
        socket.write(getTorAuthCommand() + 'GETINFO circuit-status\r\nQUIT\r\n');
      });

      socket.on('data', (data) => {
        response += data.toString();
      });

      socket.on('error', () => {
        if (responseSent) return;
        responseSent = true;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, message: 'Connection error' }));
      });

      socket.on('timeout', () => {
        socket.destroy();
        if (responseSent) return;
        responseSent = true;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, message: 'Timeout' }));
      });

      socket.on('close', () => {
        if (responseSent) return;
        responseSent = true;
        const success = response.includes('250');
        
        // Parse ALL circuits (not just BUILT) to see if new ones are being created
        const lines = response.split('\r\n');
        const allCircuits = [];
        
        lines.forEach(line => {
          if (line.includes('LAUNCHED') || line.includes('BUILT') || line.includes('EXTEND')) {
            allCircuits.push(line);
          }
        });
        
        let diagnostics = {
          ok: success,
          totalCircuits: allCircuits.length,
          circuits: allCircuits,
          builtCount: allCircuits.filter(c => c.includes('BUILT')).length,
          launchedCount: allCircuits.filter(c => c.includes('LAUNCHED')).length,
          extendCount: allCircuits.filter(c => c.includes('EXTEND')).length,
          note: 'If you see LAUNCHED circuits, NEWNYM is working. Wait for them to become BUILT.'
        };
        
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(diagnostics));
      });

      socket.connect(port, '127.0.0.1');
    } catch (error) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, message: error.message }));
    }
    return;
  }

  // ============== DATABASE API ENDPOINTS ==============
  
  // Generate recommended posts based on downloaded posts (uses first configured booru source with auth)
  if (req.method === 'GET' && req.url.startsWith('/api/recommended-posts')) {
    try {
      // Parse query parameters
      const urlParams = new URL(req.url, 'http://localhost').searchParams;
      const favoriteTagsParam = urlParams.get('favoriteTags');
      const favoriteTags = favoriteTagsParam ? favoriteTagsParam.split(',').map(t => t.trim()) : [];
      const filterDownloaded = urlParams.get('filterDownloaded') === 'true';
      const filterAI = urlParams.get('filterAI') === 'true';
      
      // Load booru sources configuration
      let sourceConfig = null;
      let sourceId = null;
      try {
        const sources = database.loadSetting('booru-sources') || [];
        // Find first source with authentication required
        sourceConfig = sources.find(s => s.auth && s.auth.required);
        sourceId = sourceConfig ? sourceConfig.id : null;
      } catch (e) {
        console.warn('Could not load booru sources:', e);
      }
      
      if (!sourceConfig) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'No authenticated booru source configured for recommendations' }));
        return;
      }
      
      // Load session credentials for this source
      let userId = '';
      let apiKey = '';
      
      try {
        const session = database.loadSession();
        
        if (session.booruApiCredentials && session.booruApiCredentials[sourceId]) {
          userId = session.booruApiCredentials[sourceId].userId || '';
          apiKey = session.booruApiCredentials[sourceId].apiKey || '';
        }
      } catch (e) {
        console.warn('Could not load session:', e);
      }

      if (!userId || !apiKey) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: `Missing API credentials for ${sourceConfig.name}. Please set them in the main app.` }));
        return;
      }

      // Get all downloaded posts and calculate tag frequencies
      const downloadedPosts = database.getAllDownloadedPosts();
      const tagCounts = {};
      const totalPosts = downloadedPosts.length;
      
      // tags we want to ignore entirely (don't influence search or scores)
      const ignoredTags = new Set(['female','male','boy','girl','penis','balls']);

      // Calculate tag frequencies with recency bonus
      downloadedPosts.forEach((post, index) => {
        if (Array.isArray(post.tags)) {
          if (index >= 450) return; // Only consider the most recent 450 posts for performance

          // Determine recency bonus (assuming newer posts are at the beginning)
          let recencyBonus = 1.0;
          if (index < 25) {
            recencyBonus = 1.35; // 35% bonus for last 25 downloads
          } else if (index < 50) {
            recencyBonus = 1.20; // 20% bonus for last 50 downloads
          } else if (index < 150) {
            recencyBonus = 1.10; // 10% bonus for last 150 downloads
          }
          
          post.tags.forEach(tag => {
            if (tag && tag.trim()) {
              const normalizedTag = tag.toLowerCase().trim();
              if (ignoredTags.has(normalizedTag)) return;
              tagCounts[normalizedTag] = (tagCounts[normalizedTag] || 0) + recencyBonus;
            }
          });
        }
      });

      // Sort tags by frequency
      const sortedTags = Object.entries(tagCounts)
        .sort((a, b) => b[1] - a[1])
        .map(([tag, count]) => ({ tag, priority: count }));

      if (sortedTags.length === 0) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ posts: [], message: 'No downloaded posts to generate recommendations from' }));
        return;
      }

      // Generate random tags based on priority (probabilistic selection)
      const maxPriority = sortedTags[0].priority;
      const selectedTags = [];
      const selectedSet = new Set();
      
      while (selectedTags.length < 15 && selectedTags.length < sortedTags.length) {
        for (const tagObj of sortedTags) {
          if (selectedSet.has(tagObj.tag)) continue;
          
          const baseProbability = 50;
          const probability = tagObj === sortedTags[0] 
            ? baseProbability 
            : (tagObj.priority / maxPriority) * baseProbability;
          
          if (Math.random() * 100 < probability) {
            selectedTags.push(tagObj.tag);
            selectedSet.add(tagObj.tag);
            if (selectedTags.length >= 15) break;
          }
        }
      }

      const tagsForSearch = selectedTags.slice(3, 8);
      
      if (tagsForSearch.length === 0) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ posts: [], message: 'Not enough tags to generate recommendations' }));
        return;
      }

      // Add AI filter tags to blacklist if filterAI is enabled
      const tagsString = tagsForSearch.join(' ');
      let finalTagsString = tagsString;
      
      if (filterAI) {
        const aiBlacklistTags = ['ai_generated', 'ai_assisted'];
        const blacklistString = aiBlacklistTags.map(tag => `-${tag}`).join(' ');
        finalTagsString = `${tagsString} ${blacklistString}`;
      }

      // Filter general blacklist tags if needed
      if (blacklistTags.length > 0) {
        const blStr = blacklistTags.map(tag => `-${tag}`).join(' ');
        finalTagsString = `${finalTagsString} ${blStr}`;
      }
      
      const limit = 50;
      
      // Build API URL using source configuration
      const apiBaseUrl = sourceConfig.apiUrl || sourceConfig.baseUrl;
      const basePath = sourceConfig.api.basePath;
      
      // Build URL with tags
      let apiUrl = `${apiBaseUrl}${basePath}`;
      
      // Add JSON support if configured
      if (sourceConfig.api.jsonSupport) {
        apiUrl += apiUrl.includes('?') ? '&json=1' : '?json=1';
      }
      
      // Add limit parameter
      const limitParam = sourceConfig.api.limitParam || 'limit';
      apiUrl += `&${limitParam}=${limit}`;
      
      // Add page parameter (page 0)
      const pageParam = sourceConfig.api.pageParam || 'pid';
      apiUrl += `&${pageParam}=0`;
      
      // Add tags parameter
      const tagsParam = sourceConfig.api.tagsParam || 'tags';
      apiUrl += `&${tagsParam}=${encodeURIComponent(finalTagsString)}`;
      
      // Add authentication
      const userIdKey = sourceConfig.auth.userIdKey || 'user_id';
      const apiKeyKey = sourceConfig.auth.apiKeyKey || 'api_key';
      apiUrl += `&${userIdKey}=${encodeURIComponent(userId)}&${apiKeyKey}=${encodeURIComponent(apiKey)}`;

      apiUrl += `&fields=tag_info`;

      // Fetch through proxy
      const parsedUrl = new URL(apiUrl);
      const protocol = https;
      const agent = requireProxyAgent('https');
      const proxyName = `${proxySettings.type} ${proxySettings.host}:${proxySettings.port}`;
      console.log(`📡 tag-info proxy ${parsedUrl.hostname}${parsedUrl.pathname}${parsedUrl.search || ''} [${proxyName}]`);

      const options = {
        hostname: parsedUrl.hostname,
        port: parsedUrl.port,
        path: parsedUrl.pathname + parsedUrl.search,
        method: 'GET',
        headers: {}
      };

      if (agent) {
        options.agent = agent;
      }

      const proxyReq = protocol.request(options, (proxyRes) => {
        let responseBody = '';
        proxyRes.on('data', chunk => {
          responseBody += chunk;
        });
        proxyRes.on('end', () => {
          
          try {
            const posts = JSON.parse(responseBody);
            
            if (!Array.isArray(posts) || posts.length === 0) {
              res.writeHead(200, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ posts: [], message: 'No posts found with these tags' }));
              return;
            }

            // Filter out already downloaded posts by ID if filterDownloaded is enabled
            let filteredByDownload = posts;
            if (filterDownloaded) {
              const downloadedPostIds = new Set(downloadedPosts.map(p => String(p.id)));
              filteredByDownload = posts.filter(post => !downloadedPostIds.has(String(post.id)));
            }

            // Filter out video posts (keep images and GIFs)
            const nonVideoPosts = filteredByDownload.filter(post => {
              const url = (post.file_url || '').toLowerCase();
              const isVideo = url.endsWith('.mp4') || url.endsWith('.webm') || url.endsWith('.mov') ||
                             url.includes('.mp4?') || url.includes('.webm?') || url.includes('.mov?');
              return !isVideo;
            });

            // Filter posts by aspect ratio (keep only portrait/square)
            const filteredPosts = nonVideoPosts.filter(post => {
              if (post.width && post.height) {
                const heightToWidthRatio = post.height / post.width;
                return heightToWidthRatio >= 0.65 && heightToWidthRatio <= 2.5;
              }
              return true;
            });

            if (filteredPosts.length === 0) {
              res.writeHead(200, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ posts: [], message: 'No portrait/square images found' }));
              return;
            }

            // Deduplicate posts with 90%+ similar tags (keep highest score)
            const dedupedPosts = [];
            const processed = new Set();
            
            for (let i = 0; i < filteredPosts.length; i++) {
              if (processed.has(i)) continue;
              
              const postA = filteredPosts[i];
              const tagsA = new Set((postA.tags || '').split(' ').filter(t => t.length > 0).map(t => t.toLowerCase().trim()));
              
              // Find all similar posts
              const similarGroup = [{ post: postA, index: i }];
              
              for (let j = i + 1; j < filteredPosts.length; j++) {
                if (processed.has(j)) continue;
                
                const postB = filteredPosts[j];
                const tagsB = new Set((postB.tags || '').split(' ').filter(t => t.length > 0).map(t => t.toLowerCase().trim()));
                
                // Calculate Jaccard similarity (intersection / union)
                const intersection = new Set([...tagsA].filter(tag => tagsB.has(tag)));
                const union = new Set([...tagsA, ...tagsB]);
                const similarity = intersection.size / union.size;
                
                if (similarity >= 0.9) {
                  similarGroup.push({ post: postB, index: j });
                  processed.add(j);
                }
              }
              
              // Keep only the post with the highest score from the group
              const bestPost = similarGroup.reduce((best, current) => 
                (current.post.score || 0) > (best.post.score || 0) ? current : best
              );
              
              dedupedPosts.push(bestPost.post);
              processed.add(bestPost.index);
            }
            
            console.log(`Deduplicated similar posts: ${filteredPosts.length} -> ${dedupedPosts.length} posts`);

            // Calculate match scores based on downloaded tags (ignoredTags defined earlier)
            dedupedPosts.forEach(post => {
              let matchScore = 0;
              const matchedTags = [];
              const postTags = post.tags ? post.tags.split(' ').filter(t => t.length > 0) : [];
              
              postTags.forEach(tag => {
                const normalizedTag = tag.toLowerCase().trim();
                if (ignoredTags.has(normalizedTag)) return;
                if (tagCounts[normalizedTag]) {
                  matchScore += tagCounts[normalizedTag];
                  matchedTags.push(normalizedTag);
                }
              });
              
              post.matchScore = matchScore;
              post.matchedTags = matchedTags;
            });

            // Use favorite tags from query parameter
            dedupedPosts.forEach(post => {
              const postTags = post.tags ? post.tags.split(' ').map(t => t.toLowerCase().trim()) : [];
              const favoriteTagCount = postTags.filter(tag => favoriteTags.includes(tag)).length;
              post.favoriteTagCount = favoriteTagCount;
            });

            // Normalize and calculate weighted scores
            const maxMatchCount = Math.max(...dedupedPosts.map(p => p.matchedTags ? p.matchedTags.length : 0), 1);
            const maxScore = Math.max(...dedupedPosts.map(p => p.score || 0), 1);
            const maxFavoriteCount = Math.max(...dedupedPosts.map(p => p.favoriteTagCount || 0), 1);
            
            // Calculate date-based recency bonus (up to 40%)
            const postDates = dedupedPosts
              .map(p => p.created_at ? new Date(p.created_at).getTime() : 0)
              .filter(d => d > 0);
            const newestDate = postDates.length > 0 ? Math.max(...postDates) : Date.now();
            const oldestDate = postDates.length > 0 ? Math.min(...postDates) : Date.now();
            const dateRange = newestDate - oldestDate || 1;

            dedupedPosts.forEach(post => {
              const normalizedMatchCount = (post.matchedTags ? post.matchedTags.length : 0) / maxMatchCount;
              const normalizedScore = (post.score || 0) / maxScore;
              const normalizedFavoriteCount = (post.favoriteTagCount || 0) / maxFavoriteCount;
              
              // Calculate recency bonus (0 to 0.4 based on post date)
              let recencyBonus = 0;
              if (post.created_at) {
                const postDate = new Date(post.created_at).getTime();
                const normalizedRecency = (postDate - oldestDate) / dateRange;
                recencyBonus = normalizedRecency * 0.4; // Up to 40% bonus for newest posts
              }
              
              let weightedScore = (normalizedMatchCount * 0.7) + (normalizedScore * 0.3) + (normalizedFavoriteCount * 0.6) + recencyBonus;
              
              // Apply 60% penalty for posts with more than 35 non-ignored tags
              const postTags = post.tags ? post.tags.split(' ').filter(t => t.length > 0) : [];
              const significantTagsCount = postTags.filter(t => !ignoredTags.has(t.toLowerCase().trim())).length;
              if (significantTagsCount > 35) {
                weightedScore *= 0.4; // 60% penalty
              }
              
              post.weightedScore = weightedScore;
            });

            // Sort by weighted score
            dedupedPosts.sort((a, b) => (b.weightedScore || 0) - (a.weightedScore || 0));

            // Return formatted results
            const results = dedupedPosts.map(post => {
              const postTags = post.tags ? post.tags.split(' ').filter(t => t.length > 0) : [];
              
              // Build detailed tag influence breakdown
              const tagInfluences = {
                favorite_tags: [],
                commonly_downloaded_tags: [],
                both: [] // Tags that are both favorite and commonly downloaded
              };
              
              postTags.forEach(tag => {
                const normalizedTag = tag.toLowerCase().trim();
                if (ignoredTags.has(normalizedTag)) return;
                const isFavorite = favoriteTags.includes(normalizedTag);
                const isCommon = tagCounts[normalizedTag] !== undefined;
                const tagFrequency = tagCounts[normalizedTag] || 0;
                
                if (isFavorite && isCommon) {
                  tagInfluences.both.push({
                    tag: tag,
                    frequency: tagFrequency,
                    occurrence_count: Math.floor(tagFrequency) // Approximate count considering recency bonuses
                  });
                } else if (isFavorite) {
                  tagInfluences.favorite_tags.push(tag);
                } else if (isCommon) {
                  tagInfluences.commonly_downloaded_tags.push({
                    tag: tag,
                    frequency: tagFrequency,
                    occurrence_count: Math.floor(tagFrequency)
                  });
                }
              });
              
              return {
                id: post.id,
                image_url: post.preview_url || post.sample_url || post.file_url,
                high_quality_url: post.file_url,
                sample_url: post.sample_url,
                artist: post.tag_info ? post.tag_info : [],
                tags: postTags,
                score: post.score,
                match_score: post.matchScore,
                matched_tags: post.matchedTags,
                favorite_tag_count: post.favoriteTagCount,
                weighted_score: post.weightedScore,
                width: post.width,
                height: post.height,
                tag_influences: tagInfluences
              };
            });

            // filter out posts the user already downloaded (always)
            const downloadedPostIds = new Set(downloadedPosts.map(p => String(p.id)));
            const filteredResults = results.filter(r => !downloadedPostIds.has(String(r.id)));

            // log any removed ids for debugging
            if (filteredResults.length !== results.length) {
              const removedIds = results
                .map(r => String(r.id))
                .filter(id => downloadedPostIds.has(id));
              console.log(`🔎 removed downloaded IDs from recommendations: ${removedIds.join(', ')}`);
            }

            // if nothing left after removing downloaded items, return early
            if (filteredResults.length === 0) {
              res.writeHead(200, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({
                posts: [],
                searched_tags: tagsForSearch,
                total_results: 0,
                message: 'All recommended posts have already been downloaded'
              }));
              return;
            }

            // Select first 2 posts and 2 random posts from positions 3-20
            let selectedPosts = filteredResults.slice(0, 2);
            if (filteredResults.length > 2) {
              const candidatePosts = filteredResults.slice(2, Math.min(20, filteredResults.length));
              // Randomly select 2 posts from candidates
              const shuffled = candidatePosts.sort(() => Math.random() - 0.5);
              const randomPosts = shuffled.slice(0, Math.min(2, candidatePosts.length));
              selectedPosts = selectedPosts.concat(randomPosts);
            }

            // sanity check: none of the selected posts should be in downloaded set
            const bad = selectedPosts.filter(p => downloadedPostIds.has(String(p.id)));
            if (bad.length > 0) {
              console.warn('⚠️ selectedPosts contains already-downloaded ids:', bad.map(p=>p.id));
            }
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ 
              posts: selectedPosts,
              searched_tags: tagsForSearch,
              total_results: selectedPosts.length
            }));
          } catch (error) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Failed to parse API response', message: error.message }));
          }
        });
      });

      proxyReq.on('error', (error) => {
        res.writeHead(502, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: `Failed to fetch from ${sourceConfig.name} API`, message: error.message }));
      });

      proxyReq.end();
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: error.message }));
    }
    return;
  }

  // Fetch new posts for all artists (sorted by score) until we have 100 posts
  if (req.method === 'GET' && req.url === '/api/get-favorite-batch') {
    (async () => {
      const batchStartTime = Date.now();
      try {
        console.log(`\n📥 ============ /api/get-favorite-batch START ============`);
        
        // Fetch artists from the new endpoint (sorted by score)
        const artistFetchStart = Date.now();
        const artistResponse = await new Promise((resolve, reject) => {
          const req = http.get('http://localhost:3001/api/downloaded-artists', (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
              try {
                resolve(JSON.parse(data));
              } catch (e) {
                reject(e);
              }
            });
          });
          req.on('error', reject);
        });

        let allArtists = Array.isArray(artistResponse) ? artistResponse : [];
        const artists = allArtists
          .filter(a => a.artist !== 'Unknown' && a.artist !== 'artist_request')
        const filteredOutCount = allArtists.length - artists.length;
        console.log(`✓ Fetched ${artists.length} artists (${Date.now() - artistFetchStart}ms) [DEBUG]`);
        
        if (!artists || artists.length === 0) {
          console.log(`⚠️ No artists to fetch`);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true, message: 'No artists to fetch', postsAdded: 0 }));
          return;
        }

        // Load booru sources
        let booruSources = [];
        try {
          booruSources = database.loadSetting('booru-sources') || [];
          console.log(`✓ Loaded ${booruSources.length} booru sources`);
        } catch (e) {
          console.warn('⚠️ Could not load booru sources:', e.message);
        }

        // Load session credentials
        let sessionData = {};
        try {
          sessionData = database.loadSession() || {};
          console.log(`✓ Loaded session data`);
        } catch (e) {
          console.warn('⚠️ Could not load session:', e.message);
        }

        console.log(`✓ Starting to fetch posts from ${artists.length} artists until we reach 100 posts...`);

        const artistStats = [];
        const MIN_POSTS = 100;
        const PARALLEL_BATCH_SIZE = 8; // Fetch 8 artists in parallel

        // Load existing posts ONCE at the start for incremental saves
        let existingPosts = database.loadHomepageData() || [];
        let existingIds = new Set(existingPosts.map(p => p.id));
        let totalPostsAdded = 0;
        let ignoredSources = new Set();

        // Helper to fetch from a batch of artists
        const fetchArtistBatch = async (artistsToFetch, label = '') => {
          let artistIndex = 0;
          for (let batchStart = 0; batchStart < artistsToFetch.length; batchStart += PARALLEL_BATCH_SIZE) {
            if (totalPostsAdded >= MIN_POSTS) {
              console.log(`✓ Reached ${MIN_POSTS} posts, stopping fetch`);
              break;
            }

            const batchEnd = Math.min(batchStart + PARALLEL_BATCH_SIZE, artistsToFetch.length);
            const batch = artistsToFetch.slice(batchStart, batchEnd);
            console.log(`${label}[${batchStart + 1}-${batchEnd}/${artistsToFetch.length}] [found: ${totalPostsAdded}] Fetching artists in parallel...`);

            const batchPromises = batch.map(async (artist) => {

              const artistStartTime = Date.now();
              const source = booruSources.find(s => s.id === artist.last_download_source);
              if (ignoredSources.has(source?.id)) {
                return { artist: artist.artist, posts: [], postsFoundCount: 0, source: null, error: 'Source ignored', duration: Date.now() - artistStartTime };
              }
              try {
                if (!source) {
                  console.warn(`  ⚠️ Source not found for ${artist.artist}`);
                  return { artist: artist.artist, posts: [], postsFoundCount: 0, source: null, error: 'Source not found', duration: Date.now() - artistStartTime };
                }

                let posts = [];
                let userId = '', apiKey = '';
                
                if (source.auth && source.auth.required && sessionData.booruApiCredentials) {
                  const sourceCreds = sessionData.booruApiCredentials[source.id];
                  if (sourceCreds) { userId = sourceCreds.userId || ''; apiKey = sourceCreds.apiKey || ''; }
                }

                if (!artist.last_download_date || artist.last_download_date === null) {
                  console.log(`  ⚠️ Artist ${artist.artist} has no last_download_date`);
                }

                // Check if API-based or scraper-based source
                if (source.api && source.api.basePath) {
                  // API-based source
                  posts = await fetchArtistPostsFromSource(artist, source, userId, apiKey);
                } else if (source.type === 'scraper' && source.scraper) {
                  // Scraper-based source
                  posts = await fetchArtistPostsFromScraperSource(artist, source);
                } else {
                  return { artist: artist.artist, posts: [], postsFoundCount: 0, source: null, error: 'Unknown source type', duration: Date.now() - artistStartTime };
                }

                return { artist: artist.artist, posts, postsFoundCount: posts.length, source, error: null, duration: Date.now() - artistStartTime };
              } catch (error) {
                console.error(`❌ Error fetching Artist ${artist.artist}:`, `${error.message.includes("403") ? "FORBIDDEN - try updating \"" + source.name + "\" API credentials" : source.name + " - " + error.message}`);
                console.error(`❌ Artist fetch failed for ${source.name} -> Ignoring Source in future attempts`);
                ignoredSources.add(source?.id);
                return { artist: artist.artist, posts: [], postsFoundCount: 0, source: null, error: error.message, duration: Date.now() - artistStartTime };
              }
            });

            const batchResults = await Promise.all(batchPromises);
            
            // Process and save batch results incrementally
            let batchAddedCount = 0;
            for (const result of batchResults) {
              if (result.posts.length > 0) {
                for (const post of result.posts) {
                  // Scraper posts are already mapped; API posts need mapping
                  let mappedPost;
                  if (result.source && result.source.type === 'scraper') {
                    mappedPost = {
                      ...post,
                      source: result.source.id,
                      displayed_count: 0
                    };
                  } else {
                    mappedPost = {
                      ...mapPostFromSource(post, result.source),
                      source: result.source.id,
                      displayed_count: 0
                    };
                  }
                  
                  // Check for duplicates and add to existingPosts
                  if (!mappedPost.id || !existingIds.has(mappedPost.id)) {
                    if (!mappedPost.id) {
                      mappedPost.id = `${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
                    }
                    existingPosts.push(mappedPost);
                    existingIds.add(mappedPost.id);
                    batchAddedCount++;
                    totalPostsAdded++;
                  }
                }
              }

              database.updateArtistLastCheckedOut(result.artist, Date.now());
              artistStats.push({
                name: result.artist,
                score: 0,
                newPostsFound: result.postsFoundCount,
                source: result.source ? result.source.id : 'unknown',
                error: result.error,
                duration: result.duration
              });
            }
            
            // Save batch results incrementally
            if (batchAddedCount > 0) {
              database.saveHomepageData(existingPosts);
            }
          }
        };

        // Pre-filter artists: exclude those that should be skipped
        const eligibleArtists = [];
        for (const artist of artists) {
          if (artist.last_checked_out != null && artist.last_checked_out != undefined) {
            const thirtyDaysAgo = Date.now() - (30 * 24 * 60 * 60 * 1000);
            if (artist.last_checked_out > thirtyDaysAgo) continue;
          }
          eligibleArtists.push(artist);
        }

        console.log(`✓ Filtered to ${eligibleArtists.length} eligible artists (skipped ${artists.length - eligibleArtists.length})`);

        // First attempt
        await fetchArtistBatch(eligibleArtists);

        // If not enough posts, reset and try again with all artists
        if (totalPostsAdded < MIN_POSTS) {
          console.log(`⚠️ Not enough posts from eligible artists (found ${totalPostsAdded}/${MIN_POSTS}). Resetting last_checked_out and trying again...`);
          
          try {
            for (const artist of artists) {
              database.updateArtistLastCheckedOut(artist.artist, null);
            }
            console.log(`✓ Reset last_checked_out for all ${artists.length} artists`);
          } catch (err) {
            console.warn(`⚠️ Error resetting artist checkout dates: ${err.message}`);
          }

          if (artists.length > 0) {
            console.log(`✓ Starting SECOND ATTEMPT with all ${artists.length} artists`);
            await fetchArtistBatch(artists, '[RETRY] ');
            console.log(`✓ SECOND ATTEMPT COMPLETE: Found ${totalPostsAdded} total posts (target: ${MIN_POSTS})`);
          }
        }

        const uniqueSources = new Set(artistStats.map(a => a.source || 'Unknown')).size;
        const totalDuration = Date.now() - batchStartTime;
        console.log(`\n✓ BATCH COMPLETE: Added ${totalPostsAdded} new posts from ${artistStats.length} artists, ${uniqueSources} sources. Total: ${totalDuration}ms`);
        console.log(`✓ ============ /api/get-favorite-batch END (${totalDuration}ms total) ============\n`);

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ 
          ok: true, 
          message: 'Batch processed successfully',
          postsAdded: totalPostsAdded,
          totalPosts: existingPosts.length,
          artistsProcessed: artistStats,
          duration: totalDuration
        }));
      } catch (error) {
        const errorDuration = Date.now() - batchStartTime;
        console.error(`❌ Error in /api/get-favorite-batch (${errorDuration}ms): ${error.message}`);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: error.message, duration: errorDuration }));
      }
    })();
    return;
  }

  // Reset algorithm: clear homepage and reset artist tracking
  if (req.method === 'POST' && req.url === '/api/reset-algorithm') {
    try {
      
      // Clear homepage table
      database.saveHomepageData([]);
      console.log(`✓ Cleared homepage table`);
      
      // Reset artist tracking and last_download_date
      database.resetAlgorithm();
      console.log(`✓ Reset artist tracking and last_download_date`);
      console.log(`✓ Starting first fetch for first 100 posts after reset...`);
      
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ 
        ok: true, 
        message: 'Algorithm reset successfully',
        homepageCleared: true,
        artistsReset: true
      }));
    } catch (error) {
      console.error(`❌ Error in /api/reset-algorithm: ${error.message}`);
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: error.message }));
    }
    return;
  }

  // Helper function to resolve dot-notation field paths (e.g., "file.url" -> post.file.url)
  function resolveField(obj, path) {
    if (!path || obj == null) return undefined;
    if (!path.includes('.')) return obj[path];
    return path.split('.').reduce((cur, key) => (cur != null && typeof cur === 'object' ? cur[key] : undefined), obj);
  }

  // Helper function to parse URL templates with {placeholder} replacement
  function parseUrlTemplate(template, post) {
    if (!template) return null;
    return template.replace(/\{([^}]+)\}/g, (match, placeholder) => {
      if (placeholder.endsWith('.noext')) {
        const fieldName = placeholder.slice(0, -6);
        const value = post[fieldName];
        if (!value) return match;
        const lastDotIndex = value.lastIndexOf('.');
        return lastDotIndex > 0 ? value.substring(0, lastDotIndex) : value;
      }
      return post[placeholder] !== undefined ? post[placeholder] : match;
    });
  }

  // Helper function to construct URLs with template and prefix support
  function constructUrl(urlOrFilename, post, source, urlType = 'image') {
    if (source.fields.useUrlTemplates) {
      let template;
      if (urlType === 'image' && source.fields.imageUrlTemplate) {
        template = source.fields.imageUrlTemplate;
      } else if (urlType === 'sample' && source.fields.sampleUrlTemplate) {
        template = source.fields.sampleUrlTemplate;
      } else if (urlType === 'thumbnail' && source.fields.thumbnailUrlTemplate) {
        template = source.fields.thumbnailUrlTemplate;
      }
      if (template) {
        return parseUrlTemplate(template, post);
      }
    }

    if (!urlOrFilename) return urlOrFilename;

    if (source.fields.partialUrls && source.fields.urlPrefix) {
      if (!urlOrFilename.startsWith('http://') && !urlOrFilename.startsWith('https://')) {
        const prefix = source.fields.urlPrefix.endsWith('/') 
          ? source.fields.urlPrefix 
          : source.fields.urlPrefix + '/';
        const filename = urlOrFilename.startsWith('/') ? urlOrFilename.slice(1) : urlOrFilename;
        return prefix + filename;
      }
    }

    return urlOrFilename;
  }

  // Helper function to map a post object using source field configuration (matches frontend normalizePosts)
  function mapPostFromSource(post, source) {
    // Parse tags
    const tagsField = source.fields?.tags || 'tags';
    let tags = [];
    const tagsRaw = resolveField(post, tagsField);
    
    if (typeof tagsRaw === 'string') {
      tags = tagsRaw.split(/\s+/).filter(t => t.length > 0);
      if (source.fields?.tagsFilter) {
        const filterRegex = new RegExp(source.fields.tagsFilter, 'g');
        tags = tags.filter(t => t !== '+' && !filterRegex.test(t));
      }
    } else if (tagsRaw && typeof tagsRaw === 'object') {
      // e621-style: object of tag-category arrays
      tags = Object.values(tagsRaw).flat().filter(t => typeof t === 'string' && t.length > 0);
    }

    // Parse artists
    const rawTagInfo = post.tag_info;
    const tagInfo = Array.isArray(rawTagInfo)
      ? rawTagInfo
      : rawTagInfo && typeof rawTagInfo === 'object'
        ? Object.entries(rawTagInfo).map(([tag, info]) => ({ ...info, tag }))
        : [];
    let artists = tagInfo.filter(item => item.type === 'artist').map(item => item.tag);
    if (artists.length === 0) artists = ['?'];
    if (artists.length > 0 && artists[0] === '?') {
      const artistRaw = resolveField(post, source.fields?.artistTag || 'artist');
      if (Array.isArray(artistRaw)) {
        artists = artistRaw.length > 0 ? artistRaw : ['?'];
      } else if (typeof artistRaw === 'string' && artistRaw) {
        artists = artistRaw.split(/[\s,]+/).filter(t => t.length > 0);
      }
    }

    // Parse created date
    let createdAt = Date.now(); // Default to now
    const createdField = source.fields?.createdAt || 'created_at';
    const createdVal = resolveField(post, createdField);
    if (createdVal !== undefined && createdVal !== null && createdVal !== '') {
      let dateType = source.fields?.dateType || 'timestamp';
      
      // Auto-detect ISO dates even if dateType is wrong
      if (typeof createdVal === 'string' && createdVal.includes('T')) {
        dateType = 'iso';
      }
      
      if (dateType === 'timestamp') {
        const parsed = parseInt(createdVal) * 1000;
        if (!isNaN(parsed)) createdAt = parsed;
      } else if (dateType === 'iso' || dateType === 'dateString') {
        const parsed = new Date(createdVal).getTime();
        if (!isNaN(parsed)) createdAt = parsed;
      } else if (dateType === 'seconds-unix') {
        const parsed = parseInt(createdVal) * 1000;
        if (!isNaN(parsed)) createdAt = parsed;
      }
    }

    // Extract width/height
    const widthField = source.fields?.width || 'width';
    const heightField = source.fields?.height || 'height';
    let widthVal = resolveField(post, widthField);
    let heightVal = resolveField(post, heightField);
    if (widthVal != null) widthVal = parseFloat(widthVal);
    if (heightVal != null) heightVal = parseFloat(heightVal);

    // Construct URLs
    const imageUrl = constructUrl(resolveField(post, source.fields?.imageUrl || 'file_url'), post, source, 'image');
    const thumbnailUrl = constructUrl(
      resolveField(post, source.fields?.previewUrl || 'preview_url') || 
      resolveField(post, source.fields?.sampleUrl || 'sample_url') || 
      resolveField(post, source.fields?.imageUrl || 'file_url'),
      post,
      source, 
      'thumbnail'
    );
    const sampleUrl = constructUrl(resolveField(post, source.fields?.sampleUrl || 'sample_url'), post, source, 'sample');

    return {
      id: String(post.id),
      imageUrl,
      thumbnailUrl,
      sampleUrl,
      tags,
      artists,
      score: source.fields?.scoreField ? (resolveField(post, source.fields.scoreField) || 0) : (post.score || 0),
      rating: post.rating || 'unknown',
      width: widthVal || 0,
      height: heightVal || 0,
      aspectRatio: widthVal && heightVal ? heightVal / widthVal : 1,
      createdAt: createdAt,
      tag_info: tagInfo
    };
  }

  // Helper function to fetch posts for a specific artist from a scraper-based source
  async function fetchArtistPostsFromScraperSource(artist, source) {
    return new Promise(async (resolve, reject) => {
      try {
        const scraper = source.scraper;
        if (!scraper || !scraper.listPageUrl) {
          return resolve([]);
        }

        // Build list page URL with artist tags
        const paginationStrategy = scraper.paginationStrategy || 'offset';
        let listUrl = scraper.listPageUrl;
        const tagString = artist.artist; // Use artist name as search tag
        if (paginationStrategy === 'path') {
          const urlObj = new URL(scraper.listPageUrl);
          const currentPath = urlObj.pathname.replace(/\/+$/, '');
          const listPrefixMatch = currentPath.match(/^(.*\/list)(?:\/.*)?$/i);
          const listPrefix = listPrefixMatch ? listPrefixMatch[1] : currentPath.replace(/\/\d+$/, '');
          urlObj.pathname = `${listPrefix}/${encodeURIComponent(tagString)}/1`;
          urlObj.search = '';
          listUrl = urlObj.toString();
        } else {
          const separator = listUrl.includes('?') ? '&' : '?';
          const tagParam = scraper.searchTagParam || 'tags';
          listUrl = `${listUrl}${separator}${tagParam}=${encodeURIComponent(tagString)}`;
        }

        // Fetch the list page HTML via http/https
        const parsedUrl = new URL(listUrl);
        const protocol = parsedUrl.protocol === 'http:' ? http : https;
        
        let agent = null;
        try {
          agent = requireProxyAgent(parsedUrl.protocol);
        } catch (e) {
          // No proxy available, proceed without it
        }

        const options = {
          hostname: parsedUrl.hostname,
          port: parsedUrl.port,
          path: parsedUrl.pathname + parsedUrl.search,
          method: 'GET',
          timeout: 15000,
          headers: {
            'User-Agent': source.userAgent || 'Mozilla/5.0'
          }
        };

        if (agent) {
          options.agent = agent;
        }

        let listPageHtml = '';
        const req = protocol.request(options, (res) => {
          res.on('data', chunk => {
            listPageHtml += chunk.toString();
          });

          res.on('end', async () => {
            try {
              // Send HTML to scraper endpoint for parsing
              const scrapeResponse = await new Promise((scrapeResolve, scrapeReject) => {
                const scrapePostReq = http.request({
                  hostname: 'localhost',
                  port: 3001,
                  path: '/api/scraper/fetch-page',
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' }
                }, (scrapeRes) => {
                  let scrapeBody = '';
                  scrapeRes.on('data', chunk => { scrapeBody += chunk.toString(); });
                  scrapeRes.on('end', () => {
                    try {
                      scrapeResolve(JSON.parse(scrapeBody));
                    } catch (e) {
                      scrapeReject(e);
                    }
                  });
                });

                scrapePostReq.on('error', scrapeReject);
                scrapePostReq.write(JSON.stringify({
                  html: listPageHtml,
                  selectors: {
                    listPageSelector: scraper.listPageSelector,
                    postLinkSelector: scraper.postLinkSelector,
                    imageUrlSelector: scraper.imageUrlSelector,
                    imageUrlAttribute: scraper.imageUrlAttribute || 'src',
                    thumbnailWidthAttribute: scraper.thumbnailWidthAttribute || 'width',
                    thumbnailHeightAttribute: scraper.thumbnailHeightAttribute || 'height',
                    paginationLastPageSelector: scraper.paginationLastPageSelector,
                    paginationStrategy: scraper.paginationStrategy,
                    paginationParam: scraper.paginationParam,
                    postsPerPage: scraper.postsPerPage || 42,
                    initialTagsAttribute: scraper.initialTagsAttribute,
                    initialTagsSelector: scraper.initialTagsSelector || scraper.listTagsSelector,
                    detailTagTextExtraction: scraper.detailTagTextExtraction || 'text',
                    initialFileTypeAttribute: scraper.initialFileTypeAttribute,
                    initialFileTypeAttributeValue: scraper.initialFileTypeAttributeValue,
                    initialFileTypeGifTag: scraper.initialFileTypeGifTag,
                    fullImageUrlSelector: scraper.fullImageUrlSelector || scraper.hqUrlSelector || scraper.highQualityUrlSelector,
                    fullImageUrlAttribute: scraper.fullImageUrlAttribute || scraper.hqUrlAttribute || scraper.highQualityUrlAttribute || 'href',
                    fullImageUrlTextFilter: scraper.fullImageUrlTextFilter || scraper.hqUrlTextFilter || scraper.highQualityUrlTextFilter
                  }
                }));
                scrapePostReq.end();
              });

              if (scrapeResponse.success && scrapeResponse.data) {
                // Map scraper posts to normalized format
                const mappedPosts = (scrapeResponse.data.posts || []).map((post, idx) => {
                  // Generate ID if post doesn't have one or has undefined/null
                  let postId = post.id;
                  if (!postId || postId === 'undefined' || postId === 'null') {
                    postId = `${Date.now()}_${idx}`;
                  }
                  
                  // Build absolute URL for scraper posts
                  let postUrl = post.postUrl || post.url;
                  if (postUrl && !postUrl.startsWith('http')) {
                    // Relative URL - combine with base URL from scraper config
                    const baseUrl = scraper.baseUrl || scraper.listPageUrl;
                    const parsedBase = new URL(baseUrl);
                    const baseWithoutPath = `${parsedBase.protocol}//${parsedBase.hostname}`;
                    postUrl = `${baseWithoutPath}${postUrl.startsWith('/') ? '' : '/'}${postUrl}`;
                  }
                  
                  // Build absolute URLs for image URLs
                  let thumbnailUrl = post.thumbnailUrl;
                  let imageUrl = post.imageUrl || post.thumbnailUrl;
                  const baseUrl = scraper.baseUrl || scraper.listPageUrl;
                  const parsedBase = new URL(baseUrl);
                  const baseWithoutPath = `${parsedBase.protocol}//${parsedBase.hostname}`;
                  
                  if (thumbnailUrl && !thumbnailUrl.startsWith('http')) {
                    thumbnailUrl = `${baseWithoutPath}${thumbnailUrl.startsWith('/') ? '' : '/'}${thumbnailUrl}`;
                  }
                  if (imageUrl && !imageUrl.startsWith('http')) {
                    imageUrl = `${baseWithoutPath}${imageUrl.startsWith('/') ? '' : '/'}${imageUrl}`;
                  }
                  
                  // Determine media type from initialFileType or image URL extension
                  let mediaType = post.initialFileType || 'image';
                  if (mediaType === 'image') {
                    // Fallback to detect from file extension if not already determined
                    const checkUrl = imageUrl || thumbnailUrl || '';
                    if (checkUrl.match(/\.(mp4|webm|ogv|mov|avi|flv|mkv)$/i)) {
                      mediaType = 'video';
                    } else if (checkUrl.match(/\.gif$/i)) {
                      mediaType = 'gif';
                    }
                  }
                  
                  return {
                    id: String(postId),
                    imageUrl: imageUrl,
                    thumbnailUrl: thumbnailUrl,
                    sampleUrl: imageUrl,
                    tags: post.tags || [],
                    artists: [artist.artist],
                    score: post.score || 0,
                    rating: 'unknown',
                    width: post.width || 0,
                    height: post.height || 0,
                    aspectRatio: (post.height && post.width) ? post.height / post.width : 1,
                    createdAt: Date.now(),
                    url: postUrl,
                    mediaType: mediaType
                  };
                });

                resolve(mappedPosts);
              } else {
                console.warn(`  ⚠️ Scraper returned no data for ${artist.artist}`);
                resolve([]);
              }
            } catch (error) {
              console.error(`  ❌ Error parsing scraper response for ${artist.artist}: ${error.message}`);
              resolve([]);
            }
          });
        });

        req.on('error', (error) => {
          console.error(`  ❌ Error fetching scraper page for ${artist.artist}: ${error.message}`);
          resolve([]);
        });

        req.on('timeout', () => {
          req.destroy();
          console.warn(`  ⚠️ Scraper timeout for ${artist.artist}`);
          resolve([]);
        });

        req.end();
      } catch (error) {
        console.error(`  ❌ Error in fetchArtistPostsFromScraperSource for ${artist.artist}: ${error.message}`);
        resolve([]);
      }
    });
  }

  // Helper function to fetch posts for a specific artist from a source
  async function fetchArtistPostsFromSource(artist, source, userId, apiKey) {
    return new Promise((resolve, reject) => {
      const allPosts = [];
      const lastDownloadDate = artist.last_download_date || 0;
      let page = 0;
      let foundOlderPosts = false;
      let retryWithoutProxy = false;

      const fetchComplete = async () => {
        try {

          // Fetch the total post count for this artist
          const countFetchStart = Date.now();
          const totalCount = await fetchArtistPostCount(artist.artist, source, userId, apiKey);
          const countFetchDuration = Date.now() - countFetchStart;
          
          // Update the artist's existing_count in the database
          if (totalCount !== null && totalCount > 0) {
            try {
              const dbUpdateStart = Date.now();
              database.updateArtistExistingCount(artist.artist, totalCount);
            } catch (err) {
              console.error(`⚠️ Failed to update existing_count for ${artist.artist}: ${err.message}`);
            }
          }
          
          resolve(allPosts);
        } catch (err) {
          console.error(`⚠️ Error fetching post count for ${artist.artist}: ${err.message}`);
          // Still resolve with posts even if count fetch fails
          resolve(allPosts);
        }
      };

      const fetchPage = () => {
        // Stop if found older posts or reached page limit
        if (foundOlderPosts || page >= 100) {
          fetchComplete();
          return;
        }

        try {
          const pageStartTime = Date.now();
          const pageUrl = buildArtistFetchUrl(source, artist.artist, page, userId, apiKey);
          
          const parsedUrl = new URL(pageUrl);
          const protocol = parsedUrl.protocol === 'http:' ? http : https;
          
          let agent = null;
          if (!retryWithoutProxy) {
            try {
              agent = requireProxyAgent(parsedUrl.protocol === 'http:' ? 'http' : 'https');
            } catch (agentError) {
              console.error(`❌ Proxy error for ${artist.artist}:`, agentError.message);
              agent = null;
            }
          }
          
          const options = {
            hostname: parsedUrl.hostname,
            port: parsedUrl.port,
            path: parsedUrl.pathname + parsedUrl.search,
            method: 'GET',
            headers: {
              'User-Agent': source.userAgent || 'Mozilla/5.0'
            }
          };

          if (source.cookies) {
            options.headers['Cookie'] = source.cookies;
          }

          if (agent) {
            options.agent = agent;
          }

          const requestStartTime = Date.now();
          const proxyReq = protocol.request(options, (proxyRes) => {
            let responseBody = '';
            let bytesReceived = 0;
            
            proxyRes.on('data', chunk => {
              responseBody += chunk;
              bytesReceived += chunk.length;
            });
            
            proxyRes.on('end', () => {
              const responseTime = Date.now() - requestStartTime;
              
              try {

                // Check for CAPTCHA requirement
                // TODO bypass captcha instead of rejecting the request
                if (responseBody.includes("Please enter the CAPTCHA to continue")) {
                  reject(new Error(`CAPTCHA required`));
                }

                // Check for HTTP errors
                if (proxyRes.statusCode >= 400) {
                  reject(new Error(`HTTP ${proxyRes.statusCode}`));
                  return;
                }
                
                const parseStart = Date.now();
                const data = JSON.parse(responseBody);
                const parseDuration = Date.now() - parseStart;
                
                if (!Array.isArray(data) || data.length === 0) {
                  fetchComplete();
                  return;
                }

                // Process posts - add only newer posts
                let addedCount = 0;
                const processStart = Date.now();
                for (const post of data) {
                  const postDate = parsePostDateFromSource(post, source, artist.artist);
                  
                  // Log date comparison for debugging
                  const dateFieldName = source.fields.createdAt || 'created_at';
                  const dateFieldValue = resolveField(post, dateFieldName);

                  // Stop if post is older than or equal to last download date
                  if (postDate && postDate <= lastDownloadDate) {
                    foundOlderPosts = true;
                    break;
                  }

                  allPosts.push(post);
                  addedCount++;
                }

                if (foundOlderPosts) {
                  fetchComplete();
                } else {
                  // Continue to next page
                  page++;
                  fetchPage();
                }
              } catch (error) {
                console.error(`❌ Parse error for ${artist.artist} page ${page}: ${error.message} (${Date.now() - pageStartTime}ms total)`);
                reject(new Error(`Parse error: ${error.message}`));
              }
            });

            proxyRes.on('error', (error) => {
              console.error(`❌ Response error for ${artist.artist}: ${error.message} (${Date.now() - pageStartTime}ms total)`);
              reject(error);
            });
          });

          proxyReq.on('error', (error) => {
            const errorMsg = error.message || error.code || 'Unknown error';
            console.error(`❌ Request error for ${artist.artist} page ${page}: ${errorMsg} (${Date.now() - pageStartTime}ms total)`);
            
            console.error(`❌ Request error for ${artist.artist}:`, errorMsg);
            reject(new Error(`Request failed: ${errorMsg}`));
          });

          proxyReq.end();
        } catch (error) {
          console.error(`❌ Error fetching Artist ${artist.artist}:`, `${error.message.includes("403") ? "FORBIDDEN - try updating \"" + source.name + "\" API credentials" : source.name + " - " + error.message}`);
          reject(error);
        }
      };

      fetchPage();
    });
  }

  // Helper function to fetch total post count for an artist from a source
  async function fetchArtistPostCount(artist, source, userId, apiKey) {
    return new Promise((resolve, reject) => {
      try {
        const countStartTime = Date.now();
        
        // Build count URL using source's countBasePath if available
        const apiBaseUrl = source.apiUrl || source.baseUrl;
        const countBasePath = source.api.countBasePath || source.api.basePath;
        let countUrl = `${apiBaseUrl}${countBasePath}`;
        
        // Add json parameter if supported
        if (source.api.jsonSupport && source.response.countParser === 'json') {
          countUrl += countUrl.includes('?') ? '&json=1' : '?json=1';
        }
        
        // Add limit=0 and page=0 for count endpoint (optimization)
        const limitParam = source.api.limitParam || 'limit';
        const pageParam = source.api.pageParam || 'pid';
        countUrl += countUrl.includes('?') ? `&${limitParam}=0&${pageParam}=0` : `?${limitParam}=0&${pageParam}=0`;
        
        // Add authentication if required and credentials are available
        if (source.auth.required && userId && apiKey) {
          const userIdKey = source.auth.userIdKey || 'user_id';
          const apiKeyKey = source.auth.apiKeyKey || 'api_key';
          countUrl += `&${userIdKey}=${encodeURIComponent(userId)}&${apiKeyKey}=${encodeURIComponent(apiKey)}`;
        }
        
        // Add tags (artist name)
        const tagsParam = source.api.tagsParam || 'tags';
        countUrl += `&${tagsParam}=${encodeURIComponent(artist)}`;
        
        const parsedUrl = new URL(countUrl);
        const protocol = parsedUrl.protocol === 'http:' ? http : https;
        
        let agent = null;
        try {
          agent = requireProxyAgent(parsedUrl.protocol === 'http:' ? 'http' : 'https');
        } catch (agentError) {
          agent = null;
        }

        const options = {
          hostname: parsedUrl.hostname,
          port: parsedUrl.port,
          path: parsedUrl.pathname + parsedUrl.search,
          method: 'GET',
          timeout: 10000,
          headers: {
            'User-Agent': source.userAgent || 'Mozilla/5.0'
          }
        };

        if (source.cookies) {
          options.headers['Cookie'] = source.cookies;
        }

        if (agent) {
          options.agent = agent;
        }

        const requestStartTime = Date.now();
        const proxyReq = protocol.request(options, (proxyRes) => {
          let responseBody = '';
          let bytesReceived = 0;

          proxyRes.on('data', chunk => {
            responseBody += chunk;
            bytesReceived += chunk.length;
          });

          proxyRes.on('end', () => {
            const countResponseTime = Date.now() - requestStartTime;
            try {
              if (proxyRes.statusCode >= 400) {
                console.log(`      ⚠️ Count request HTTP ${proxyRes.statusCode} (${countResponseTime}ms)`);
                resolve(null);
                return;
              }

              // Parse count based on source configuration
              const totalCount = parseArtistCountFromResponse(responseBody, source);

              resolve(totalCount);
            } catch (error) {
              resolve(null);
            }
          });

          proxyRes.on('error', (error) => {
            console.error(`      ❌ Count response error (${Date.now() - countStartTime}ms): ${error.message}`);
            resolve(null);
          });
        });

        proxyReq.on('error', (error) => {
          console.error(`      ❌ Count request error (${Date.now() - countStartTime}ms): ${error.message}`);
          resolve(null);
        });

        proxyReq.on('timeout', () => {
          console.warn(`      ⏱️ Count request timeout (${Date.now() - countStartTime}ms)`);
          proxyReq.destroy();
          resolve(null);
        });

        proxyReq.end();
      } catch (error) {
        console.error(`      ❌ Count build error: ${error.message}`);
        resolve(null);
      }
    });
  }

  // Helper function to parse count from response based on source configuration
  // Mirrors the frontend's parseCount function from booru-browser.js
  function parseArtistCountFromResponse(responseText, source) {
    // Helper: extract the largest number from any string
    function largestNumberIn(str) {
      const nums = String(str).match(/\d+/g);
      if (!nums || nums.length === 0) return null;
      return Math.max(...nums.map(n => parseInt(n, 10)));
    }

    try {
      const parserType = source.response.countParser;
      
      if (parserType === 'xmlDom') {
        // Parse XML using DOM-like approach with regex
        if (source.response.countPath) {
          const parts = source.response.countPath.split('/');
          let searchPattern = responseText;
          
          for (let i = 0; i < parts.length; i++) {
            const part = parts[i];
            if (part.startsWith('@')) {
              // It's an attribute - extract the value
              const attrName = part.substring(1);
              const attrPattern = new RegExp(`${attrName}="([^"]*)"`, 'i');
              const match = searchPattern.match(attrPattern);
              if (match && match[1]) {
                const num = parseInt(match[1], 10);
                if (!isNaN(num)) {
                  return num;
                }
              }
            } else {
              // It's an element - try to find it
              const elementPattern = new RegExp(`<${part}[^>]*>([^<]*)<\/${part}>`, 'i');
              const match = searchPattern.match(elementPattern);
              if (match) {
                searchPattern = match[0];
              }
            }
          }
        }
      } else if (parserType === 'xmlRegex') {
        // Parse XML using regex - try multiple patterns
        let countMatch = responseText.match(/<posts\s+count="(\d+)"/i);
        if (!countMatch) {
          countMatch = responseText.match(/count="(\d+)"/i);
        }
        if (!countMatch) {
          countMatch = responseText.match(/<count>(\d+)<\/count>/i);
        }
        if (countMatch && countMatch[1]) {
          return parseInt(countMatch[1], 10);
        }
      } else if (parserType === 'json') {
        // Parse JSON
        const data = JSON.parse(responseText);
        
        // Navigate countPath (e.g., "@attributes.count" or "data.count")
        if (source.response.countPath) {
          const parts = source.response.countPath.split('.');
          let value = data;
          
          for (const part of parts) {
            if (value && typeof value === 'object' && part in value) {
              value = value[part];
            } else {
              break;
            }
          }
          
          if (typeof value === 'number' || typeof value === 'string') {
            const num = parseInt(value, 10);
            if (!isNaN(num)) {
              return num;
            }
          }
        }
      }
    } catch (err) {
      // Silent fail, will use fallback
    }

    // Fallback: pull all numbers from the raw response and return the largest
    return largestNumberIn(responseText);
  }

  // Helper function to build artist fetch URL
  function buildArtistFetchUrl(source, artist, page, userId = '', apiKey = '') {
    const apiBaseUrl = source.apiUrl || source.baseUrl;
    let url = `${apiBaseUrl}${source.api.basePath}`;

    // Add json parameter if supported
    if (source.api.jsonSupport) {
      url += url.includes('?') ? '&json=1' : '?json=1';
    }

    // Add limit and page
    const limit = 100;
    const pageParam = source.api.pageParam || 'pid';
    const limitParam = source.api.limitParam || 'limit';
    url += url.includes('?') ? `&${limitParam}=${limit}&${pageParam}=${page}` : `?${limitParam}=${limit}&${pageParam}=${page}`;

    // Add tags (artist name)
    const tagsParam = source.api.tagsParam || 'tags';
    url += `&${tagsParam}=${encodeURIComponent(artist)}`;

    // Add authentication if required and credentials are available
    if (source.auth.required && userId && apiKey) {
      const userIdKey = source.auth.userIdKey || 'user_id';
      const apiKeyKey = source.auth.apiKeyKey || 'api_key';
      url += `&${userIdKey}=${encodeURIComponent(userId)}&${apiKeyKey}=${encodeURIComponent(apiKey)}`;
    }

    // Add fields parameter
    url += '&fields=tag_info';

    return url;
  }

  // Helper function to parse post date
  function parsePostDateFromSource(post, source, artistName = 'unknown') {
    const dateField = source.fields.createdAt || 'created_at';
    let dateValue = resolveField(post, dateField);

    if (!dateValue) {
      return null;
    }

    let dateType = source.fields.dateType || 'timestamp';
   
    // Auto-detect ISO dates even if dateType is wrong
    if (typeof dateValue === 'string' && dateValue.includes('T')) {
      dateType = 'iso';
    }

    let parsed;
    if (dateType === 'timestamp') {
      parsed = parseInt(dateValue) * 1000;
    } else if (dateType === 'iso') {
      parsed = new Date(dateValue).getTime();
    } else if (dateType === 'seconds-unix') {
      parsed = parseInt(dateValue) * 1000;
    } else {
      return null;
    }
    
    const result = !isNaN(parsed) ? parsed : null;
    return result;
  }
  
  // Get post count (must be before generic /api/db/posts/ route)
  if (req.method === 'GET' && req.url === '/api/db/posts/count') {
    try {
      const count = database.getDownloadedPostCount();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ count }));
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: error.message }));
    }
    return;
  }

  // Search posts (must be before generic /api/db/posts/ route)
  if (req.method === 'GET' && req.url.startsWith('/api/db/posts/search?')) {
    try {
      const urlParams = new URL(req.url, 'http://localhost').searchParams;
      const query = urlParams.get('q');
      const posts = database.searchDownloadedPosts(query || '');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(posts));
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: error.message }));
    }
    return;
  }

  // FTS5 Search posts (full-text search with filters)
  if (req.method === 'GET' && req.url.startsWith('/api/db/posts/search-fts?')) {
    try {
      const urlParams = new URL(req.url, 'http://localhost').searchParams;
      const query = urlParams.get('q') || '';
      
      const filters = {
        source: urlParams.get('source') || undefined,
        minRating: urlParams.get('minRating') ? parseInt(urlParams.get('minRating')) : undefined,
        limit: urlParams.get('limit') ? parseInt(urlParams.get('limit')) : 100,
        offset: urlParams.get('offset') ? parseInt(urlParams.get('offset')) : 0
      };
      
      const posts = database.searchDownloadedPostsWithFTS(query, filters);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(posts));
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: error.message }));
    }
    return;
  }

  // Get posts by artist (must be before generic /api/db/posts/ route)
  if (req.method === 'GET' && req.url.startsWith('/api/db/posts/artist/')) {
    try {
      const artist = decodeURIComponent(req.url.replace('/api/db/posts/artist/', ''));
      const posts = database.getDownloadedPostsByArtist(artist);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(posts));
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: error.message }));
    }
    return;
  }

  // Bulk import posts (must be before generic /api/db/posts/ route)
  if (req.method === 'POST' && req.url === '/api/db/posts/bulk') {
    let body = '';
    req.on('data', chunk => body += chunk.toString());
    req.on('end', () => {
      try {
        const posts = JSON.parse(body);
        const count = database.bulkImportPosts(posts);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, imported: count }));
      } catch (error) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: error.message }));
      }
    });
    return;
  }

  // Get all downloaded posts
  if (req.method === 'GET' && req.url === '/api/db/posts') {
    try {
      const posts = database.getAllDownloadedPosts();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(posts));
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: error.message }));
    }
    return;
  }

  // Get single downloaded post (generic route - must be after specific routes)
  if (req.method === 'GET' && req.url.startsWith('/api/db/posts/')) {
    try {
      const id = decodeURIComponent(req.url.replace('/api/db/posts/', ''));
      const post = database.getDownloadedPost(id);
      if (post) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(post));
      } else {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Post not found' }));
      }
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: error.message }));
    }
    return;
  }

  // Save downloaded post
  if (req.method === 'POST' && req.url === '/api/db/posts') {
    let body = '';
    req.on('data', chunk => body += chunk.toString());
    req.on('end', () => {
      try {
        const post = JSON.parse(body);
        database.saveDownloadedPost(post);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true }));
      } catch (error) {
        console.error('❌ POST /api/db/posts error:', error.message);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: error.message }));
      }
    });
    return;
  }

  // Delete downloaded post
  if (req.method === 'DELETE' && req.url.startsWith('/api/db/posts/')) {
    try {
      const id = decodeURIComponent(req.url.replace('/api/db/posts/', ''));
      database.removeDownloadedPost(id);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true }));
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: error.message }));
    }
    return;
  }

  // ============== Downloaded Artists API ==============

  // Get artist count (must be before generic /api/db/artists/ route)
  if (req.method === 'GET' && req.url === '/api/db/artists/count') {
    try {
      const count = database.getDownloadedArtistCount();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ count }));
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: error.message }));
    }
    return;
  }

  // Search artists (must be before generic /api/db/artists/ route)
  if (req.method === 'GET' && req.url.startsWith('/api/db/artists/search?')) {
    try {
      const queryString = req.url.replace('/api/db/artists/search?q=', '');
      const query = decodeURIComponent(queryString);
      const artists = database.searchDownloadedArtists(query);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(artists));
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: error.message }));
    }
    return;
  }

  // Get all artists
  // Get specific artist
  if (req.method === 'GET' && req.url.startsWith('/api/db/artists/')) {
    try {
      const artist = decodeURIComponent(req.url.replace('/api/db/artists/', ''));
      const result = database.getDownloadedArtist(artist);
      
      if (!result) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Artist not found' }));
        return;
      }
      
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(result));
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: error.message }));
    }
    return;
  }

  // Update artist loaded dates
  if (req.method === 'POST' && req.url === '/api/db/artists/loaded-dates') {
    let body = '';
    req.on('data', chunk => body += chunk.toString());
    req.on('end', () => {
      try {
        const { artists, createdAt } = JSON.parse(body);
        database.updateArtistLoadedDates(artists, createdAt);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true }));
      } catch (error) {
        console.error('POST /api/db/artists/loaded-dates error:', error.message);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: error.message }));
      }
    });
    return;
  }

  // Update artist existing_count (when a post is downloaded)
  if (req.method === 'POST' && req.url === '/api/db/artists/existing-count') {
    let body = '';
    req.on('data', chunk => body += chunk.toString());
    req.on('end', () => {
      try {
        const { artist, existingCount } = JSON.parse(body);
        database.updateArtistExistingCount(artist, existingCount);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true }));
      } catch (error) {
        console.error('POST /api/db/artists/existing-count error:', error.message);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: error.message }));
      }
    });
    return;
  }

  // Save tabs
  if (req.method === 'POST' && req.url === '/api/db/tabs') {
    let body = '';
    req.on('data', chunk => body += chunk.toString());
    req.on('end', () => {
      try {
        const { tabs, activeTabId, isViewingDownloadsGallery, isViewingScroller, isViewingHomepage, downloadsSearchText } = JSON.parse(body);
        database.saveTabs(tabs, activeTabId, isViewingDownloadsGallery, isViewingScroller, downloadsSearchText, isViewingHomepage);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true }));
      } catch (error) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: error.message }));
      }
    });
    return;
  }

  // Load tabs
  if (req.method === 'GET' && req.url === '/api/db/tabs') {
    try {
      const result = database.loadTabs();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(result));
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: error.message }));
    }
    return;
  }

  // Favorite tags - Get all favorites (must check this FIRST since it starts with /api/db/favorite-tags)
  if (req.method === 'GET' && req.url.startsWith('/api/db/favorite-tags-all')) {
    try {
      const favorites = database.getAllFavoriteTags();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ favorites }));
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: error.message }));
    }
    return;
  }

  // Favorite tags - Check if a tag is favorite
  if (req.method === 'GET' && req.url.startsWith('/api/db/favorite-tags')) {
    try {
      const url = new URL(req.url, 'http://localhost:3001');
      const query = url.searchParams.get('query');
      const source = url.searchParams.get('source');
      
      if (!query || !source) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'query and source parameters required' }));
        return;
      }
      
      const exists = database.isFavoriteTag(query, source);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ exists }));
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: error.message }));
    }
    return;
  }

  // Favorite tags - Add a new favorite tag
  if (req.method === 'POST' && req.url === '/api/db/favorite-tags') {
    let body = '';
    req.on('data', chunk => body += chunk.toString());
    req.on('end', () => {
      try {
        const { query, source } = JSON.parse(body);
        if (!query || !source) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'query and source are required' }));
          return;
        }
        
        const id = database.addFavoriteTag(query, source);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, id }));
      } catch (error) {
        console.error('❌ POST /api/db/favorite-tags error:', error.message);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: error.message }));
      }
    });
    return;
  }

  // Favorite tags - Remove a favorite tag
  if (req.method === 'DELETE' && req.url === '/api/db/favorite-tags') {
    let body = '';
    req.on('data', chunk => body += chunk.toString());
    req.on('end', () => {
      try {
        const { query, source } = JSON.parse(body);
        if (!query || !source) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'query and source are required' }));
          return;
        }
        
        database.removeFavoriteTag(query, source);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true }));
      } catch (error) {
        console.error('❌ DELETE /api/db/favorite-tags error:', error.message);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: error.message }));
      }
    });
    return;
  }

  // Save setting
  if (req.method === 'POST' && req.url === '/api/db/settings') {
    let body = '';
    req.on('data', chunk => body += chunk.toString());
    req.on('end', () => {
      try {
        const { key, value } = JSON.parse(body);
        database.saveSetting(key, value);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true }));
      } catch (error) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: error.message }));
      }
    });
    return;
  }

  // Load setting (but NOT homepage-data, which has its own endpoint)
  if (req.method === 'GET' && req.url.startsWith('/api/db/settings/') && !req.url.startsWith('/api/db/settings/homepage-data')) {
    try {
      const key = decodeURIComponent(req.url.replace('/api/db/settings/', ''));
      const value = database.loadSetting(key);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ value }));
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: error.message }));
    }
    return;
  }

  // ============== CSS PRESETS API ENDPOINTS ==============

  // Get active CSS presets (check before general GET)
  if (req.method === 'GET' && req.url === '/api/css-presets/active') {
    try {
      const presets = database.getActiveCSSPresets();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(presets));
    } catch (error) {
      console.error('❌ Error getting active CSS presets:', error.message);
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: error.message }));
    }
    return;
  }

  // Get all CSS presets
  if (req.method === 'GET' && req.url === '/api/css-presets') {
    try {
      const presets = database.getAllCSSPresets();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(presets));
    } catch (error) {
      console.error('❌ Error getting all CSS presets:', error.message);
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: error.message }));
    }
    return;
  }

  // Update CSS preset active status (check before general PUT)
  if (req.method === 'PUT' && req.url.match(/^\/api\/css-presets\/[^/]+\/active$/)) {
    let body = '';
    req.on('data', chunk => body += chunk.toString());
    req.on('end', () => {
      try {
        const presetId = req.url.split('/')[3];
        const { is_active } = JSON.parse(body);
        database.updateCSSPresetActiveStatus(presetId, is_active);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true }));
      } catch (error) {
        console.error('❌ Error updating CSS preset active status:', error.message);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: error.message }));
      }
    });
    return;
  }

  // Delete CSS preset
  if (req.method === 'DELETE' && req.url.match(/^\/api\/css-presets\/[^/]+$/)) {
    try {
      const presetId = req.url.split('/').pop();
      database.removeCSSPreset(presetId);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true }));
    } catch (error) {
      console.error('❌ Error deleting CSS preset:', error.message);
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: error.message }));
    }
    return;
  }

  // Update CSS preset (general PUT for ID only)
  if (req.method === 'PUT' && req.url.match(/^\/api\/css-presets\/[^/]+$/)) {
    let body = '';
    req.on('data', chunk => body += chunk.toString());
    req.on('end', () => {
      try {
        const presetId = req.url.split('/').pop();
        const { name, code } = JSON.parse(body);
        database.saveCSSPreset({ id: presetId, name, code });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true }));
      } catch (error) {
        console.error('❌ Error updating CSS preset:', error.message);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: error.message }));
      }
    });
    return;
  }

  // Create new CSS preset
  if (req.method === 'POST' && req.url === '/api/css-presets') {
    let body = '';
    req.on('data', chunk => body += chunk.toString());
    req.on('end', () => {
      try {
        const { name, code } = JSON.parse(body);
        if (!name) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Preset name is required' }));
          return;
        }
        const id = database.saveCSSPreset({ name, code });
        res.writeHead(201, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ id, name, code, is_active: false, created_at: Date.now() }));
      } catch (error) {
        console.error('❌ Error creating CSS preset:', error.message);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: error.message }));
      }
    });
    return;
  }

  // ============== END CSS PRESETS API ENDPOINTS ==============

  // ============== HOMEPAGE API ENDPOINTS ==============

  // Update homepage data (POST)
  if (req.method === 'POST' && req.url.startsWith('/api/db/settings/homepage-data')) {
    let body = '';
    req.on('data', chunk => body += chunk.toString());
    req.on('end', () => {
      try {
        const posts = JSON.parse(body);
        const postsArray = Array.isArray(posts) ? posts : (posts.posts || []);
        database.saveHomepageData(postsArray);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, postsCount: postsArray.length }));
      } catch (error) {
        console.error('❌ Error saving homepage data:', error.message);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: error.message }));
      }
    });
    return;
  }

  // Get homepage data (GET)
  if (req.method === 'GET' && req.url.startsWith('/api/db/settings/homepage-data')) {
    try {
      const posts = database.loadHomepageData();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(posts));
    } catch (error) {
      console.error('❌ Error loading homepage data:', error.message);
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: error.message }));
    }
    return;
  }

  // Remove posts from homepage up to and including downloaded post
  if (req.method === 'POST' && req.url === '/api/db/homepage/cleanup-until-post') {
    let body = '';
    req.on('data', chunk => body += chunk.toString());
    req.on('end', () => {
      try {
        const downloadedPost = JSON.parse(body);
        const result = database.removeHomepagePostsUntilDownloaded(downloadedPost);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(result));
      } catch (error) {
        console.error('❌ Error cleaning up homepage posts:', error.message);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: error.message }));
      }
    });
    return;
  }

  // Clear all homepage posts
  if (req.method === 'DELETE' && req.url === '/api/db/homepage') {
    try {
      database.saveHomepageData([]);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true }));
    } catch (error) {
      console.error('❌ Error clearing homepage table:', error.message);
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: error.message }));
    }
    return;
  }

  // ============== END HOMEPAGE API ENDPOINTS ==============

  // ============== END DATABASE API ENDPOINTS ==============

  // Proxy image downloads via GET (for img tags in booru gallery)
  if (req.method === 'GET' && (req.url.startsWith('/proxy-image?') || req.url === '/proxy-image')) {
    (async () => {
    try {
      const urlParams = new URL(req.url, 'http://localhost').searchParams;
      const imageUrl = urlParams.get('url');

      if (!imageUrl) {
        console.warn('GET IMAGE request URL: MISSING - Aborting!');
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Missing URL parameter' }));
        return;
      }

      await activeRequestJitter();

      const parsedUrl = new URL(imageUrl);
      const protocol = parsedUrl.protocol === 'http:' ? http : https;
      const agent = requireProxyAgent(parsedUrl.protocol === 'http:' ? 'http' : 'https');
      const proxyName = `${proxySettings.type} ${proxySettings.host}:${proxySettings.port}`;

      const headers = buildImageHeaders(parsedUrl.hostname);
      if (!headers.Host && !headers.host) {
        headers.Host = parsedUrl.host;
      }
      const options = {
        hostname: parsedUrl.hostname,
        port: parsedUrl.port || (parsedUrl.protocol === 'http:' ? 80 : 443),
        path: parsedUrl.pathname + parsedUrl.search,
        method: 'GET',
        headers
      };
      if (agent) {
        options.agent = agent;
      } else {
      }
      // Forward Range header so video seeking (HTTP 206 Partial Content) works
      if (req.headers['range']) {
        options.headers['Range'] = req.headers['range'];
      }
      // override UA/cookies if a matching source specifies them
      try {
        const sources = database.loadSetting('booru-sources') || [];
        const matching = sources.find(source => {
          try {
            const sUrl = new URL(source.baseUrl);
            return parsedUrl.hostname.includes(sUrl.hostname);
          } catch (e) {
            return false;
          }
        });
        if (matching?.userAgent) {
          options.headers['User-Agent'] = matching.userAgent;
        }
        if (matching?.cookies) {
          options.headers['Cookie'] = matching.cookies;
        }
      } catch (e) {
        console.warn('Error applying headers to image proxy request', e);
      }

      const proxyReq = protocol.request(options, (proxyRes) => {
        const contentType = proxyRes.headers['content-type'] || '';
        const isHtml = contentType.includes('text/html');

        // Treat any error status OR an HTML body (e.g. Cloudflare 200 challenge page) as an error
        if (proxyRes.statusCode >= 400 || isHtml) {
          let errorBody = '';
          proxyRes.on('data', chunk => errorBody += chunk);
          proxyRes.on('end', async () => {
            const isCfBlock = isHtml ||
              (errorBody.includes("Please enter the CAPTCHA to continue")) ||
              (errorBody.includes('Cloudflare') &&
              (errorBody.includes('blocked') || errorBody.includes('Attention Required') || errorBody.includes('cf-error')));

            if (isCfBlock) {
              // Fall back to Puppeteer to bypass TLS fingerprinting
              console.log('🖼️ Cloudflare block detected — retrying via Puppeteer:', parsedUrl.hostname);
              try {
                // Resolve matching source so Puppeteer can apply cookies/UA
                let matchingSource = null;
                try {
                  const sources = database.loadSetting('booru-sources') || [];
                  matchingSource = sources.find(s => {
                    try { return parsedUrl.hostname.includes(new URL(s.baseUrl).hostname); } catch { return false; }
                  }) || null;
                } catch { /* ignore */ }
                const { buffer, contentType } = await fetchImageViaPuppeteer(imageUrl, matchingSource);
                res.writeHead(200, {
                  'Content-Type': contentType,
                  'Content-Length': buffer.length,
                  'Access-Control-Allow-Origin': '*',
                  'Cache-Control': 'public, max-age=86400'
                });
                res.end(buffer);
              } catch (puppeteerErr) {
                console.error('🖼️ Puppeteer fallback also failed:', puppeteerErr.message);
                res.writeHead(403, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
                res.end(JSON.stringify({
                  error: 'Cloudflare blocked',
                  status: 403,
                  message: `Cloudflare is blocking ${parsedUrl.hostname} even via browser. Try adding site cookies in Settings → Booru Sources.`
                }));
              }
              return;
            }

            console.error('🖼️ Upstream image error', proxyRes.statusCode, errorBody.slice(0, 200));
            res.writeHead(proxyRes.statusCode, {
              'Content-Type': 'application/json',
              'Access-Control-Allow-Origin': '*'
            });
            res.end(JSON.stringify({
              error: 'Proxy image failed',
              status: proxyRes.statusCode,
              message: errorBody
            }));
          });
          return;
        }

        // Stream binary data directly for successful responses
        const headers = {
          'Content-Type': proxyRes.headers['content-type'] || 'image/jpeg',
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'public, max-age=86400'
        };
        // Only set Content-Length if it exists (some servers use chunked encoding)
        if (proxyRes.headers['content-length']) {
          headers['Content-Length'] = proxyRes.headers['content-length'];
        }
        // Forward range-related headers so the browser can seek in videos
        if (proxyRes.headers['accept-ranges']) {
          headers['Accept-Ranges'] = proxyRes.headers['accept-ranges'];
        }
        if (proxyRes.headers['content-range']) {
          headers['Content-Range'] = proxyRes.headers['content-range'];
        }
        res.writeHead(proxyRes.statusCode, headers);
        proxyRes.pipe(res);
      });

      proxyReq.on('error', async (error) => {
        // If direct request fails and proxy is disabled on HTTPS, try Puppeteer to bypass TLS fingerprinting
        if (!proxySettings.active && parsedUrl.protocol === 'https:') {
          console.log(`🖼️ Proxy disabled with HTTPS URL — using Puppeteer to bypass TLS fingerprinting: ${parsedUrl.hostname}`);
          try {
            let matchingSource = null;
            try {
              const sources = database.loadSetting('booru-sources') || [];
              matchingSource = sources.find(s => {
                try { return parsedUrl.hostname.includes(new URL(s.baseUrl).hostname); } catch { return false; }
              }) || null;
            } catch { /* ignore */ }
            const { buffer, contentType } = await fetchImageViaPuppeteer(imageUrl, matchingSource);
            res.writeHead(200, {
              'Content-Type': contentType,
              'Content-Length': buffer.length,
              'Access-Control-Allow-Origin': '*',
              'Cache-Control': 'public, max-age=86400'
            });
            res.end(buffer);
          } catch (puppeteerErr) {
            console.error(`🖼️ Puppeteer fetch failed for ${parsedUrl.hostname} : ${puppeteerErr.message}`);
            res.writeHead(502, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
            res.end(JSON.stringify({ 
              error: 'Image fetch failed', 
              message: `Direct fetch failed and Puppeteer bypass also failed: ${puppeteerErr.message}` 
            }));
          }
          return;
        }
        
        console.error('🖼️ Proxy image request error:', error);
        res.writeHead(502, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
        res.end(JSON.stringify({ error: 'Proxy image request failed', message: error.message }));
      });

      proxyReq.end();
    } catch (error) {
      console.error('🖼️ Proxy image endpoint error:', error);
      res.writeHead(400, { 'Content-Type': 'image/svg+xml' });
      res.end('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect fill="%23333"/></svg>');
    }
    })();
    return;
  }

  // Proxy image downloads through configured proxy (for Booru images)
  if (req.method === 'POST' && req.url === '/api/proxy-image') {
    let body = '';
    req.on('data', chunk => {
      body += chunk.toString();
    });

    req.on('end', async () => {
      try {
        const { url: imageUrl } = JSON.parse(body);

        await activeRequestJitter();

        const parsedUrl = new URL(imageUrl);
        const protocol = parsedUrl.protocol === 'http:' ? http : https;
        const agent = requireProxyAgent(parsedUrl.protocol === 'http:' ? 'http' : 'https');
        const proxyName = `${proxySettings.type} ${proxySettings.host}:${proxySettings.port}`;
        console.log(`📡 proxy-image proxy ${parsedUrl.hostname}${parsedUrl.pathname}${parsedUrl.search || ''} [${proxyName}]`);

        const options = {
          hostname: parsedUrl.hostname,
          port: parsedUrl.port || (parsedUrl.protocol === 'http:' ? 80 : 443),
          path: parsedUrl.pathname + parsedUrl.search,
          method: 'GET',
          headers: buildImageHeaders(parsedUrl.hostname)
        };
        // inject cookies/UA if configured for a matching source
        try {
          const sources = database.loadSetting('booru-sources') || [];
          const matching = sources.find(source => {
            try {
              const sUrl = new URL(source.baseUrl);
              return parsedUrl.hostname.includes(sUrl.hostname);
            } catch (e) {
              return false;
            }
          });
          if (matching?.userAgent) {
            options.headers['User-Agent'] = matching.userAgent;
          }
          if (matching?.cookies) {
            options.headers['Cookie'] = matching.cookies;
          }
        } catch (e) {
          console.warn('Error injecting cookies into image proxy request', e);
        }

        if (agent) {
          options.agent = agent;
        }

        const proxyReq = protocol.request(options, (proxyRes) => {
          // Stream binary data directly
          res.writeHead(proxyRes.statusCode, {
            'Content-Type': proxyRes.headers['content-type'] || 'image/jpeg',
            'Content-Length': proxyRes.headers['content-length'],
            'Access-Control-Allow-Origin': '*',
            'Cache-Control': 'public, max-age=86400'
          });
          proxyRes.pipe(res);
        });

        proxyReq.on('error', (error) => {
          res.writeHead(502, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Image proxy failed', message: error.message }));
        });

        proxyReq.end();
      } catch (error) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Invalid request', message: error.message }));
      }
    });
    return;
  }

  // Proxy external API requests through configured proxy (for Booru APIs)
  if (req.method === 'POST' && req.url === '/api/proxy-fetch') {
    let body = '';
    req.on('data', chunk => {
      body += chunk.toString();
    });

    req.on('end', async () => {
      try {
        const { url: fetchUrl, method = 'GET', headers = {}, body: fetchBody } = JSON.parse(body);

        await activeRequestJitter();
        
        // Debug: Log what headers were sent from client
        if (headers['Cookie'] || headers['cookie']) {
          const clientCookie = headers['Cookie'] || headers['cookie'];
          
          // Check for invalid chars
          const invalidChars = [];
          for (let i = 0; i < clientCookie.length; i++) {
            const code = clientCookie.charCodeAt(i);
            if (code < 32 || code > 127) {
              invalidChars.push({
                index: i,
                char: JSON.stringify(clientCookie[i]),
                code: code,
                hex: '0x' + code.toString(16).toUpperCase()
              });
            }
          }
          if (invalidChars.length > 0) {
            console.error(`[Cookie Debug] CLIENT SENT ${invalidChars.length} invalid character(s):`);
            invalidChars.forEach(c => {
              console.error(`  Position ${c.index}: char=${c.char}, code=${c.code} (${c.hex})`);
            });
          }
        }

        const parsedUrl = new URL(fetchUrl);
        const protocol = parsedUrl.protocol === 'http:' ? http : https;
        const agent = requireProxyAgent(parsedUrl.protocol === 'http:' ? 'http' : 'https');
        const proxyName = `${proxySettings.type} ${proxySettings.host}:${proxySettings.port}`;
        console.log('GET FETCH request URL:', fetchUrl);

        // if no cookie header provided and a source config matches this host, inject configured cookies
        try {
          const sources = database.loadSetting('booru-sources') || [];
          const matching = sources.find(source => {
            try {
              const sUrl = new URL(source.baseUrl);
              return parsedUrl.hostname.includes(sUrl.hostname);
            } catch (e) {
              return false;
            }
          });
          if (matching?.cookies && !headers['Cookie'] && !headers['cookie']) {
            // Log original cookie length and analyze for invalid characters
            console.log(`[Cookie Debug] Original cookie length: ${matching.cookies.length}`);
            
            // Find all invalid characters
            const invalidChars = [];
            for (let i = 0; i < matching.cookies.length; i++) {
              const char = matching.cookies[i];
              const code = matching.cookies.charCodeAt(i);
              
              // Check if character is invalid for HTTP headers (control chars, etc)
              if (code < 32 || code > 127) {
                invalidChars.push({
                  index: i,
                  char: JSON.stringify(char),
                  code: code,
                  hex: '0x' + code.toString(16).toUpperCase()
                });
              }
            }
            
            if (invalidChars.length > 0) {
              console.warn(`[Cookie Debug] Found ${invalidChars.length} invalid character(s):`);
              invalidChars.forEach(c => {
                console.warn(`  Position ${c.index}: char=${c.char}, code=${c.code} (${c.hex})`);
              });
            }
            
            // Sanitize cookie header: percent-encode non-ASCII and control characters
            let sanitizedCookies = matching.cookies
              .replace(/[\r\n]/g, '') // Remove newlines and carriage returns
              .replace(/[\x00-\x1F\x7F]/g, '') // Remove control characters
              .split('').map(char => {
                const code = char.charCodeAt(0);
                // Percent-encode non-ASCII characters (code > 127)
                if (code > 127) {
                  return Array.from(Buffer.from(char, 'utf8')).map(b => '%' + b.toString(16).toUpperCase()).join('');
                }
                return char;
              }).join('');
            
            if (sanitizedCookies !== matching.cookies) {
              console.warn(`[Cookie Debug] Sanitized - removed ${matching.cookies.length - sanitizedCookies.length} invalid character(s)`);
              console.log(`[Cookie Debug] Sanitized cookie length: ${sanitizedCookies.length}`);
            }
            
            headers['Cookie'] = sanitizedCookies;
          }
          if (matching?.userAgent && !headers['User-Agent'] && !headers['user-agent']) {
            headers['User-Agent'] = matching.userAgent;
          }
        } catch (e) {
          console.warn('Error injecting headers into proxy-fetch options', e);
        }

        if (!headers['User-Agent'] && !headers['user-agent']) {
          headers['User-Agent'] = getActiveUA();
        }

        const options = {
          hostname: parsedUrl.hostname,
          port: parsedUrl.port || (parsedUrl.protocol === 'http:' ? 80 : 443),
          path: parsedUrl.pathname + parsedUrl.search,
          method: method,
          headers: headers
        };

        if (!headers.Host && !headers.host) {
          options.headers.Host = parsedUrl.host;
        }

        if (agent) {
          options.agent = agent;
        }

        // Debug: Check Cookie header before sending
        if (headers['Cookie'] || headers['cookie']) {
          const cookieValue = headers['Cookie'] || headers['cookie'];
          
          const invalidChars = [];
          for (let i = 0; i < cookieValue.length; i++) {
            const char = cookieValue[i];
            const code = cookieValue.charCodeAt(i);
            
            // Check if character is invalid (non-ASCII or control char)
            if (code < 32 || code > 127) {
              invalidChars.push({
                index: i,
                char: JSON.stringify(char),
                code: code,
                hex: '0x' + code.toString(16).toUpperCase()
              });
            }
          }
          
          if (invalidChars.length > 0) {
            console.warn(`[Cookie Debug] Sanitizing ${invalidChars.length} invalid character(s) in Cookie header:`);
            invalidChars.forEach(c => {
              console.warn(`  Position ${c.index}: char=${c.char}, code=${c.code} (${c.hex})`);
            });
            
            // Sanitize: percent-encode non-ASCII and remove control characters
            const sanitized = cookieValue
              .replace(/[\r\n]/g, '') // Remove newlines
              .replace(/[\x00-\x1F\x7F]/g, '') // Remove control characters
              .split('').map(char => {
                const code = char.charCodeAt(0);
                if (code > 127) {
                  return Array.from(Buffer.from(char, 'utf8')).map(b => '%' + b.toString(16).toUpperCase()).join('');
                }
                return char;
              }).join('');
            
            if (headers['Cookie']) {
              headers['Cookie'] = sanitized;
            } else {
              headers['cookie'] = sanitized;
            }
          } else {
            console.log('[Cookie Debug] Cookie header appears valid');
          }
        }

        const proxyReq = protocol.request(options, async (proxyRes) => {
          const responseChunks = [];
          proxyRes.on('data', chunk => {
            responseChunks.push(chunk);
          });
          proxyRes.on('end', async () => {
            const responseBody = Buffer.concat(responseChunks);
            const responseBodyStr = responseBody.toString();
            
            // Detect Cloudflare challenge (403 + specific HTML markers)
            const isCloudflareChallenge = proxyRes.statusCode === 403 && 
              (responseBodyStr.includes('<title>Just a moment...</title>') ||
               responseBodyStr.includes('<span id="challenge-error-text">') ||
               responseBodyStr.includes('enable JavaScript and cookies'));
            
            if (isCloudflareChallenge) {
              console.log(`☁️ Cloudflare challenge detected on ${fetchUrl}, retrying with Puppeteer...`);
              try {
                const puppeteer = require('puppeteer');
                const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });
                const page = await browser.newPage();
                
                // Set cookies if provided
                if (headers['Cookie'] || headers['cookie']) {
                  const cookieStr = headers['Cookie'] || headers['cookie'];
                  const cookieArray = cookieStr.split(';').map(c => {
                    const [name, value] = c.trim().split('=');
                    return { name: name.trim(), value: (value || '').trim(), url: fetchUrl };
                  }).filter(c => c.name && c.value);
                  if (cookieArray.length > 0) {
                    await page.setCookie(...cookieArray);
                  }
                }
                
                // Set User-Agent
                await page.setUserAgent(headers['User-Agent'] || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36');
                
                // Navigate and wait for Cloudflare to process
                await page.goto(fetchUrl, { waitUntil: 'networkidle2', timeout: 30000 });
                
                // Get response body
                let puppeteerBody = await page.content();
                await browser.close();

                // change puppeteerBody to everything between but excluding <body> and </body>
                const bodyMatch = puppeteerBody.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
                if (bodyMatch) {
                  puppeteerBody = bodyMatch[1];
                }

                // change puppeteerBody to everything between but excluding <pre> and </pre>
                const preMatch = puppeteerBody.match(/<pre[^>]*>([\s\S]*?)<\/pre>/i);
                if (preMatch) {
                  puppeteerBody = preMatch[1];
                }
                
                console.log(`✓ Cloudflare bypass successful, returning response`);
                const responseHeaders = {
                  'Content-Type': 'text/html; charset=utf-8',
                  'Access-Control-Allow-Origin': '*'
                };
                res.writeHead(200, responseHeaders);
                res.end(puppeteerBody);
                return;
              } catch (puppeteerError) {
                console.error(`❌ Puppeteer Cloudflare bypass failed: ${puppeteerError.message}`);
                // Fall through to normal error response
              }
            }
            
            const responseHeaders = {
              'Content-Type': proxyRes.headers['content-type'] || 'application/json',
              'Access-Control-Allow-Origin': '*',
              'Access-Control-Expose-Headers': 'X-Proxy-Content-Length'
            };
            if (proxyRes.headers['content-length']) {
              responseHeaders['X-Proxy-Content-Length'] = proxyRes.headers['content-length'];
            }
            if (proxyRes.statusCode == 400 || proxyRes.statusCode == 403 || proxyRes.statusCode == 404) {
              console.log('Proxy fetch response error:', proxyRes.statusCode);
              console.log('Response body:', responseBodyStr.slice(0, 5000));
            }
            res.writeHead(proxyRes.statusCode, responseHeaders);
            res.end(responseBody);
          });
        });

        proxyReq.on('error', (error) => {
          console.log('Proxy fetch error:', error);
          res.writeHead(502, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Proxy fetch failed', message: error.message }));
        });

        if (fetchBody) {
          proxyReq.write(fetchBody);
        }
        proxyReq.end();
      } catch (error) {
        console.error('[Cookie Debug] Error:', error);
        console.log('Proxy fetch request error:', error);
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Invalid request', message: error.message }));
      }
    });
    return;
  }

  // Backend artist tag lookup for booru sources
  if (req.method === 'POST' && req.url === '/api/booru/artist-tags') {
    let body = '';
    req.on('data', chunk => {
      body += chunk.toString();
    });

    req.on('end', async () => {
      try {
        const { sourceId, tags, userId, apiKey } = JSON.parse(body);
        if (!sourceId || !tags) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'sourceId and tags are required' }));
          return;
        }

        const sources = database.loadSetting('booru-sources') || [];
        const sourceConfig = sources.find(source => source.id === sourceId);
        if (!sourceConfig) {
          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: `Source not found: ${sourceId}` }));
          return;
        }

        if (!sourceConfig.artist?.tagApiUrl) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Artist tag API not configured for this source' }));
          return;
        }

        let tagList = [];
        if (Array.isArray(tags)) {
          tagList = tags.filter(t => typeof t === 'string' && t.trim().length > 0);
        } else if (typeof tags === 'string' && tags.trim().length > 0) {
          tagList = tags.trim().split(/\s+/).filter(t => t.length > 0);
        }

        if (tagList.length === 0) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'No tags provided for artist lookup' }));
          return;
        }

        const tagSeparator = sourceConfig.artist.tagSeparator || ' ';
        const encodedTags = encodeURIComponent(tagList.join(tagSeparator)).replace(/%2C/gi, ',');
        let apiUrl = sourceConfig.artist.tagApiUrl;
        if (apiUrl.includes('{tags}')) {
          apiUrl = apiUrl.replace('{tags}', encodedTags);
        } else {
          apiUrl += apiUrl.includes('?') ? `&names=${encodedTags}` : `?names=${encodedTags}`;
        }

        if (!/^https?:\/\//i.test(apiUrl)) {
          const apiBase = sourceConfig.apiUrl || sourceConfig.baseUrl;
          apiUrl = `${apiBase.replace(/\/$/, '')}/${apiUrl.replace(/^\//, '')}`;
        }

        const resolvedUserId = userId || sourceConfig.auth?.userId || '';
        const resolvedApiKey = apiKey || sourceConfig.auth?.apiKey || '';
        if (sourceConfig.auth?.required) {
          if (!resolvedUserId || !resolvedApiKey) {
            res.writeHead(401, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'API credentials required for this source' }));
            return;
          }
          if (sourceConfig.auth.userIdKey && !new RegExp(`[?&]${sourceConfig.auth.userIdKey}=`).test(apiUrl)) {
            apiUrl += apiUrl.includes('?') ? `&${sourceConfig.auth.userIdKey}=${encodeURIComponent(resolvedUserId)}` : `?${sourceConfig.auth.userIdKey}=${encodeURIComponent(resolvedUserId)}`;
          }
          if (sourceConfig.auth.apiKeyKey && !new RegExp(`[?&]${sourceConfig.auth.apiKeyKey}=`).test(apiUrl)) {
            apiUrl += apiUrl.includes('?') ? `&${sourceConfig.auth.apiKeyKey}=${encodeURIComponent(resolvedApiKey)}` : `?${sourceConfig.auth.apiKeyKey}=${encodeURIComponent(resolvedApiKey)}`;
          }
        }

        if (sourceConfig.safeMode?.required && sourceConfig.safeMode.url) {
          await new Promise((resolve, reject) => {
            const safeModeUrl = new URL(sourceConfig.safeMode.url);
            const protocol = safeModeUrl.protocol === 'http:' ? http : https;
            const agent = requireProxyAgent(safeModeUrl.protocol === 'http:' ? 'http' : 'https');
            const options = {
              hostname: safeModeUrl.hostname,
              port: safeModeUrl.port || (safeModeUrl.protocol === 'http:' ? 80 : 443),
              path: safeModeUrl.pathname + safeModeUrl.search,
              method: 'GET',
              headers: {
                'User-Agent': sourceConfig.userAgent || getActiveUA(),
                'Host': safeModeUrl.host
              },
              agent
            };
            const safeReq = protocol.request(options, safeRes => {
              safeRes.on('data', () => {});
              safeRes.on('end', resolve);
            });
            safeReq.on('error', reject);
            safeReq.end();
          });
        }

        const parsedUrl = new URL(apiUrl);
        const protocol = parsedUrl.protocol === 'http:' ? http : https;
        const agent = requireProxyAgent(parsedUrl.protocol === 'http:' ? 'http' : 'https');
        const headers = {
          'User-Agent': sourceConfig.userAgent || getActiveUA(),
          'Host': parsedUrl.host
        };
        if (sourceConfig.cookies) {
          headers['Cookie'] = sourceConfig.cookies;
        }

        const options = {
          hostname: parsedUrl.hostname,
          port: parsedUrl.port || (parsedUrl.protocol === 'http:' ? 80 : 443),
          path: parsedUrl.pathname + parsedUrl.search,
          method: 'GET',
          headers,
          agent
        };

        const proxyReq = protocol.request(options, (proxyRes) => {
          const responseChunks = [];
          proxyRes.on('data', chunk => responseChunks.push(chunk));
          proxyRes.on('end', () => {
            const responseBody = Buffer.concat(responseChunks).toString('utf8');
            if (proxyRes.statusCode < 200 || proxyRes.statusCode >= 300) {
              res.writeHead(proxyRes.statusCode, {
                'Content-Type': 'application/json',
                'Access-Control-Allow-Origin': '*'
              });
              res.end(JSON.stringify({ error: 'Artist tag API request failed', message: responseBody }));
              return;
            }

            let parsed;
            try {
              parsed = JSON.parse(responseBody);
            } catch (error) {
              res.writeHead(502, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ error: 'Invalid JSON from artist tag API', message: error.message }));
              return;
            }

            const tagObjects = parsed.tag ?? parsed.tags ?? parsed;
            const normalizeArray = (value) => {
              if (Array.isArray(value)) return value;
              if (value && typeof value === 'object') return [value];
              return [];
            };

            const items = normalizeArray(tagObjects);
            const fieldPath = sourceConfig.artist.tagTypeKeyPath || 'type';
            const artistTypeValues = String(sourceConfig.artist.artistTypeValue || '1').split(',').map(v => v.trim()).filter(v => v.length > 0);
            const artists = [];

            const resolvePath = (obj, path) => {
              if (!obj || typeof path !== 'string' || path.trim() === '') return undefined;
              const parts = path.replace(/\[(\d+)\]/g, '.$1').split('.');
              let current = obj;
              for (const part of parts) {
                if (!current || typeof current !== 'object') return undefined;
                current = current[part];
              }
              return current;
            };

            for (const tagItem of items) {
              const rawType = resolvePath(tagItem, fieldPath);
              const typeValue = rawType != null ? String(rawType) : '';
              if (artistTypeValues.includes(typeValue)) {
                const artistName = String(tagItem.name ?? tagItem.tag ?? '').trim();
                if (artistName.length > 0) {
                  artists.push(artistName);
                }
              }
            }

            res.writeHead(200, {
              'Content-Type': 'application/json',
              'Access-Control-Allow-Origin': '*'
            });
            res.end(JSON.stringify({ artists }));
          });
        });

        proxyReq.on('error', (error) => {
          res.writeHead(502, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Artist tag lookup failed', message: error.message }));
        });

        proxyReq.end();
      } catch (error) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Invalid artist lookup request', message: error.message }));
      }
    });
    return;
  }

  // HTML Scraper endpoint - scrape pages and extract data
  if (req.method === 'POST' && req.url === '/api/scraper/fetch-page') {
    let body = '';
    req.on('data', chunk => {
      body += chunk.toString();
    });

    req.on('end', async () => {
      try {
        const { url: unParsedPageUrl, html: providedHtml, selectors, method } = JSON.parse(body);
        const pageUrl = unParsedPageUrl ? decodeURIComponent(unParsedPageUrl) : null;
        
        if (!selectors) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'selectors is required' }));
          return;
        }

        // Use provided HTML or fetch from URL
        let html = providedHtml;
        if (!html && pageUrl) {
          try {
            console.log(`Fetching page for scraping: ${pageUrl} [method: ${method || 'GET'}]`);
            // Try simple fetch first for performance
            const response = await proxyFetchViaHttp(pageUrl);
            html = await response.text();
          } catch (error) {
            console.warn('Simple fetch failed, trying Puppeteer:', error.message);
            // Fallback to Puppeteer if simple fetch fails (JS-heavy pages)
            if (browser) {
              try {
                const page = await browser.newPage();
                await page.goto(pageUrl, { waitUntil: 'networkidle2', timeout: 30000 });
                html = await page.content();
                await page.close();
              } catch (puppeteerError) {
                res.writeHead(500, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'Failed to fetch page', message: puppeteerError.message }));
                return;
              }
            }
          }
        }

        if (!html) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'No HTML content to parse' }));
          return;
        }

        // Parse HTML using cheerio
        const $ = cheerio.load(html);
        const results = scrapePageWithSelectors($, selectors);

        res.writeHead(200, {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*'
        });
        res.end(JSON.stringify({ success: true, data: results }));
      } catch (error) {
        console.error('Scraper error:', error);
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Scraper error', message: error.message }));
      }
    });
    return;
  }

  // Stable Diffusion API proxy disabled
  if (req.url.startsWith('/api/sd/')) {
    res.writeHead(404, {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*'
    });
    res.end(JSON.stringify({
      error: 'Stable Diffusion support is disabled',
      message: 'The Stable Diffusion API proxy is disabled in this build.'
    }));
    return;
  }

  /*
  const sdPath = req.url.replace('/api/sd', '');
  const options = {
    hostname: '127.0.0.1',
    port: 7860,
    path: sdPath,
    method: req.method,
    headers: {
      'Content-Type': 'application/json'
    }
  };

  const proxyReq = http.request(options, (proxyRes) => {
    res.writeHead(proxyRes.statusCode, {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*'
    });
    proxyRes.pipe(res);
  });

  proxyReq.on('error', (error) => {
    res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Failed to connect to Stable Diffusion API', message: error.message }));
  });

  if (req.method === 'POST') {
    req.pipe(proxyReq);
  } else {
    proxyReq.end();
  }
  return;
  */

  if (req.method === 'POST' && req.url === '/save-image') {
    let body = '';
    req.on('data', chunk => {
      body += chunk.toString();
    });

    req.on('end', () => {
      try {
        const { image, filename } = JSON.parse(body);
        const base64Data = image.replace(/^data:image\/png;base64,/, '');
        const filepath = path.join(OUTPUT_DIR, filename);
        
        fs.writeFileSync(filepath, base64Data, 'base64');
        
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, filepath: filename }));
      } catch (error) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: error.message }));
      }
    });
  } else if (req.method === 'POST' && req.url === '/save-session') {
    let body = '';
    req.on('data', chunk => {
      body += chunk.toString();
    });

    req.on('end', () => {
      try {
        const sessionData = JSON.parse(body);
        database.saveSession(sessionData);
        // update server-side blacklist tags so recommendation endpoint uses the same list
        if (sessionData.blacklistTags && Array.isArray(sessionData.blacklistTags)) {
          blacklistTags = sessionData.blacklistTags.slice();
        }
        
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true }));
      } catch (error) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: error.message }));
      }
    });
  } else if (req.method === 'GET' && req.url === '/load-session') {
    try {
      const sessionData = database.loadSession();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(sessionData));
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, error: error.message }));
    }
  } else if (req.method === 'GET' && req.url === '/get-checkpoints') {
    try {
      const checkpointPath = 'temp sd Path for checkpoints';
      if (fs.existsSync(checkpointPath)) {
        const files = fs.readdirSync(checkpointPath)
          .filter(file => file.endsWith('.safetensors') || file.endsWith('.ckpt'))
          .sort();
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(files));
      } else {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(['sd_xl_base_1.0.safetensors', 'v1-5-pruned-emaonly.safetensors']));
      }
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify([]));
    }
  } else if (req.method === 'GET' && req.url === '/list-configs') {
    try {
      const files = fs.readdirSync(CONFIGS_DIR)
        .filter(file => file.endsWith('.json'))
        .sort();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(files));
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, error: error.message }));
    }
  } else if (req.method === 'GET' && req.url.startsWith('/load-config/')) {
    const filename = decodeURIComponent(req.url.split('/load-config/')[1]);
    const filepath = path.join(CONFIGS_DIR, filename);
    
    fsPromises.readFile(filepath, 'utf8')
      .then((content) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(content);
      })
      .catch((error) => {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: error.message }));
      });
  } else if (req.method === 'POST' && req.url === '/save-config') {
    let body = '';
    req.on('data', chunk => {
      body += chunk.toString();
    });

    req.on('end', () => {
      try {
        const { filename, content } = JSON.parse(body);
        const filepath = path.join(CONFIGS_DIR, filename);
        fs.writeFileSync(filepath, content, 'utf8');
        
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true }));
      } catch (error) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: error.message }));
      }
    });
  } else if (req.method === 'DELETE' && req.url.startsWith('/delete-config/')) {
    const filename = decodeURIComponent(req.url.split('/delete-config/')[1]);
    const filepath = path.join(CONFIGS_DIR, filename);
    
    fsPromises.unlink(filepath)
      .then(() => {
        // Force Windows to sync filesystem
        return new Promise(resolve => setTimeout(resolve, 50));
      })
      .then(() => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true }));
      })
      .catch((error) => {
        if (error.code === 'ENOENT') {
          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ success: false, error: 'File not found' }));
        } else {
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ success: false, error: error.message }));
        }
      });
  } else if (req.method === 'GET' && req.url === '/check-sd-status') {
    // Stable Diffusion status checks are disabled
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*'
    });
    res.end(JSON.stringify({ ready: false, status: 'disabled' }));
  } else if (req.method === 'GET' && req.url.startsWith('/proxy-booru')) {
  /*
    // Check if Stable Diffusion is responding
    const sdHttp = require('http');
    const sdReq = sdHttp.get('http://localhost:7860', (sdRes) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ready: true, status: 'running' }));
    });
    
    sdReq.on('error', () => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ready: false, status: 'starting' }));
    });
    
    sdReq.setTimeout(1000);
  */
  } else if (req.method === 'GET' && req.url.startsWith('/proxy-booru')) {
    // Proxy booru API requests to avoid CORS
    
    const urlParams = new url.URL(req.url, `http://localhost:${PORT}`);
    const targetUrl = urlParams.searchParams.get('url');
    
    console.log('Target URL:', targetUrl);
    
    if (!targetUrl) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Missing url parameter' }));
      return;
    }
    
    // Check if this is an HTML page request (contains s=view) vs API request (contains json=1)
    const isHtmlPage = targetUrl.includes('s=view') && targetUrl.includes('page=post');
    
    // Always use Puppeteer to bypass CAPTCHA and Cloudflare blocks
    console.log('📄 Using Puppeteer to fetch:', targetUrl);

    // Use Puppeteer to bypass CAPTCHA and Cloudflare
    getBrowser().then(async (browser) => {
        const page = await browser.newPage();
        
        try {
          // Check if source requires safe mode based on configuration
          try {
            const sources = database.loadSetting('booru-sources') || [];
            const matchingSource = sources.find(source => {
              // Match by checking if targetUrl contains the source's baseUrl domain
              try {
                const sourceUrlObj = new url.URL(source.baseUrl);
                return targetUrl.includes(sourceUrlObj.hostname);
              } catch (e) {
                return false;
              }
            });

            
            
            if (matchingSource?.safeMode?.required) {
              console.log(`Safe mode required for ${matchingSource.name} - setting safe mode first`);
              await page.goto(matchingSource.safeMode.url, {
                waitUntil: 'networkidle0',
                timeout: 30000
              });
              // Use configured delay or default to 500ms
              const delay = matchingSource.safeMode.delay || 500;
              await new Promise(resolve => setTimeout(resolve, delay));
            }

            // set any configured cookies on the page before navigating to target
            if (matchingSource?.cookies) {
              try {
                const hostname = new URL(targetUrl).hostname;
                const pairs = matchingSource.cookies.split(';').map(c=>c.trim()).filter(Boolean);
                for (const pair of pairs) {
                  const [name, ...rest] = pair.split('=');
                  if (!name) continue;
                  const value = rest.join('=').trim();
                  await page.setCookie({ name: name.trim(), value: value, domain: hostname });
                }
              } catch (cookieErr) {
                console.warn('Failed to set cookies for proxy-booru page:', cookieErr);
              }
            }
            // set custom user-agent if provided
            if (matchingSource?.userAgent) {
              try {
                await page.setUserAgent(matchingSource.userAgent);
              } catch (uaErr) {
                console.warn('Failed to set userAgent for proxy-booru page:', uaErr);
              }
            }
          } catch (configErr) {
            console.warn('Could not load source config for safe mode:', configErr);
          }
          
          await page.goto(targetUrl, { 
            waitUntil: 'networkidle0',
            timeout: 30000
          });
          
          // Wait a bit for any dynamic content
          await new Promise(resolve => setTimeout(resolve, 100));
          
          const html = await page.content();
          
          await page.close();

          // Detect CAPTCHA pages and return an explicit JSON error so the client can show a toast
          const captchaPattern = /Please enter the CAPTCHA to continue/i;
          if (captchaPattern.test(html)) {
            console.log('Unexpected HTML response detected: ', html);
            res.writeHead(403, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
            res.end(JSON.stringify({ error: 'captcha', message: 'Blocked by CAPTCHA' }));
            return;
          }
          
          // For API requests (not HTML pages), try to extract JSON from the response
          if (!isHtmlPage) {
            try {
              // Look for JSON in the HTML response body (inside <body> or <pre> tags)
              const bodyMatch = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
              const content = bodyMatch ? bodyMatch[1].trim() : html;
              
              // Try to parse JSON - if successful, return as JSON
              const jsonData = JSON.parse(content);
              res.writeHead(200, { 
                'Content-Type': 'application/json',
                'Access-Control-Allow-Origin': '*'
              });
              res.end(JSON.stringify(jsonData));
              return;
            } catch (parseErr) {
              // If JSON parsing fails, fall through and return as HTML
              console.warn('Could not extract JSON from Puppeteer response, returning as HTML:', parseErr.message);
            }
          }
          
          res.writeHead(200, { 
            'Content-Type': 'text/html',
            'Access-Control-Allow-Origin': '*'
          });
          res.end(html);
        } catch (error) {
          console.error('Puppeteer error:', error.message);
          await page.close();
          res.writeHead(502, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Failed to fetch page', message: error.message }));
        }
      }).catch(error => {
        console.error('Browser error:', error.message);
        res.writeHead(502, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Failed to initialize browser', message: error.message }));
      });
  } else if (req.method === 'GET' && req.url.startsWith('/video-thumbnail')) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    const urlParams = new url.URL(req.url, `http://localhost:${PORT}`);
    const videoUrl = urlParams.searchParams.get('url');
    const isLocalDownloadedVideo = typeof videoUrl === 'string' && /\/serve-local-file\//i.test(videoUrl);

    if (!videoUrl) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Missing url parameter' }));
      return;
    }

    (async () => {
      const VIDEO_THUMBNAIL_TIMEOUT_MS = 3000;
      let page = null;
      let contentType = 'image/jpeg';
      let buffer = null;
      try {
        const browser = await getBrowser();
        page = await browser.newPage();
        page.setDefaultTimeout(VIDEO_THUMBNAIL_TIMEOUT_MS);
        await page.setViewport({ width: 1280, height: 720 });
        await page.setContent(`
          <!DOCTYPE html>
          <html>
            <head>
              <meta charset="utf-8" />
              <style>html,body{margin:0;padding:0;height:100%;background:#000;}video{width:100%;height:100%;object-fit:contain;}</style>
            </head>
            <body>
              <video id="video" muted playsinline crossorigin="anonymous"></video>
            </body>
          </html>
        `, { waitUntil: 'domcontentloaded' });

        await page.evaluate(() => {
          const video = document.getElementById('video');
          if (!video) return;
          video.pause();
          video.removeAttribute('src');
          video.load();
        });

        await page.evaluate((src) => {
          const video = document.getElementById('video');
          if (!video) return;
          video.src = src;
          video.muted = true;
          video.playsInline = true;
          video.crossOrigin = 'anonymous';
          video.load();
        }, videoUrl);

        const mediaState = await page.evaluate((timeoutMs) => {
          const video = document.getElementById('video');
          if (!video) return { status: 'no-video' };

          return new Promise((resolve) => {
            let settled = false;
            const finish = (status) => {
              if (settled) return;
              settled = true;
              resolve({
                status,
                readyState: video.readyState,
                duration: Number.isFinite(video.duration) ? video.duration : 0,
                currentTime: video.currentTime || 0,
                mediaErrorCode: video.error ? video.error.code : 0
              });
            };

            const timer = setTimeout(() => finish('timeout'), timeoutMs);

            const onLoaded = () => {
              clearTimeout(timer);
              finish('loaded');
            };
            const onError = () => {
              clearTimeout(timer);
              finish('error');
            };

            if (video.error) {
              clearTimeout(timer);
              finish('error');
              return;
            }
            if (video.readyState >= 2) {
              clearTimeout(timer);
              finish('loaded');
              return;
            }

            video.addEventListener('loadeddata', onLoaded, { once: true });
            video.addEventListener('error', onError, { once: true });
          });
        }, VIDEO_THUMBNAIL_TIMEOUT_MS);

        if (mediaState.status === 'error' && isLocalDownloadedVideo) {
          res.writeHead(422, {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*'
          });
          res.end(JSON.stringify({
            error: 'corrupted_downloaded_video',
            message: 'Downloaded video appears to be corrupted or unreadable',
            mediaErrorCode: mediaState.mediaErrorCode || 0
          }));
          return;
        }

        if (mediaState.status !== 'loaded') {
          console.warn('Video thumbnail generation did not fully load media in time; using fallback placeholder.', mediaState);
          buffer = FALLBACK_THUMBNAIL_PNG;
          contentType = 'image/png';
        }

        if (!buffer) {
          try {
            await page.evaluate(() => {
              const video = document.getElementById('video');
              if (!video || video.readyState < 2) return;
              const targetTime = Math.min(0.2, Math.max(0.05, (video.duration || 0.2) * 0.02));
              video.currentTime = targetTime;
            });
          } catch (seekErr) {
            console.warn('Video seek failed; continuing with best-effort thumbnail capture:', seekErr.message || seekErr);
          }
        }

        if (!buffer) {
          const videoHandle = await page.$('#video');
          if (videoHandle) {
            try {
              buffer = await videoHandle.screenshot({ type: 'jpeg', quality: 80 });
            } catch (screenshotError) {
              console.warn('Video element screenshot failed, falling back to page screenshot:', screenshotError.message || screenshotError);
            }
          }
        }

        if (!buffer) {
          try {
            buffer = await page.screenshot({ type: 'jpeg', quality: 75 });
          } catch (pageScreenshotError) {
            console.warn('Page screenshot fallback failed:', pageScreenshotError.message || pageScreenshotError);
          }
        }

        if (!buffer) {
          buffer = FALLBACK_THUMBNAIL_PNG;
          contentType = 'image/png';
        }

        res.writeHead(200, {
          'Content-Type': contentType,
          'Access-Control-Allow-Origin': '*'
        });
        res.end(buffer);
      } finally {
        if (page) {
          try {
            await page.close();
          } catch (closeError) {
            console.warn('Failed to close puppeteer page after thumbnail generation:', closeError.message || closeError);
          }
        }
      }
    })().catch((error) => {
      console.error('Video thumbnail generation error:', error.message || error);
      res.writeHead(500, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
      res.end(JSON.stringify({ error: 'Failed to generate video thumbnail', message: error.message || String(error) }));
    });
  } else if (req.method === 'POST' && req.url === '/set-download-folder') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    
    if (req.method === 'OPTIONS') {
      res.writeHead(200);
      res.end();
      return;
    }
    
    let body = '';
    req.on('data', chunk => body += chunk.toString());
    req.on('end', () => {
      try {
        const { folder } = JSON.parse(body);
        console.log('Setting download folder to:', folder);
        downloadFolder = folder;
        database.saveDownloadSettings({ downloadFolder: folder });
        console.log('Successfully saved download folder setting');
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, folder }));
      } catch (error) {
        console.error('Error setting download folder:', error);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: error.message }));
      }
    });
  } else if (req.method === 'GET' && req.url === '/get-download-folder') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ folder: downloadFolder }));
  } else if (req.method === 'POST' && req.url === '/api/generate-mosaic') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
      res.writeHead(200);
      res.end();
      return;
    }

    let body = '';
    req.on('data', chunk => body += chunk.toString());
    req.on('end', async () => {
      try {
        const {
          imageBase64,
          filename,
          cellWidth = 50,
          cellHeight = 50,
          columns = 100,
          rows = 100,
          gridSize = 250,
          requestId
        } = JSON.parse(body);

        console.log(`[API /api/generate-mosaic] Received POST: gridSize=${gridSize}, columns=${columns}, rows=${rows}`);

        if (!imageBase64) {
          throw new Error('Missing image data');
        }
        if (!downloadFolder) {
          throw new Error('Download folder not set');
        }

        const genId = requestId || `mosaic-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
        
        // Initialize progress tracking
        mosaicProgressMap.set(genId, {
          status: 'initializing',
          progress: 0,
          startTime: Date.now(),
          error: null
        });

        const outputWidth = Number(cellWidth) * Number(columns);
        const outputHeight = Number(cellHeight) * Number(rows);
        const maxPixels = 16_000_000;
        if (outputWidth * outputHeight > maxPixels) {
          throw new Error(`Requested mosaic is too large (${outputWidth}x${outputHeight} = ${outputWidth * outputHeight} pixels). Reduce columns, rows, or cell size to keep output under ${maxPixels.toLocaleString()} pixels.`);
        }

        // Send immediate response - client will poll for progress
        res.writeHead(202, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, requestId: genId, message: 'Mosaic generation started' }));

        // Run mosaic generation in a Worker thread to prevent UI freezing
        const { Worker } = require('worker_threads');
        const workerPath = __filename; // Use current file as worker
        const worker = new Worker(workerPath, {
          workerData: {
            taskId: genId,
            imageBase64,
            filename,
            cellWidth,
            cellHeight,
            columns,
            rows,
            gridSize,
            downloadFolder,
            mosaicFolder: MOSAIC_FOLDER,
            isWorker: true
          }
        });

        // Handle messages from worker
        worker.on('message', (message) => {
          const { taskId, type, progress, status, outputFilename, error, success } = message;
          
          if (!mosaicProgressMap.has(taskId)) {
            console.warn('Received message for unknown task:', taskId);
            return;
          }
          
          if (type === 'status' || type === 'progress') {
            mosaicProgressMap.get(taskId).progress = progress;
            mosaicProgressMap.get(taskId).status = status;
            console.log(`[MOSAIC ${taskId}] ${status} - ${progress}%`);
          } else if (type === 'complete' && success) {
            mosaicProgressMap.get(taskId).progress = 100;
            mosaicProgressMap.get(taskId).status = 'completed';
            mosaicProgressMap.get(taskId).filename = outputFilename;
            console.log(`[MOSAIC ${taskId}] completed with file: ${outputFilename}`);
          } else if (type === 'error') {
            mosaicProgressMap.get(taskId).status = 'error';
            mosaicProgressMap.get(taskId).error = error;
            console.error(`[MOSAIC ${taskId}] error: ${error}`);
          }
        });

        worker.on('error', (error) => {
          console.error('Worker error:', error);
          if (mosaicProgressMap.has(genId)) {
            mosaicProgressMap.get(genId).status = 'error';
            mosaicProgressMap.get(genId).error = error.message || String(error);
          }
          worker.terminate();
        });

        worker.on('exit', (code) => {
          if (code !== 0) {
            console.error(`Worker stopped with exit code ${code}`);
            if (mosaicProgressMap.has(genId) && mosaicProgressMap.get(genId).status !== 'completed') {
              mosaicProgressMap.get(genId).status = 'error';
              mosaicProgressMap.get(genId).error = `Worker exited with code ${code}`;
            }
          }
          worker.terminate();
        });
      } catch (error) {
        console.error('Mosaic generation request failed:', error);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: error.message || String(error) }));
      }
    });
  } else if (req.method === 'GET' && req.url.startsWith('/api/mosaic-progress')) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    try {
      const parsedUrl = new URL(req.url, 'http://localhost');
      const requestId = parsedUrl.searchParams.get('requestId');
      
      if (!requestId) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: 'Missing requestId' }));
        return;
      }
      
      const progress = mosaicProgressMap.get(requestId);
      if (!progress) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: 'Progress not found' }));
        return;
      }
      
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ 
        success: true, 
        progress: Math.round(progress.progress * 100) / 100,  // Preserve 2 decimal places, don't round to integer
        status: progress.status,
        error: progress.error,
        filename: progress.filename
      }));
    } catch (error) {
      console.error('Error retrieving mosaic progress:', error);
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, error: error.message || String(error) }));
    }
  } else if (req.method === 'GET' && req.url.startsWith('/api/list-files')) {
    try {
      const parsedUrl = new URL(req.url, 'http://localhost');
      const requestedPath = parsedUrl.searchParams.get('path') || '';
      const normalizedPath = path.normalize(requestedPath);
      if (path.isAbsolute(normalizedPath) || normalizedPath.startsWith('..')) {
        throw new Error('Invalid path parameter');
      }
      const srcDir = path.resolve(__dirname, '..');
      const targetDir = path.resolve(srcDir, normalizedPath);
      if (!targetDir.startsWith(srcDir)) {
        throw new Error('Invalid path parameter');
      }
      const files = fs.readdirSync(targetDir);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ files }));
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, error: error.message }));
    }
  } else if (req.method === 'GET' && req.url.startsWith('/download-progress')) {
    // Query download progress by taskId
    res.setHeader('Access-Control-Allow-Origin', '*');
    try {
      const taskId = req.url.replace('/download-progress', '').slice(1);
      if (!taskId) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: 'No taskId provided' }));
        return;
      }
      
      const progress = getDownloadProgress(taskId);
      if (!progress) {
        // Progress was cleared (likely already completed) - return completed status
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ 
          success: true,
          percentage: 100,
          bytesReceived: 0,
          totalBytes: 0,
          status: 'Completed'
        }));
        return;
      }
      
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ 
        success: true,
        percentage: isNaN(progress.percentage) ? 0 : progress.percentage,
        bytesReceived: progress.bytesReceived,
        totalBytes: progress.totalBytes,
        status: progress.status
      }));
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, error: error.message }));
    }
  } else if (req.method === 'POST' && req.url === '/download-booru-image') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    
    if (req.method === 'OPTIONS') {
      res.writeHead(200);
      res.end();
      return;
    }
    
    let body = '';
    req.on('data', chunk => body += chunk.toString());
    req.on('end', async () => {
      try {
        const payload = JSON.parse(body);
        
        const { imageUrl, filename, userAgent, cookies, taskId } = payload;
        const downloadHeaders = {};
        if (userAgent) downloadHeaders.userAgent = userAgent;
        if (cookies) downloadHeaders.cookies = cookies;
        
        if (!downloadFolder) {
          throw new Error('Download folder not set');
        }

        if (!fs.existsSync(downloadFolder)) {
          fs.mkdirSync(downloadFolder, { recursive: true });
        }

        const filepath = path.join(downloadFolder, filename);
        
        // Download with redirect support
        const downloadWithRedirects = (downloadUrl, redirectCount = 0) => {
          if (redirectCount > 5) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: false, error: 'Too many redirects' }));
            if (taskId) clearDownloadProgress(taskId);
            return;
          }
          
          const parsedUrl = new URL(downloadUrl);
          const protocol = parsedUrl.protocol === 'http:' ? http : https;
          const agent = requireProxyAgent(parsedUrl.protocol === 'http:' ? 'http' : 'https');
          const proxyName = `${proxySettings.type} ${proxySettings.host}:${proxySettings.port}`;
          
          const options = {
            hostname: parsedUrl.hostname,
            port: parsedUrl.port || (parsedUrl.protocol === 'http:' ? 80 : 443),
            path: parsedUrl.pathname + parsedUrl.search,
            method: 'GET',
            timeout: 60000,
            headers: buildImageHeaders(parsedUrl.hostname)
          };
          // apply overrides from client if provided
          if (downloadHeaders) {
            if (downloadHeaders.userAgent) {
              options.headers['User-Agent'] = downloadHeaders.userAgent;
            }
            if (downloadHeaders.cookies) {
              options.headers['Cookie'] = downloadHeaders.cookies;
            }
          }
          
          if (agent) options.agent = agent;
          
          const downloadReq = protocol.request(options, (response) => {
            // Handle redirects
            if (response.statusCode >= 300 && response.statusCode < 400 && response.headers.location) {
              const redirectUrl = new URL(response.headers.location, downloadUrl).href;
              response.resume();
              downloadWithRedirects(redirectUrl, redirectCount + 1);
              return;
            }
            
            // Check for successful response
            if (response.statusCode !== 200) {
              response.resume();
              res.writeHead(500, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ success: false, error: `HTTP ${response.statusCode}` }));
              if (taskId) clearDownloadProgress(taskId);
              return;
            }
            
            // Get total file size from Content-Length header
            let totalBytes = parseInt(response.headers['content-length']) || 0;
            let bytesReceived = 0;
            let estimatedTotal = totalBytes || null;
            
            console.log(`Starting download of ${filename} from ${downloadUrl} with total size: ${totalBytes} bytes`);
            
            // Track progress as data arrives
            response.on('data', (chunk) => {
              bytesReceived += chunk.length;
              
              if (taskId) {
                // If we have Content-Length, use it; otherwise stabilize the estimate once
                let reportedTotal = totalBytes;
                if (totalBytes === 0) {
                  // On first chunk, estimate total as 1.5x received and keep it stable
                  if (estimatedTotal === null) {
                    estimatedTotal = Math.max(bytesReceived * 1.5, 512 * 1024);
                  }
                  reportedTotal = estimatedTotal;
                }
                setDownloadProgress(taskId, bytesReceived, reportedTotal, 'Downloading');
              }
            });
            
            // Stream to file
            const fileStream = fs.createWriteStream(filepath);
            
            fileStream.on('error', (err) => {
              response.resume();
              if (fs.existsSync(filepath)) fs.unlinkSync(filepath);
              res.writeHead(500, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ success: false, error: err.message }));
              if (taskId) clearDownloadProgress(taskId);
            });
            
            response.pipe(fileStream);
            
            fileStream.on('finish', () => {
              trackDownload();
              // When complete, report actual bytes received as both received and total
              if (taskId) setDownloadProgress(taskId, bytesReceived, bytesReceived, 'Completed');
              res.writeHead(200, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ success: true, filepath: filename, taskId }));
              // Clean up progress after a short delay
              if (taskId) setTimeout(() => clearDownloadProgress(taskId), 5000);
            });
          });
          
          downloadReq.on('error', (err) => {
            if (fs.existsSync(filepath)) fs.unlinkSync(filepath);
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: false, error: err.message }));
            if (taskId) clearDownloadProgress(taskId);
          });
          
          downloadReq.on('timeout', () => {
            downloadReq.destroy();
            if (fs.existsSync(filepath)) fs.unlinkSync(filepath);
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: false, error: 'Request timeout' }));
            if (taskId) clearDownloadProgress(taskId);
          });
          
          downloadReq.end();
        };
        
        await activeRequestJitter();
        downloadWithRedirects(imageUrl);
      } catch (error) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: error.message }));
      }
    });
  } else if (req.method === 'POST' && req.url === '/download-from-blob') {
    // Handle binary blob uploads from cached HQ downloads
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Filename, X-TaskId');
    
    try {
      const filename = req.headers['x-filename'];
      const taskId = req.headers['x-taskid'];
      
      if (!downloadFolder) {
        throw new Error('Download folder not set');
      }

      if (!fs.existsSync(downloadFolder)) {
        fs.mkdirSync(downloadFolder, { recursive: true });
      }

      const filepath = path.join(downloadFolder, filename);
      const fileStream = fs.createWriteStream(filepath);
      
      let totalBytes = 0;
      
      // Track data arrival
      req.on('data', (chunk) => {
        totalBytes += chunk.length;
        if (taskId) {
          setDownloadProgress(taskId, totalBytes, totalBytes, 'Saving');
        }
      });
      
      // Pipe request body to file
      req.pipe(fileStream);
      
      // Handle completion
      fileStream.on('finish', () => {
        trackDownload();
        if (taskId) setDownloadProgress(taskId, totalBytes, totalBytes, 'Completed');
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, filepath: filename, taskId }));
        // Clean up progress after a short delay
        if (taskId) setTimeout(() => clearDownloadProgress(taskId), 5000);
      });
      
      // Handle errors
      fileStream.on('error', (err) => {
        if (fs.existsSync(filepath)) fs.unlinkSync(filepath);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: err.message }));
        if (taskId) clearDownloadProgress(taskId);
      });
      
      req.on('error', (err) => {
        fileStream.destroy();
        if (fs.existsSync(filepath)) fs.unlinkSync(filepath);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: err.message }));
        if (taskId) clearDownloadProgress(taskId);
      });
      
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, error: error.message }));
    }
  } else if (req.method === 'POST' && req.url === '/check-downloaded-images') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    
    if (req.method === 'OPTIONS') {
      res.writeHead(200);
      res.end();
      return;
    }
    
    let body = '';
    req.on('data', chunk => body += chunk.toString());
    req.on('end', () => {
      try {
        const { filenames = [], keys = [] } = JSON.parse(body);
        if (!downloadFolder || !fs.existsSync(downloadFolder)) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ downloaded: {}, keys: {} }));
          return;
        }
        const downloaded = {};
        filenames.forEach(filename => {
          downloaded[filename] = fs.existsSync(path.join(downloadFolder, filename));
        });

        // if keys provided, build normalized key map from existing files
        const keyResults = {};
        if (keys && keys.length > 0) {
          const files = fs.readdirSync(downloadFolder);
          const normalizeKey = (name) => {
            let base = name.replace(/\.[^/.]+$/, '');
            const m = base.match(/([0-9a-f]{8,})$/i);
            return m ? m[1] : base;
          };
          const existingKeys = files.map(f => normalizeKey(f));
          keys.forEach(k => {
            keyResults[k] = existingKeys.includes(k);
          });
        }

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ downloaded, keys: keyResults }));
      } catch (error) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: error.message }));
      }
    });
  } else if (req.method === 'POST' && req.url === '/delete-downloaded-image') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    
    if (req.method === 'OPTIONS') {
      res.writeHead(200);
      res.end();
      return;
    }
    
    let body = '';
    req.on('data', chunk => body += chunk.toString());
    req.on('end', () => {
      try {
        const { filename, id } = JSON.parse(body);
        if (!downloadFolder) throw new Error('Download folder not set');
        const filepath = path.join(downloadFolder, filename);
        if (fs.existsSync(filepath)) fs.unlinkSync(filepath);
        // if caller provided the post id, clear the database record too
        if (id && typeof database !== 'undefined' && database && typeof database.removeDownloadedPost === 'function') {
          try {
            database.removeDownloadedPost(id);
          } catch (dbErr) {
            console.warn('Failed to remove DB record during file delete', dbErr);
            // file deletion succeeded, but DB removal failed; inform client
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: false, error: dbErr.message || String(dbErr) }));
            return;
          }
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true }));
      } catch (error) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: error.message }));
      }
    });

  } else if (req.method === 'POST' && req.url === '/api/update-post-rating') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    
    if (req.method === 'OPTIONS') {
      res.writeHead(200);
      res.end();
      return;
    }
    
    let body = '';
    req.on('data', chunk => body += chunk.toString());
    req.on('end', () => {
      try {
        const { id, rating } = JSON.parse(body);
        if (!id) throw new Error('Post id is required');
        if (rating === undefined || rating === null) throw new Error('Rating is required');
        
        // Clamp rating between 0 and 5
        const clampedRating = Math.max(0, Math.min(5, parseInt(rating)));
        
        if (typeof database !== 'undefined' && database && typeof database.updatePostRating === 'function') {
          try {
            database.updatePostRating(id, clampedRating);
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: true, rating: clampedRating }));
          } catch (dbErr) {
            console.warn('Failed to update post rating in DB', dbErr);
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: false, error: dbErr.message || String(dbErr) }));
          }
        } else {
          throw new Error('Database module not available');
        }
      } catch (error) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: error.message }));
      }
    });

  } else if (req.method === 'GET' && req.url === '/api/download-folder-size') {
    // Get total size of download folder (returns bytes only)
    res.setHeader('Access-Control-Allow-Origin', '*');
    try {
      if (!downloadFolder || !fs.existsSync(downloadFolder)) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ bytes: 0 }));
        return;
      }

      // Recursively calculate folder size
      const calculateFolderSize = (folderPath) => {
        let totalBytes = 0;
        const files = fs.readdirSync(folderPath);
        files.forEach(file => {
          const filePath = path.join(folderPath, file);
          const stat = fs.statSync(filePath);
          if (stat.isDirectory()) {
            totalBytes += calculateFolderSize(filePath);
          } else {
            totalBytes += stat.size;
          }
        });
        return totalBytes;
      };

      const bytes = calculateFolderSize(downloadFolder);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ bytes }));
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ bytes: 0, error: error.message }));
    }
  } else if (req.method === 'GET' && req.url.startsWith('/serve-local-file/')) {
    // Serve files from the download folder
    res.setHeader('Access-Control-Allow-Origin', '*');
    const filename = decodeURIComponent(req.url.replace('/serve-local-file/', ''));
    
    if (!downloadFolder) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Download folder not set' }));
      return;
    }
    
    // Sanitize path to prevent directory traversal
    const safePath = path.normalize(filename).replace(/^([\/]+|\.\.([\/]|$))+/, '');
    const filepath = path.join(downloadFolder, safePath);
    if (!filepath.startsWith(downloadFolder + path.sep) && filepath !== downloadFolder) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Invalid file path' }));
      return;
    }
    
    if (!fs.existsSync(filepath)) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'File not found' }));
      return;
    }
    
    // Determine content type
    const ext = path.extname(filepath).toLowerCase();
    const contentTypes = {
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.gif': 'image/gif',
      '.webp': 'image/webp',
      '.mp4': 'video/mp4',
      '.webm': 'video/webm',
      '.mov': 'video/quicktime'
    };
    const contentType = contentTypes[ext] || 'application/octet-stream';
    
    try {
      const stat = fs.statSync(filepath);
      const totalSize = stat.size;
      const rangeHeader = req.headers.range;
      if (rangeHeader) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader);
        if (match) {
          const start = match[1] ? parseInt(match[1], 10) : 0;
          const end = match[2] ? parseInt(match[2], 10) : totalSize - 1;
          if (start > end || start >= totalSize || end >= totalSize) {
            res.writeHead(416, {
              'Content-Range': `bytes */${totalSize}`
            });
            res.end();
            return;
          }
          const chunkSize = end - start + 1;
          res.writeHead(206, {
            'Content-Type': contentType,
            'Content-Length': chunkSize,
            'Content-Range': `bytes ${start}-${end}/${totalSize}`,
            'Accept-Ranges': 'bytes',
            'Cache-Control': 'public, max-age=31536000'
          });
          fs.createReadStream(filepath, { start, end }).pipe(res);
          return;
        }
      }

      res.writeHead(200, {
        'Content-Type': contentType,
        'Content-Length': totalSize,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'public, max-age=31536000' // Cache for 1 year since files don't change
      });
      fs.createReadStream(filepath).pipe(res);
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: error.message }));
    }

  } else if (req.method === 'GET' && req.url.startsWith('/serve-mosaic-file/')) {
    // Serve files from the mosaic folder
    res.setHeader('Access-Control-Allow-Origin', '*');
    const filename = decodeURIComponent(req.url.replace('/serve-mosaic-file/', ''));
    
    // Sanitize path to prevent directory traversal
    const safePath = path.normalize(filename).replace(/^([\/]+|\.\.([\/]|$))+/, '');
    const filepath = path.join(MOSAIC_FOLDER, safePath);
    if (!filepath.startsWith(MOSAIC_FOLDER + path.sep) && filepath !== MOSAIC_FOLDER) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Invalid file path' }));
      return;
    }
    
    if (!fs.existsSync(filepath)) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'File not found' }));
      return;
    }
    
    // Determine content type
    const ext = path.extname(filepath).toLowerCase();
    const contentTypes = {
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.gif': 'image/gif',
      '.webp': 'image/webp'
    };
    const contentType = contentTypes[ext] || 'application/octet-stream';
    
    try {
      const stat = fs.statSync(filepath);
      res.writeHead(200, {
        'Content-Type': contentType,
        'Content-Length': stat.size,
        'Cache-Control': 'public, max-age=31536000'
      });
      fs.createReadStream(filepath).pipe(res);
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: error.message }));
    }

  } else if (req.method === 'GET' && req.url === '/list-downloaded-files') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      res.writeHead(200);
      res.end();
      return;
    }
    try {
      if (!downloadFolder || !fs.existsSync(downloadFolder)) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify([]));
        return;
      }
      const files = fs.readdirSync(downloadFolder)
        .filter(file => file.match(/\.(png|jpe?g|gif|webm|mp4)$/i))
        .sort();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(files));
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, error: error.message }));
    }
  } else if (req.method === 'GET' && req.url.startsWith('/load-tag-suggestions')) {
    try {
      const urlObj = new URL(req.url, `http://${req.headers.host}`);
      const source = urlObj.searchParams.get('source');
      const prefix = urlObj.searchParams.get('prefix') || '';
      const limit = parseInt(urlObj.searchParams.get('limit') || '10', 10);
      if (source) {
        // Query for a specific source and prefix
        const matches = database.queryTagSuggestions(source, prefix, limit);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(matches));
      } else {
        // No source param: return all suggestions (full dump)
        const suggestions = database.loadTagSuggestions();
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(suggestions));
      }
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, error: error.message }));
    }
  } else if (req.method === 'POST' && req.url === '/save-tag-suggestions') {
    let body = '';
    req.on('data', chunk => body += chunk.toString());
    req.on('end', () => {
      try {
        const suggestions = JSON.parse(body);
        database.saveTagSuggestions(suggestions);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true }));
      } catch (error) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: error.message }));
      }
    });
  } else if (req.method === 'GET' && req.url === '/api/downloaded-artists') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    try {
      const artists = database.getAllDownloadedArtists();
      
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(artists));
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, error: error.message }));
    }
  } else {
    res.writeHead(404);
    res.end();
  }
});

function ensureDirectoryExists(dirPath) {
  if (!dirPath) return;
  try {
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
    }
  } catch (error) {
    console.error('Failed to create download folder:', dirPath, error);
  }
}

// HTML Scraper helper functions
function scrapePageWithSelectors($, selectors) {
  const results = {
    posts: [],
    postDetailPageUrl: null,
    totalCount: null
  };

  const getAttr = ($node, attributeName) => {
    if (!$node || !$node.length) return null;
    const value = $node.attr(attributeName);
    return value && value.trim() ? value.trim() : null;
  };
  const extractTagText = ($el, extractionMode) => {
    if (!$el || !$el.length) return '';
    const raw = ($el.text() || '').trim();
    if (!raw) return '';
    if (extractionMode === 'innerText') {
      return raw;
    }
    if (extractionMode === 'textContent') {
      return raw.replace(/\s+/g, ' ');
    }
    return raw;
  };

  const getFullImageUrl = ($post, $image, selectors) => {
    const explicitSelector = selectors.fullImageUrlSelector || selectors.hqUrlSelector || selectors.highQualityUrlSelector;
    const textFilter = (selectors.fullImageUrlTextFilter || selectors.hqUrlTextFilter || selectors.highQualityUrlTextFilter || '').toLowerCase().trim();
    const urlSelectors = [];
    if (explicitSelector) {
      urlSelectors.push(explicitSelector);
    } else if (textFilter) {
      urlSelectors.push('a[href]');
    }
    if (selectors.imageUrlSelector) {
      urlSelectors.push(selectors.imageUrlSelector);
    }

    const candidates = [];
    for (const selector of urlSelectors) {
      const $matches = $post.find(selector);
      if ($matches && $matches.length) {
        $matches.each((i, el) => candidates.push($(el)));
      }
      if ($post.is(selector)) {
        candidates.push($post);
      }
    }

    const fallbackTextFilters = ['file only', 'download', 'original', 'full size'];
    const filtersToTry = textFilter ? [textFilter, ...fallbackTextFilters.filter(v => v !== textFilter)] : fallbackTextFilters;

    if (textFilter) {
      for (const filter of filtersToTry) {
        const matchingCandidate = candidates.find($candidate => {
          const candidateText = ($candidate.text() || '').trim().toLowerCase();
          return candidateText.includes(filter);
        });
        if (matchingCandidate) {
          const attrName = selectors.fullImageUrlAttribute || selectors.hqUrlAttribute || selectors.highQualityUrlAttribute || 'href';
          const value = getAttr(matchingCandidate, attrName);
          if (value) return value;
        }
      }
    }

    // If a specific HQ selector was not configured, try the file-only anchor generically
    if (!explicitSelector && textFilter) {
      const $fileOnlyLink = $post.find('a').filter((i, el) => {
        const text = ($(el).text() || '').trim().toLowerCase();
        return /file only|download|full size|original/i.test(text);
      }).first();
      if ($fileOnlyLink && $fileOnlyLink.length) {
        const href = getAttr($fileOnlyLink, 'href');
        if (href) return href;
      }
    }

    if (explicitSelector) {
      for (const $candidate of candidates) {
        const attrName = selectors.fullImageUrlAttribute || selectors.hqUrlAttribute || selectors.highQualityUrlAttribute || 'href';
        const value = getAttr($candidate, attrName);
        if (value) return value;
      }
    }

    return getAttr($image, selectors.imageUrlAttribute || 'src');
  };

  // If listPageSelector is provided, we're scraping the posts list page
  if (selectors.listPageSelector) {
    
    $(selectors.listPageSelector).each((index, element) => {
      const $post = $(element);
      
      // Get post detail link
      const $link = $post.find(selectors.postLinkSelector || 'a').first();
      const postUrl = $link.attr('href');
      
      // Get thumbnail image URL
      const $image = $post.find(selectors.imageUrlSelector || 'img').first();
      const imageUrl = getAttr($image, selectors.imageUrlAttribute || 'src') || getAttr($post, selectors.imageUrlAttribute || 'src');
      const fullImageUrl = getFullImageUrl($post, $image, selectors);
      
      if (postUrl && (imageUrl || fullImageUrl)) {
        const post = {
          url: postUrl,
          thumbnailUrl: imageUrl || fullImageUrl,
          imageUrl: fullImageUrl || imageUrl
        };
        
        // Extract thumbnail dimensions if specified
        if (selectors.thumbnailWidthAttribute || selectors.thumbnailHeightAttribute) {
          const width = getAttr($image, selectors.thumbnailWidthAttribute) || getAttr($post, selectors.thumbnailWidthAttribute);
          const height = getAttr($image, selectors.thumbnailHeightAttribute) || getAttr($post, selectors.thumbnailHeightAttribute);
          
          if (width && height) {
            const w = parseInt(width, 10);
            const h = parseInt(height, 10);
            if (w > 0 && h > 0) {
              post.thumbnailWidth = w;
              post.thumbnailHeight = h;
              post.aspectRatio = w / h;
            }
          }
        }
        
        // Extract initial tags from configured attribute and/or selector
        const collectedTags = [];
        const tagsAttribute = selectors.initialTagsAttribute || selectors.listTagsAttribute || selectors.tagsAttribute;
        if (tagsAttribute) {
          const tagsString = getAttr($post, tagsAttribute) || getAttr($image, tagsAttribute);
          if (tagsString) {
            collectedTags.push(...tagsString
              .split(/[\s,]+/)
              .map(tag => tag.trim().replace(/\s+/g, '_'))
              .filter(tag => tag.length > 0));
          }
        }
        const tagsSelector = selectors.initialTagsSelector || selectors.listTagsSelector;
        if (tagsSelector) {
          $post.find(tagsSelector).each((i, el) => {
            const extracted = extractTagText($(el), selectors.detailTagTextExtraction || 'text')
              .replace(/\s+/g, '_');
            if (extracted) {
              collectedTags.push(extracted);
            }
          });
        }
        if (collectedTags.length > 0) {
          post.initialTags = Array.from(new Set(collectedTags));
        }
        
        // Determine initial file type (image, gif, video)
        // Default to 'image'
        post.initialFileType = 'image';
        
        // Check for video indicator in image element attributes
        if (selectors.initialFileTypeAttribute && selectors.initialFileTypeAttributeValue) {
          const attrValue = getAttr($image, selectors.initialFileTypeAttribute) || getAttr($post, selectors.initialFileTypeAttribute);
          if (attrValue && attrValue.includes(selectors.initialFileTypeAttributeValue)) {
            post.initialFileType = 'video';
          }
        }
        
        // Check for GIF tag (only if not already detected as video)
        if (post.initialFileType !== 'video' && selectors.initialFileTypeGifTag && post.initialTags) {
          if (post.initialTags.includes(selectors.initialFileTypeGifTag)) {
            post.initialFileType = 'gif';
          }
        }
        
        results.posts.push(post);
      }
    });
  }
  
  // Extract pagination total count if selector provided
  if (selectors.paginationLastPageSelector && selectors.postsPerPage) {
    const $lastPageLink = $(selectors.paginationLastPageSelector).first();
    if ($lastPageLink && $lastPageLink.length > 0) {
      const href = $lastPageLink.attr('href');
      if (href) {
        const strategy = selectors.paginationStrategy || 'offset';
        if (strategy === 'path') {
          const pageMatch = href.match(/\/(\d+)(?:\/)?(?:[?#].*)?$/);
          if (pageMatch) {
            const lastPage = parseInt(pageMatch[1], 10);
            if (!Number.isNaN(lastPage) && lastPage > 0) {
              results.totalCount = (lastPage * selectors.postsPerPage) + "+";
            }
          }
        } else if (strategy === 'page-number') {
          const pageParam = selectors.paginationParam || 'page';
          const pageMatch = href.match(new RegExp(`[?&]${pageParam}=([0-9]+)`));
          if (pageMatch) {
            const lastPage = parseInt(pageMatch[1], 10);
            if (!Number.isNaN(lastPage) && lastPage > 0) {
              results.totalCount = (lastPage * selectors.postsPerPage) + "+";
            }
          }
        } else {
          // Offset style pagination (pid=0, pid=42...)
          const pidMatch = href.match(/pid=(\d+)/);
          if (pidMatch) {
            const lastPagePid = parseInt(pidMatch[1], 10);
            results.totalCount = lastPagePid + 1 + "+";
          }
        }
      }
    }
  }
  
  // If detailImageSelector is provided, we're scraping the post detail page
  if (selectors.detailImageSelector) {
    const $detailImage = $(selectors.detailImageSelector).first();
    let detailImageUrl = null;
    
    // Check if this is a video element
    if ($detailImage.prop('tagName')?.toLowerCase() === 'video') {
      
      // For video elements, look for source children
      // Prefer mp4, then webm, then any source
      const $sources = $detailImage.find('source');
      
      if ($sources.length > 0) {
        // Try to find mp4 first
        let $source = $sources.filter((i, el) => {
          const src = $(el).attr('src');
          return src && src.toLowerCase().includes('.mp4');
        }).first();
        
        // If no mp4, try webm
        if ($source.length === 0) {
          $source = $sources.filter((i, el) => {
            const src = $(el).attr('src');
            return src && src.toLowerCase().includes('.webm');
          }).first();
        }
        
        // If still nothing, take the first source
        if ($source.length === 0) {
          $source = $sources.first();
        }
        
        detailImageUrl = $source.attr('src');
      }
    } else {
      // Regular image element - get src attribute
      detailImageUrl = $detailImage.attr(selectors.detailImageAttribute || 'src');
    }
    
    results.detailImageUrl = detailImageUrl;
    
    // Extract file extension from URL if present
    if (detailImageUrl) {
      const match = detailImageUrl.match(/\.([a-z0-9]+)($|[?#])/i);
      results.fileExtension = match ? match[1].toLowerCase() : 'jpg';
    } else {
      console.warn(`[Scraper] No detail image URL found with selector: ${selectors.detailImageSelector}`);
    }
  }
  
  // Extract tags if selectors provided
  if (selectors.detailTagsSelector) {
    const results_tags = {
      general: [],
      artists: []
    };
    
    const $tagsContainer = $(selectors.detailTagsSelector).first();
    
    // Get general tags
    if (selectors.detailGeneralTagsSelector) {
      $tagsContainer.find(selectors.detailGeneralTagsSelector).each((i, el) => {
        const text = extractTagText($(el), selectors.detailTagTextExtraction || 'text').replace(/\s+/g, '_');
        if (text) results_tags.general.push(text);
      });
    }
    
    // Get artist tags - support multiple selectors (comma-separated or array)
    if (selectors.detailArtistTagsSelector) {
      
      const artistSelectors = Array.isArray(selectors.detailArtistTagsSelector)
        ? selectors.detailArtistTagsSelector
        : selectors.detailArtistTagsSelector.split(',').map(s => s.trim());
      
      for (const selector of artistSelectors) {
        const found = $tagsContainer.find(selector).length;
        
        $tagsContainer.find(selector).each((i, el) => {
          const text = extractTagText($(el), selectors.detailTagTextExtraction || 'text').replace(/\s+/g, '_');
          if (text && !results_tags.artists.includes(text)) {
            results_tags.artists.push(text);
          }
        });
      }
    }
    
    results.tags = results_tags;
  }
  
  // Extract upload date if available (look for "Posted at" text)
  try {
    const pageHtml = $.html();
    const dateMatch = pageHtml.match(/Posted\s+at\s+([A-Za-z]+,?\s+\d{1,2}\s+\d{4})/i);
    if (dateMatch) {
      // Parse date string like "Jun, 18 2026" or "Jun 18 2026"
      const dateStr = dateMatch[1].replace(/,/g, '');
      const parsedDate = new Date(dateStr);
      if (!isNaN(parsedDate.getTime())) {
        results.uploadDate = parsedDate.getTime(); // Store as timestamp
      }
    }
  } catch (err) {
    // Date parsing failed, ignore
  }
  
  return results;
}

// HTTP wrapper for fetching with proxy support
async function proxyFetchViaHttp(pageUrl) {
  return new Promise((resolve, reject) => {
    const parsedUrl = new URL(pageUrl);
    const isHttps = parsedUrl.protocol === 'https:';
    const httpModule = isHttps ? https : http;
    
    const requestOptions = {
      hostname: parsedUrl.hostname,
      port: parsedUrl.port,
      path: parsedUrl.pathname + parsedUrl.search,
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      },
      timeout: 30000
    };

    // Apply proxy if configured
    if (proxySettings.active && proxySettings.type && proxySettings.host) {
      if (proxySettings.type === 'HTTP' || proxySettings.type === 'HTTPS') {
        const ProxyAgent = proxySettings.type === 'HTTPS' ? HttpsProxyAgent : HttpProxyAgent;
        const proxyUrl = `http://${proxySettings.host}:${proxySettings.port}`;
        requestOptions.agent = new ProxyAgent(proxyUrl);
      } else if (proxySettings.type === 'SOCKS') {
        requestOptions.agent = new SocksProxyAgent(`socks5://${proxySettings.host}:${proxySettings.port}`);
      }
    }

    httpModule.get(requestOptions, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        resolve({
          text: () => Promise.resolve(data),
          ok: res.statusCode >= 200 && res.statusCode < 300,
          status: res.statusCode
        });
      });
    }).on('error', reject);
  });
}

// Initialize database and start server (main thread only)
if (!isWorkerMode) {
  (async () => {
    try {
    await database.initDatabase();
    
    // Load download folder setting from database, default to the app downloads folder when not set
    downloadFolder = database.loadDownloadSettings().downloadFolder || DEFAULT_DOWNLOAD_FOLDER;
    ensureDirectoryExists(downloadFolder);
    
    // Load proxy settings from database
    try {
      const savedProxy = database.loadSetting('proxySettings');
      if (savedProxy) {
        proxySettings = typeof savedProxy === 'string' ? JSON.parse(savedProxy) : savedProxy;
        console.log('Loaded proxy settings:', proxySettings.active ? `${proxySettings.type} ${proxySettings.host}:${proxySettings.port}` : 'disabled');
      }
    } catch (e) {
      console.warn('Could not load proxy settings:', e.message);
    }

    // Try to load existing blacklist tags from saved session in database
    try {
      const sess = database.loadSession();
      if (sess && Array.isArray(sess.blacklistTags)) {
        blacklistTags = sess.blacklistTags.slice();
      }
    } catch (e) {
      console.warn('Could not initialize server blacklist tags from session:', e.message);
    }

    // Initialize homepage setup
    try {
      database.initializeHomepageSetup();
    } catch (e) {
      console.warn('Could not initialize homepage setup:', e.message);
    }

    // Start 5-minute Tor circuit rotation timer if applicable
    resetTorRotateTimer();
    
    // Configure server for connection pooling and resource management
    // This prevents ERR_INSUFFICIENT_RESOURCES when handling multiple concurrent downloads
    server.maxConnections = 1000;
    server.keepAliveTimeout = 5000; // 5 seconds
    server.requestTimeout = 30000; // 30 seconds
    
    server.listen(PORT, () => {
      console.log(`Image save server running on http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error('Failed to initialize database:', error);
    process.exit(1);
  }
  })();
}

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('\nShutting down...');
  database.closeDatabase();
  process.exit(0);
});

process.on('SIGTERM', () => {
  console.log('\nShutting down...');
  database.closeDatabase();
  process.exit(0);
});

// Worker thread code - runs when this file is spawned as a Worker
if (isWorkerMode) {
  (async () => {
    try {
      const { taskId, imageBase64, filename, cellWidth, cellHeight, columns, rows, gridSize, downloadFolder, mosaicFolder } = workerData;
      
      let mosaicModule;
      try {
        mosaicModule = require('mosaic-node-generator');
      } catch (moduleErr) {
        parentPort.postMessage({
          taskId: taskId,
          type: 'error',
          error: `Failed to load mosaic-node-generator: ${moduleErr.message}`
        });
        process.exit(1);
      }
      
      const inputDir = path.join(mosaicFolder, 'mosaic-test-inputs');
      const outputsDir = path.join(mosaicFolder, 'outputs');
      const thumbsDir = path.join(mosaicFolder, `mosaic-thumbs-${Number(cellWidth)}x${Number(cellHeight)}`);
      const tilesDir = path.join(mosaicFolder, 'mosaic-tiles');

      // Verify mosaicFolder is valid (prevent creation in wrong location)
      if (!mosaicFolder || !path.isAbsolute(mosaicFolder)) {
        throw new Error('Invalid mosaicFolder path: ' + mosaicFolder);
      }

      if (!fs.existsSync(inputDir)) fs.mkdirSync(inputDir, { recursive: true });
      if (!fs.existsSync(outputsDir)) fs.mkdirSync(outputsDir, { recursive: true });
      if (!fs.existsSync(thumbsDir)) fs.mkdirSync(thumbsDir, { recursive: true });

      if (fs.existsSync(tilesDir)) {
        fs.rmSync(tilesDir, { recursive: true, force: true });
      }
      fs.mkdirSync(tilesDir, { recursive: true });

      // Clean up any outputs folders that might have been created in unexpected locations
      // This prevents accumulation of rogue outputs folders from mosaic library fallback behavior
      function cleanupRogueOutputs() {
        const rogueLocations = [
          path.join(process.cwd(), 'outputs'),
          path.join(__dirname, 'outputs'),
          path.join(path.dirname(__dirname), 'outputs')
        ];
        
        for (const loc of rogueLocations) {
          if (loc !== outputsDir && fs.existsSync(loc)) {
            try {
              fs.rmSync(loc, { recursive: true, force: true });
              console.error('[WORKER] Cleaned up rogue outputs folder at:', loc);
            } catch (err) {
              console.warn('[WORKER] Could not remove rogue outputs folder:', loc, err.message);
            }
          }
        }
      }

      parentPort.postMessage({ taskId, type: 'status', progress: 5, status: 'gathering_tiles' });

      const supportedExts = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp']);
      
      // Use withFileTypes to avoid extra stat() calls - much faster
      const downloadEntries = fs.readdirSync(downloadFolder, { withFileTypes: true });
      const supportedTiles = downloadEntries
        .filter(entry => entry.isFile() && supportedExts.has(path.extname(entry.name).toLowerCase()))
        .map(entry => entry.name);

      if (supportedTiles.length === 0) {
        throw new Error('No supported image tiles found in download folder');
      }

      // Use gridSize directly as maxTiles (user's desired tile count)
      // Cap at 1000 to avoid overwhelming the algorithm
      const maxTiles = Math.min(gridSize, 1000);
      
      console.log(`[Worker ${taskId}] Using gridSize ${gridSize} as maxTiles: ${maxTiles}. Available tiles: ${supportedTiles.length}`);
      
      let selectedTiles = supportedTiles;
      if (supportedTiles.length > maxTiles) {
        selectedTiles = supportedTiles.sort(() => 0.5 - Math.random()).slice(0, maxTiles);
      }

      // Link/copy tiles in parallel for faster I/O
      const linkPromises = selectedTiles.map(filenameEntry => {
        const sourcePath = path.join(downloadFolder, filenameEntry);
        const destPath = path.join(tilesDir, filenameEntry);
        
        return new Promise(resolve => {
          // Try link first (instant on same filesystem)
          fs.link(sourcePath, destPath, (linkErr) => {
            if (!linkErr) {
              resolve(true);
              return;
            }
            // Fall back to copy if link fails (different filesystem)
            fs.copyFile(sourcePath, destPath, (copyErr) => {
              if (copyErr) {
                console.warn('Failed to link or copy tile:', filenameEntry, copyErr.message || copyErr);
                resolve(false);
              } else {
                resolve(true);
              }
            });
          });
        });
      });

      // Wait for all links/copies to complete
      const linkResults = await Promise.allSettled(linkPromises);
      const tileCount = linkResults.filter(r => r.status === 'fulfilled' && r.value === true).length;

      if (tileCount === 0) {
        throw new Error('Failed to stage any tile images for mosaic generation');
      }

      parentPort.postMessage({ taskId, type: 'status', progress: 15, status: 'preparing_input' });

      const inputName = filename ? path.basename(filename) : `mosaic-input-${Date.now()}.png`;
      const inputPath = path.join(inputDir, inputName);
      let rawData = imageBase64;
      if (rawData.startsWith('data:')) {
        rawData = rawData.substring(rawData.indexOf(',') + 1);
      }
      const buffer = Buffer.from(rawData, 'base64');
      fs.writeFileSync(inputPath, buffer);

      let thumbsDirectoryFromRead = null;
      const thumbsFiles = fs.readdirSync(thumbsDir).filter(file => {
        const full = path.join(thumbsDir, file);
        return fs.statSync(full).isFile();
      });
      if (thumbsFiles.length > 0) {
        thumbsDirectoryFromRead = thumbsDir;
      }

      parentPort.postMessage({ taskId, type: 'status', progress: 15, status: 'generating' });

      // Force garbage collection before heavy generation to free memory
      if (global.gc) {
        global.gc();
      }

      const sourceJimp = await mosaicModule.JimpImage.read(inputPath);
      const sourceImage = new mosaicModule.JimpImage(sourceJimp);
      const mosaicImage = new mosaicModule.MosaicImage(
        sourceImage,
        tilesDir,
        Number(cellWidth),
        Number(cellHeight),
        Number(columns),
        Number(rows),
        thumbsDirectoryFromRead,
        thumbsDir,
        true
      );
      
      if (mosaicImage.hasOwnProperty('outputPath') || 'outputPath' in mosaicImage) {
        mosaicImage.outputPath = outputsDir;
      }
      if (mosaicImage.hasOwnProperty('outputFolder') || 'outputFolder' in mosaicImage) {
        mosaicImage.outputFolder = outputsDir;
      }
      if (mosaicImage.hasOwnProperty('outputDir') || 'outputDir' in mosaicImage) {
        mosaicImage.outputDir = outputsDir;
      }
      if (typeof mosaicImage.setOutputPath === 'function') {
        mosaicImage.setOutputPath(outputsDir);
      }
      if (typeof mosaicImage.setOutputFolder === 'function') {
        mosaicImage.setOutputFolder(outputsDir);
      }

      const originalLog = console.log;
      let thumbsSaveInProgress = false;
      
      console.log = function(...args) {
        originalLog.apply(console, args);
        const message = args.map(arg => String(arg)).join(' ');
        
        if (message.includes('Start saving thumbs')) {
          thumbsSaveInProgress = true;
          parentPort.postMessage({ taskId, type: 'status', progress: 20, status: 'saving_thumbnails' });
          return;
        }
        
        if (message.includes('End saving thumbs')) {
          thumbsSaveInProgress = false;
          parentPort.postMessage({ taskId, type: 'status', progress: 85, status: 'generating' });
          return;
        }
        
        if (thumbsSaveInProgress) {
          const thumbsMatch = message.match(/\[Thumbs save\]\s*(\d+)\/(\d+)/);
          if (thumbsMatch) {
            const current = parseInt(thumbsMatch[1]);
            const total = parseInt(thumbsMatch[2]);
            if (current > 0 && total > 0) {
              const thumbsPercent = (current / total) * 100;
              const mappedProgress = 20 + (thumbsPercent * 0.65);
              const progress = Math.min(85, Math.round(mappedProgress * 100) / 100);
              parentPort.postMessage({ taskId, type: 'status', progress, status: 'saving_thumbnails' });
            }
          }
          return;
        }
        
        if (!thumbsSaveInProgress && message.match(/Progress:\s*([\d.]+)%/i)) {
          const progressMatch = message.match(/Progress:\s*([\d.]+)%/i);
          if (progressMatch) {
            const progressValue = parseFloat(progressMatch[1]);
            if (!isNaN(progressValue)) {
              const mappedProgress = 85 + (progressValue * 0.10);
              const progress = Math.min(95, Math.round(mappedProgress * 100) / 100);
              parentPort.postMessage({ taskId, type: 'status', progress, status: 'generating' });
            }
          }
        }
      };

      const generatePromise = mosaicImage.generate();
      let generatedImage = null;
      if (generatePromise && typeof generatePromise.then === 'function') {
        generatedImage = await generatePromise;
      } else if (generatePromise && typeof generatePromise === 'object') {
        generatedImage = await generatePromise;
      } else {
        generatedImage = generatePromise;
      }
      
      if (mosaicImage.image) {
        if (typeof mosaicImage.image.getBuffer === 'function') {
          // Use quality 85 for faster compression (balances speed and quality)
          // Jimp JPEG quality is 0-100, default 100. Quality 85 is imperceptible to users
          // and significantly faster to encode than 100
          const imgBuffer = await mosaicImage.image.quality(85).getBuffer('image/jpeg');
          const outputFile = path.join(outputsDir, `output_${Date.now()}.jpg`);
          fs.writeFileSync(outputFile, imgBuffer);
        } else if (typeof mosaicImage.image.write === 'function') {
          const outputFile = path.join(outputsDir, `output_${Date.now()}`);
          await mosaicImage.image.write(outputFile);
        } else if (typeof mosaicImage.image.save === 'function') {
          const outputFile = path.join(outputsDir, `output_${Date.now()}`);
          await mosaicImage.image.save(outputFile);
        } else {
          throw new Error('Cannot save mosaic: no save method available');
        }
      }
      
      console.log = originalLog;
      parentPort.postMessage({ taskId, type: 'status', progress: 95, status: 'finalizing' });

      const outputDirContents = fs.readdirSync(outputsDir);
      let results = outputDirContents
        .filter(file => /^output_.*\.(jpg|jpeg|png)$/i.test(file))
        .map(file => ({
          name: file,
          mtime: fs.statSync(path.join(outputsDir, file)).mtimeMs
        }))
        .sort((a, b) => b.mtime - a.mtime);

      if (results.length === 0) {
        function findRecentFiles(dir, maxAgeMs = 60000) {
          const files = [];
          const entries = fs.readdirSync(dir, { withFileTypes: true });
          const now = Date.now();
          
          for (const entry of entries) {
            const fullPath = path.join(dir, entry.name);
            const stat = fs.statSync(fullPath);
            const age = now - stat.mtimeMs;
            
            if (age < maxAgeMs) {
              if (entry.isFile()) {
                const ext = path.extname(entry.name).toLowerCase();
                if (['.jpg', '.jpeg', '.png', '.gif', '.bmp', '.webp'].includes(ext)) {
                  files.push({ path: fullPath, name: entry.name, mtime: stat.mtimeMs });
                }
              } else if (entry.isDirectory()) {
                files.push(...findRecentFiles(fullPath, maxAgeMs));
              }
            }
          }
          return files;
        }
        
        const recentFiles = findRecentFiles(mosaicFolder);
        if (recentFiles.length > 0) {
          const mostRecent = recentFiles.sort((a, b) => b.mtime - a.mtime)[0];
          results = [{ name: path.basename(mostRecent.path), path: mostRecent.path }];
        } else {
          throw new Error('Mosaic output file not found');
        }
      }

      // Clean up any rogue outputs folders created by mosaic library fallback behavior
      cleanupRogueOutputs();

      let relativePath = 'outputs/' + results[0].name;
      if (results[0].path) {
        relativePath = path.relative(mosaicFolder, results[0].path);
      }

      parentPort.postMessage({
        taskId,
        type: 'complete',
        success: true,
        outputFilename: relativePath
      });
      
      process.exit(0);
    } catch (error) {
      console.error('[WORKER ERROR]', error);
      parentPort.postMessage({
        taskId: workerData.taskId,
        type: 'error',
        error: error.message || String(error)
      });
      process.exit(1);
    }
  })().catch(err => {
    console.error('[WORKER UNCAUGHT]', err);
    parentPort.postMessage({
      taskId: workerData.taskId,
      type: 'error',
      error: `Uncaught error: ${err.message || String(err)}`
    });
    process.exit(1);
  });
}
