#!/usr/bin/env node
/**
 * Mac Remote Control — connector.
 *
 * Runs on the Mac you want to control. Bridges the local Screen Sharing
 * server (localhost:5900) to the edge relay over an OUTBOUND WebSocket, so
 * no ports are opened and no VPN is needed. Zero dependencies; Node >= 21.
 *
 *   node macremote-connector.mjs [--relay https://...] [--vnc 127.0.0.1:5900]
 *
 * Prints a pairing code. Anyone with the code still needs this Mac's
 * username and password: authentication runs end-to-end between the browser
 * and macOS (Apple ARD: Diffie-Hellman + AES), the relay only moves bytes.
 *
 * Direct mode — for Tailscale / LAN, no relay in the path:
 *
 *   node macremote-connector.mjs --listen 5800 --no-relay
 *
 * Serves the viewer on this Mac and bridges WebSocket <-> port 5900 locally,
 * so a phone on the same tailnet opens http://<tailscale-ip>:5800 and every
 * byte stays inside the tailnet. --listen and the relay can also run
 * together (omit --no-relay).
 */
import net from 'node:net';
import http from 'node:http';
import os from 'node:os';
import crypto from 'node:crypto';
import process from 'node:process';
import { readFile } from 'node:fs/promises';
import { resolve, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i !== -1 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};

const RELAY = (flag('relay', process.env.MACREMOTE_RELAY ?? 'https://macremotecontrol.com')).replace(/\/$/, '');
const [VNC_HOST, VNC_PORT] = (() => {
  const value = flag('vnc', '127.0.0.1:5900');
  const at = value.lastIndexOf(':');
  return at === -1 ? [value, 5900] : [value.slice(0, at), Number(value.slice(at + 1))];
})();

const NO_RELAY = args.includes('--no-relay');
const LISTEN = args.includes('--listen') ? Number(flag('listen', '5800')) : null;

if (typeof WebSocket !== 'function') {
  console.error('This connector needs Node.js 21 or newer (for built-in WebSocket).');
  process.exit(1);
}
if (NO_RELAY && LISTEN === null) {
  console.error('--no-relay needs --listen <port>, otherwise there is nothing to connect to.');
  process.exit(1);
}

const log = (msg) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${msg}`);

async function createSession() {
  const res = await fetch(`${RELAY}/api/session/new`, { method: 'POST' });
  if (!res.ok) throw new Error(`relay answered ${res.status}`);
  return res.json();
}

function banner(session) {
  const line = '─'.repeat(46);
  console.log(`\n┌${line}┐`);
  console.log(`│  Mac Remote Control — this Mac is now online  │`);
  console.log(`├${line}┤`);
  console.log(`│  Pairing code:   ${session.code}                 │`);
  console.log(`│  Open:           ${session.clientUrl}`);
  console.log(`└${line}┘`);
  console.log('\nKeep this window open. Ctrl-C to stop sharing.\n');
}

/** One live session with the relay; reconnects with the same code. */
function connect(session) {
  const ws = new WebSocket(session.hostUrl);
  ws.binaryType = 'arraybuffer';

  let vnc = null;          // TCP socket to Screen Sharing, open only while a viewer is attached
  let vncReady = false;
  let pendingWrites = [];  // browser bytes that arrived while TCP was still connecting
  let pingTimer = null;

  const dropVnc = () => {
    vncReady = false;
    pendingWrites = [];
    if (vnc) { vnc.destroy(); vnc = null }
  };

  const openVnc = () => {
    dropVnc();
    log(`viewer connected — opening ${VNC_HOST}:${VNC_PORT}`);
    const socket = net.createConnection({ host: VNC_HOST, port: VNC_PORT }, () => {
      socket.setNoDelay(true);
      vncReady = true;
      for (const chunk of pendingWrites) socket.write(chunk);
      pendingWrites = [];
    });
    socket.on('data', (chunk) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(chunk);
    });
    socket.on('error', (error) => {
      log(`Screen Sharing connection failed: ${error.message}`);
      log('Is Screen Sharing on? System Settings → General → Sharing → Screen Sharing');
      // Tell the viewer too. It is waiting on an RFB handshake that will never
      // start, and the person reading this terminal is usually not the person
      // staring at the browser. The error code travels because the viewer maps
      // ECONNREFUSED to "Screen Sharing is probably off".
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({
          type: 'vnc-error',
          message: `${error.code ?? 'ERROR'}: the Mac could not reach its own Screen Sharing `
            + `service on ${VNC_HOST}:${VNC_PORT}.`,
        }));
      }
    });
    socket.on('close', () => {
      if (vnc === socket) { vnc = null; vncReady = false }
    });
    vnc = socket;
  };

  ws.addEventListener('open', () => {
    log('connected to relay');
    pingTimer = setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) ws.send('ping');
    }, 25000);
  });

  ws.addEventListener('message', (event) => {
    if (typeof event.data === 'string') {
      if (event.data === 'pong') return;
      let control;
      try { control = JSON.parse(event.data) } catch { return }
      if (control.type === 'client-connected') openVnc();
      if (control.type === 'client-disconnected') { log('viewer left'); dropVnc() }
      return;
    }
    const chunk = Buffer.from(event.data);
    if (vncReady) vnc.write(chunk);
    else if (vnc) pendingWrites.push(chunk);
    // No TCP socket at all: stale bytes from a dead viewer — drop them.
  });

  ws.addEventListener('close', (event) => {
    clearInterval(pingTimer);
    dropVnc();
    if (event.reason === 'session expired') {
      log('session expired — requesting a fresh code');
      main();
      return;
    }
    log(`relay connection lost (${event.reason || event.code}) — reconnecting in 3s`);
    setTimeout(() => connect(session), 3000);
  });

  ws.addEventListener('error', () => { /* close fires next */ });
}

async function main() {
  for (let attempt = 1; ; attempt++) {
    try {
      const session = await createSession();
      banner(session);
      connect(session);
      return;
    } catch (error) {
      const wait = Math.min(30, attempt * 5);
      log(`could not reach the relay (${error.message}) — retrying in ${wait}s`);
      await new Promise((r) => setTimeout(r, wait * 1000));
    }
  }
}

/* ── Direct mode: serve the viewer + bridge WebSocket <-> VNC locally ── */

/** Encode one binary server->client WebSocket frame (servers don't mask). */
function wsFrame(payload) {
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.from([0x82, len]);
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x82; header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x82; header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

/**
 * Accept a WebSocket upgrade and bridge it to the VNC port. Client frames
 * arrive masked; binary and continuation payloads are forwarded to the TCP
 * socket as they come — RFB is a byte stream, so message boundaries don't
 * matter. Each viewer gets its own fresh TCP connection (and therefore a
 * fresh RFB handshake from byte zero).
 */
function bridgeWebSocket(req, socket) {
  const key = req.headers['sec-websocket-key'];
  if (!key || req.headers.upgrade?.toLowerCase() !== 'websocket') { socket.destroy(); return }
  const accept = crypto.createHash('sha1')
    .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
    `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
  );
  socket.setNoDelay(true);

  log(`direct viewer connected — opening ${VNC_HOST}:${VNC_PORT}`);
  const vnc = net.createConnection({ host: VNC_HOST, port: VNC_PORT }, () => vnc.setNoDelay(true));
  vnc.on('data', (chunk) => socket.write(wsFrame(chunk)));

  const shutdown = () => { vnc.destroy(); socket.destroy() };
  vnc.on('error', (error) => {
    log(`Screen Sharing connection failed: ${error.message}`);
    shutdown();
  });
  vnc.on('close', () => socket.end());

  let buf = Buffer.alloc(0);
  socket.on('data', (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    for (;;) {
      if (buf.length < 2) return;
      const opcode = buf[0] & 0x0f;
      const masked = (buf[1] & 0x80) !== 0;
      let len = buf[1] & 0x7f;
      let at = 2;
      if (len === 126) {
        if (buf.length < 4) return;
        len = buf.readUInt16BE(2); at = 4;
      } else if (len === 127) {
        if (buf.length < 10) return;
        len = Number(buf.readBigUInt64BE(2)); at = 10;
      }
      const maskAt = at;
      if (masked) at += 4;
      if (buf.length < at + len) return;
      const payload = buf.subarray(at, at + len);
      if (masked) {
        for (let i = 0; i < len; i++) payload[i] ^= buf[maskAt + (i & 3)];
      }
      if (opcode === 0x2 || opcode === 0x0) {            // binary / continuation
        vnc.write(Buffer.from(payload));
      } else if (opcode === 0x9) {                       // ping -> pong
        const pong = wsFrame(Buffer.from(payload));
        pong[0] = 0x8a;
        socket.write(pong);
      } else if (opcode === 0x8) {                       // close
        socket.write(Buffer.from([0x88, 0]));
        log('direct viewer left');
        shutdown();
        return;
      }
      // text (0x1) and pong (0xa) are ignored — the RFB pipe is binary-only.
      buf = buf.subarray(at + len);
    }
  });
  socket.on('error', shutdown);
  socket.on('close', () => vnc.destroy());
}

function tailscaleAddress() {
  for (const iface of Object.values(os.networkInterfaces())) {
    for (const addr of iface ?? []) {
      if (addr.family !== 'IPv4') continue;
      const [a, b] = addr.address.split('.').map(Number);
      if (a === 100 && b >= 64 && b <= 127) return addr.address; // CGNAT = tailnet
    }
  }
  return null;
}

const CONTENT_TYPES = {
  html: 'text/html; charset=utf-8', js: 'text/javascript', mjs: 'text/javascript',
  css: 'text/css', svg: 'image/svg+xml', json: 'application/json',
  png: 'image/png', ico: 'image/x-icon', txt: 'text/plain',
};

/**
 * When the connector runs from a repo checkout, the built viewer sits in
 * ../build/client — serve it from disk so direct mode needs no internet and
 * never contacts the relay at all. Standalone downloads have no build and
 * fall back to mirroring the relay.
 */
async function readLocalAsset(assetPath) {
  const distDir = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'build', 'client');
  const file = normalize(resolve(distDir, '.' + (assetPath.endsWith('/') ? assetPath + 'index.html' : assetPath)));
  if (!file.startsWith(distDir)) return null; // no traversal outside dist
  try {
    const body = await readFile(file);
    const extension = file.split('.').pop() ?? '';
    return { type: CONTENT_TYPES[extension] ?? 'application/octet-stream', body };
  } catch {
    return null;
  }
}

function startLocalServer(port) {
  const cache = new Map(); // viewer assets, fetched from the relay once
  let announcedSource = false;

  const server = http.createServer(async (req, res) => {
    const { pathname } = new URL(req.url, 'http://local');
    if (pathname === '/api/mode') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ mode: 'direct', host: os.hostname() }));
      return;
    }
    if (/^\/api\/session\/[^/]+\/status$/.test(pathname)) {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ exists: true, hostConnected: true }));
      return;
    }
    // Everything else is the viewer app, mirrored from the relay so the phone
    // talks only to this Mac after the first fetch.
    const asset = pathname === '/' || pathname.startsWith('/c/') ? '/app/' : pathname;

    // Prefer the local build (repo checkouts): fully offline, zero relay contact.
    const local = await readLocalAsset(asset);
    if (local) {
      if (!announcedSource) { announcedSource = true; log('serving the viewer from the local build/client — no relay contact') }
      res.writeHead(200, { 'content-type': local.type });
      res.end(local.body);
      return;
    }

    // Only hash-named assets are immutable; the HTML names them, so caching it
    // would pin viewers to whatever build was live when this connector started.
    const cacheable = asset.startsWith('/assets/') || asset.startsWith('/app/assets/');
    try {
      let entry = cacheable ? cache.get(asset) : undefined;
      if (!entry) {
        const upstream = await fetch(RELAY + asset);
        if (!upstream.ok) { res.writeHead(upstream.status); res.end(); return }
        entry = {
          type: upstream.headers.get('content-type') ?? 'application/octet-stream',
          body: Buffer.from(await upstream.arrayBuffer()),
        };
        if (cacheable) cache.set(asset, entry);
      }
      res.writeHead(200, { 'content-type': entry.type });
      res.end(entry.body);
    } catch (error) {
      res.writeHead(502, { 'content-type': 'text/plain' });
      res.end(`Could not fetch the viewer app from ${RELAY} (${error.message}). ` +
        'The first load of direct mode needs internet access on this Mac.');
    }
  });

  server.on('upgrade', bridgeWebSocket);

  server.listen(port, () => {
    const tailscale = tailscaleAddress();
    console.log('\nDirect mode — open on any device that can reach this Mac:');
    if (tailscale) console.log(`  via Tailscale:  http://${tailscale}:${port}`);
    console.log(`  on this Mac:    http://localhost:${port}\n`);
    if (!tailscale) console.log('  (no Tailscale address found — use this Mac\'s LAN or VPN IP)\n');
  });
  server.on('error', (error) => {
    console.error(`Could not listen on port ${port}: ${error.message}`);
    process.exit(1);
  });
}

if (LISTEN !== null) startLocalServer(LISTEN);
if (!NO_RELAY) main();
