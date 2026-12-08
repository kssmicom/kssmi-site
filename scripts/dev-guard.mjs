import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { control, readState, statePaths, isPidAlive, DEFAULT_ASTRO_PORT, DEFAULT_PHP_PORT } from './local-dev.mjs';
import { writeJson } from './local-tools.mjs';

const CHECK_INTERVAL_MS = 10_000;
const REQUEST_TIMEOUT_MS = 8_000;
const RESTART_WINDOW_MS = 10 * 60 * 1000;
const MAX_RESTARTS_IN_WINDOW = 3;
const ZERO_PRODUCT_THRESHOLD = 2;
const UNHEALTHY_THRESHOLD = 3;

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

function parseArgs(args) {
  const value = name => {
    const idx = args.indexOf(name);
    if (idx === -1) return undefined;
    const next = args[idx + 1];
    if (next === undefined || next.startsWith('--')) throw new Error('Missing value for ' + name + '.');
    return next;
  };
  const source = fs.realpathSync(value('--source') || process.cwd());
  const port = Number(value('--port') || DEFAULT_ASTRO_PORT);
  const php = args.includes('--php');
  const phpPort = Number(value('--php-port') || DEFAULT_PHP_PORT);
  const intervalMs = Number(value('--interval-ms') || CHECK_INTERVAL_MS);
  return { source, port, php, phpPort, intervalMs };
}

function logLine(logPath, message) {
  const line = `[${new Date().toISOString()}] ${message}\n`;
  try {
    fs.appendFileSync(logPath, line);
  } catch {}
}

function countDiskProductFolders(source) {
  const productsDir = path.join(source, 'src', 'content', 'products');
  try {
    if (!fs.existsSync(productsDir)) return 0;
    const entries = fs.readdirSync(productsDir, { withFileTypes: true });
    let count = 0;
    for (const entry of entries) {
      if (entry.isDirectory() && !entry.name.startsWith('.')) count++;
    }
    return count;
  } catch {
    return 0;
  }
}

function isZeroProductsHtml(html) {
  return /<span>\s*All Products\s*<\/span>\s*<span[^>]*>\s*0\s*<\/span>/i.test(html)
    || /"numberOfItems"\s*:\s*0\b/.test(html);
}

function runLocalDev(args, logPath) {
  return new Promise(resolve => {
    const script = path.join(path.dirname(new URL(import.meta.url).pathname), 'local-dev.mjs');
    const fd = fs.openSync(logPath, 'a');
    const child = spawn(process.execPath, [script, ...args], {
      windowsHide: true,
      stdio: ['ignore', fd, fd]
    });
    child.on('error', err => {
      try { fs.closeSync(fd); } catch {}
      resolve({ code: 1, error: err.message });
    });
    child.on('close', code => {
      try { fs.closeSync(fd); } catch {}
      resolve({ code: code ?? 1 });
    });
  });
}

async function stopCurrentServerIfAlive(source, logPath) {
  const state = readState(source);
  const live = await control(state, 'status');
  if (!live) return;
  logLine(logPath, `Stopping unhealthy/stale dev server (PID ${state?.pid ?? 'unknown'}) before cold restart.`);
  await control(state, 'stop');
  for (let i = 0; i < 100; i++) {
    if (!(await control(state, 'status')) && !isPidAlive(state?.pid)) return;
    await pause(100);
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const paths = statePaths(opts.source);
  const isStopped = () => fs.existsSync(paths.guardStop);

  if (isStopped()) {
    logLine(paths.guardLog, 'Stop marker already present on startup; exiting immediately.');
    return;
  }

  writeJson(paths.guardState, {
    schema: 1,
    pid: process.pid,
    source: opts.source,
    port: opts.port,
    php: opts.php,
    phpPort: opts.php ? opts.phpPort : null,
    startedAt: new Date().toISOString()
  });

  let stopping = false;
  const cleanupAndExit = (reason) => {
    if (stopping) return;
    stopping = true;
    logLine(paths.guardLog, `Guard exiting (${reason}).`);
    try {
      const current = JSON.parse(fs.readFileSync(paths.guardState, 'utf8'));
      if (current?.pid === process.pid) fs.unlinkSync(paths.guardState);
    } catch {}
    process.exit(0);
  };

  if (process.platform !== 'win32') process.on('SIGHUP', () => {});
  process.on('SIGINT', () => cleanupAndExit('SIGINT'));
  process.on('SIGTERM', () => cleanupAndExit('SIGTERM'));

  logLine(paths.guardLog, `Guard started (PID ${process.pid}, source=${opts.source}, port=${opts.port}${opts.php ? `, phpPort=${opts.phpPort}` : ''}).`);

  let zeroProductHits = 0;
  let unhealthyHits = 0;
  let restartTimestamps = [];

  while (!stopping) {
    await pause(opts.intervalMs);

    if (isStopped()) {
      cleanupAndExit('stop marker detected');
      return;
    }

    const state = readState(opts.source);
    if (state?.status === 'preparing' && isPidAlive(state.pid)) {
      continue;
    }

    let needsRestartReason = null;
    const live = await control(state, 'status');

    if (!live || live.status !== 'ready' || !isPidAlive(state?.pid)) {
      unhealthyHits++;
      logLine(paths.guardLog, `Dev control/process check failed (${unhealthyHits}/${UNHEALTHY_THRESHOLD}).`);
      if (unhealthyHits >= UNHEALTHY_THRESHOLD) {
        needsRestartReason = `dev process/control unresponsive (${unhealthyHits} consecutive checks)`;
      }
    } else {
      try {
        const res = await fetch(`http://127.0.0.1:${opts.port}/product`, {
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          redirect: 'follow'
        });
        if (!res.ok) {
          unhealthyHits++;
          logLine(paths.guardLog, `GET /product returned HTTP ${res.status} (${unhealthyHits}/${UNHEALTHY_THRESHOLD}).`);
          if (unhealthyHits >= UNHEALTHY_THRESHOLD) {
            needsRestartReason = `GET /product returned HTTP ${res.status} (${unhealthyHits} consecutive checks)`;
          }
        } else {
          unhealthyHits = 0;
          const diskCount = countDiskProductFolders(opts.source);
          if (diskCount > 0) {
            const html = await res.text();
            if (isZeroProductsHtml(html)) {
              zeroProductHits++;
              logLine(paths.guardLog, `Detected 0 products on /product while ${diskCount} product folders exist on disk (${zeroProductHits}/${ZERO_PRODUCT_THRESHOLD}).`);
              if (zeroProductHits >= ZERO_PRODUCT_THRESHOLD) {
                needsRestartReason = `0 products rendered while ${diskCount} folders exist on disk`;
              }
            } else {
              zeroProductHits = 0;
            }
          } else {
            zeroProductHits = 0;
          }
        }
      } catch (err) {
        unhealthyHits++;
        logLine(paths.guardLog, `GET /product failed: ${err.message} (${unhealthyHits}/${UNHEALTHY_THRESHOLD}).`);
        if (unhealthyHits >= UNHEALTHY_THRESHOLD) {
          needsRestartReason = `GET /product request failed (${unhealthyHits} consecutive checks)`;
        }
      }
    }

    if (!needsRestartReason) continue;

    if (isStopped()) {
      cleanupAndExit('stop marker detected before restart');
      return;
    }

    const now = Date.now();
    restartTimestamps = restartTimestamps.filter(ts => now - ts < RESTART_WINDOW_MS);
    if (restartTimestamps.length >= MAX_RESTARTS_IN_WINDOW) {
      logLine(paths.guardLog, `Reached max restarts (${MAX_RESTARTS_IN_WINDOW} within 10 minutes). Giving up to prevent restart loop. Last reason: ${needsRestartReason}`);
      cleanupAndExit('restart limit reached');
      return;
    }

    restartTimestamps.push(now);
    zeroProductHits = 0;
    unhealthyHits = 0;
    logLine(paths.guardLog, `Triggering cold restart (${restartTimestamps.length}/${MAX_RESTARTS_IN_WINDOW} in 10m). Reason: ${needsRestartReason}`);

    await stopCurrentServerIfAlive(opts.source, paths.guardLog);

    if (isStopped()) {
      cleanupAndExit('stop marker detected during server shutdown');
      return;
    }

    const startArgs = ['start', '--source', opts.source, '--port', String(opts.port), '--no-browser', '--no-guard'];
    if (opts.php) startArgs.push('--php', '--php-port', String(opts.phpPort));

    const result = await runLocalDev(startArgs, paths.guardLog);
    if (result.code === 0) {
      logLine(paths.guardLog, 'Cold restart succeeded.');
    } else {
      logLine(paths.guardLog, `Cold restart failed with exit code ${result.code}.`);
    }

    // Third-layer check: if user triggered Local-Stop while restart was in flight, shut down the newly started server and exit.
    if (isStopped()) {
      logLine(paths.guardLog, 'Stop marker detected right after restart; stopping newly started server and exiting.');
      await runLocalDev(['stop', '--source', opts.source], paths.guardLog);
      cleanupAndExit('stop marker detected after restart');
      return;
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch(err => {
    try {
      const args = process.argv.slice(2);
      const sourceIdx = args.indexOf('--source');
      const source = fs.realpathSync((sourceIdx !== -1 && args[sourceIdx + 1]) || process.cwd());
      logLine(statePaths(source).guardLog, `Fatal guard error: ${err.message}`);
    } catch {}
    process.exitCode = 1;
  });
}

export { isZeroProductsHtml, countDiskProductFolders };
