
const http = require('http');
const fs = require('fs');
const path = require('path');
const { loadConfig } = require('./config');
const { version } = require('../package.json');
const os = require('os')
const { visitCounter } = require('./db');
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

function createServer(config, counter) {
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
    if (pathname === '/visits') {
       if (!counter) return sendJson(res, 503, { error: 'no database configured' });
       // served_by is the container's hostname: which copy answered.
       counter.hit().then(
         (visits) => sendJson(res, 200, { visits, served_by: os.hostname() }),
         (err) => {
           log({ msg: 'database error', error: err.message });
           sendJson(res, 500, { error: 'database unavailable' });
         });
       return;
     }
    

    if (pathname === '/') {
      fs.readdir(config.siteDir, (err, names) => {
        const pages = (names || []).filter(n => n.endsWith('.html'));
        const links = pages.map(p => `<p><a href="/${escapeHtml(p)}">${escapeHtml(p)}</a></p>`);
        const banner = config.banner
          ? `<p><strong>${escapeHtml(config.banner)}</strong></p>\n` : '';
        sendHtml(res, banner + links.join('\n'));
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

function sendJson(res, status, body) {
   res.writeHead(status, { 'content-type': 'application/json' });
   res.end(JSON.stringify(body));
 }

function start(config, counter) {
  const server = createServer(config, counter);

  server.listen(config.port, () => log({
    msg: 'listening',
    port: server.address().port,
    env: config.appEnv,
    startup_ms: Math.round(process.uptime() * 1000)
  }));

  return server;
}

function shutdown(server, signal, counter) {
  log({ msg: 'shutting down', signal });
  server.close(() => {
     log({ msg: 'stopped' });
     if (counter) counter.end(); // close the database connections too
   });

}

// Build the counter (if a database is configured) and start the server.
// Rejects, before anything listens, when the database cannot be reached.
async function boot(config, makePool) {
  let counter = null;
  if (config.dbUrl) {
    counter = visitCounter(makePool(config.dbUrl));
    await counter.init();
  }
  return { server: start(config, counter), counter };
}

// "localhost" means two addresses (::1 and 127.0.0.1), so a refusal
// arrives as one AggregateError holding an error for each.
function dbErrorText(err) {
  return err.errors ? err.errors.map((e) => e.message).join(', ') : err.message;
}

module.exports = { createServer, start, shutdown, boot, dbErrorText };

if (require.main === module) {
  let config;
  try {
    config = loadConfig();
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }

  const { Pool } = require('pg');
  boot(config, (url) => {
    const pool = new Pool({ connectionString: url });
    // Losing an idle connection must not crash the app; the pool reconnects on the next query.
    pool.on('error', (err) => log({ msg: 'database connection lost', error: err.message }));
    return pool;
  }).then(({ server, counter }) => {
    process.on('SIGTERM', () => shutdown(server, 'SIGTERM', counter));
    process.on('SIGINT', () => shutdown(server, 'SIGINT', counter));
  }, (err) => {
    // Fail fast: no database at start-up means exit 1, not a half-working app.
    console.error(`cannot reach the database: ${dbErrorText(err)}`);
    process.exit(1);
  });
}
