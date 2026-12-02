
const http = require('http');
const fs = require('fs');
const path = require('path');
const { loadConfig } = require('./config');
const { version } = require('../package.json');

function log(fields) {
  console.log(JSON.stringify({
    time: new Date().toISOString(),
    ...fields
  }));
}

function escapeHtml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function createServer(config) {
  return http.createServer((req, res) => {
    const started = Date.now();

    res.on('finish', () => log({
      method: req.method,
      path: req.url,
      status: res.statusCode,
      ms: Date.now() - started
    }));

    const { pathname } = new URL(req.url, 'http://localhost');

    if (pathname === '/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({
        status: 'ok',
        version,
        env: config.appEnv
      }));
      return;
    }

    if (pathname === '/') {
      fs.readdir(config.siteDir, (err, names) => {
        const pages = (names || []).filter(n => n.endsWith('.html'));
        const links = pages.map(p => `<p><a href="/${escapeHtml(p)}">${escapeHtml(p)}</a></p>`);
        sendHtml(res, links.join('\n'));
      });
      return;
    }

    const name = path.basename(pathname);

    const notFound = () => {
      if (res.headersSent) { res.destroy(); return; }
      res.writeHead(404, { 'content-type': 'text/plain' });
      res.end('not found\n');
    };

    if (!name.endsWith('.html')) { notFound(); return; }

    const file = fs.createReadStream(path.join(config.siteDir, name));
    file.on('error', notFound);
    file.on('open', () => {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      file.pipe(res);
    });
  });
}

function sendHtml(res, body) {
  res.writeHead(200, {
    'content-type': 'text/html; charset=utf-8'
  });
  res.end(body);
}

function start(config) {
  const server = createServer(config);

  server.listen(config.port, () => log({
    msg: 'listening',
    port: server.address().port,
    env: config.appEnv,
    startup_ms: Math.round(process.uptime() * 1000)
  }));

  return server;
}

function shutdown(server, signal) {
  log({ msg: 'shutting down', signal });
  server.close(() => log({ msg: 'stopped' }));
}

module.exports = { createServer, start, shutdown };

if (require.main === module) {
  let config;

  try {
    config = loadConfig();
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }

  const server = start(config);

  process.on('SIGTERM', () => shutdown(server, 'SIGTERM'));
  process.on('SIGINT', () => shutdown(server, 'SIGINT'));
}
