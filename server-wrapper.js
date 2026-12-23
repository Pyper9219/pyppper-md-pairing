// PYPPER MD - HTTP Server Binding Wrapper
// Patches http server to bind to 0.0.0.0 on $PORT for Render compatibility
// Also rewrites VANGUARD MD → PYPPPER MD branding in dashboard HTML responses.

const http = require('http');
const originalListen = http.Server.prototype.listen;
const originalWrite = http.OutgoingMessage.prototype.write;
const originalEnd = http.OutgoingMessage.prototype.end;

const RENDER_PORT = process.env.PORT || 3000;

http.Server.prototype.listen = function(port, ...args) {
  const listenPort = process.env.PORT ? RENDER_PORT : port;
  const listenHost = '0.0.0.0';

  if (typeof port === 'number' && (args.length === 0 || typeof args[0] === 'function' || typeof args[0] === 'object')) {
    console.log('[PYPPER-MD] Binding HTTP server to 0.0.0.0:' + listenPort);
    return originalListen.call(this, listenPort, listenHost, ...args.slice(args[0] === 'function' ? 0 : 1));
  }
  if (typeof port === 'number' && typeof args[0] === 'string') {
    console.log('[PYPPER-MD] Binding HTTP server to ' + args[0] + ':' + port);
    return originalListen.call(this, port, args[0], ...args.slice(1));
  }
  return originalListen.call(this, port, ...args);
};

// ============================================================================
// Dashboard branding patch — replace VANGUARD MD with PYPPPER MD in HTML responses
// Patches http.OutgoingMessage.prototype.write/end so it works for ANY HTTP server.
// ============================================================================
const BRANDING_REPLACEMENTS = [
  ['VANGUARD MD Dashboard', 'PYPPER MD Dashboard'],
  ['VANGUARD MD', 'PYPPER MD'],
  ['vg_...', 'py_...'],
  ['Mr.Admin Blue | VANGUARD MD', 'Mr.Admin Blue | PYPPER MD'],
];

function rewriteHtml(body) {
  if (typeof body !== 'string') return body;
  let html = body;
  for (const [from, to] of BRANDING_REPLACEMENTS) {
    html = html.split(from).join(to);
  }
  return html;
}

function normalizeArgs(chunk, encoding, callback) {
  if (chunk && typeof chunk === 'function') {
    callback = chunk;
    chunk = undefined;
    encoding = undefined;
  }
  if (typeof encoding === 'function') {
    callback = encoding;
    encoding = undefined;
  }
  return { chunk, encoding, callback };
}

function maybeRewrite(chunk) {
  if (Buffer.isBuffer(chunk)) {
    const str = chunk.toString('utf-8');
    if (str.includes('VANGUARD')) {
      return Buffer.from(rewriteHtml(str), 'utf-8');
    }
    return chunk;
  }
  if (chunk && typeof chunk === 'string' && chunk.includes('VANGUARD')) {
    const before = chunk;
    chunk = rewriteHtml(chunk);
    if (chunk !== before) {
      console.log('[PYPPER-MD] Rewrote HTML: VANGUARD → PYPPER (len=' + before.length + ')');
    }
  }
  return chunk;
}

http.OutgoingMessage.prototype.write = function(chunk, encoding, callback) {
  const args = normalizeArgs(chunk, encoding, callback);
  args.chunk = maybeRewrite.call(this, args.chunk);
  if (args.callback) {
    return originalWrite.call(this, args.chunk, args.encoding, args.callback);
  }
  return originalWrite.call(this, args.chunk, args.encoding);
};

http.OutgoingMessage.prototype.end = function(chunk, encoding, callback) {
  const args = normalizeArgs(chunk, encoding, callback);
  args.chunk = maybeRewrite.call(this, args.chunk);
  if (args.callback) {
    return originalEnd.call(this, args.chunk, args.encoding, args.callback);
  }
  return originalEnd.call(this, args.chunk, args.encoding);
};

console.log('[PYPPER-MD] HTTP server binding wrapper loaded - will bind to 0.0.0.0:$PORT');
console.log('[PYPPER-MD] Dashboard branding patch active — VANGUARD MD → PYPPER MD');

// Start the bot after patching
require('./scripts/bot-wrapper.js');
require('./index.js');