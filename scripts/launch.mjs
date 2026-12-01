// Installs or runs every app, each in its own pane of one Windows Terminal window.
//   node scripts/launch.mjs install
//   node scripts/launch.mjs dev [--dry-run]
import { execSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import net from 'node:net';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { apps, root } from './apps.mjs';

const task = process.argv[2] === 'install' ? 'install' : 'dev';
const dryRun = process.argv.includes('--dry-run');

const envFile = join(root, 'backend/.env');
const fileSettings = existsSync(envFile)
  ? parseEnv(readFileSync(envFile, 'utf8'))
  : {};

/** True when something already answers on this port. */
function answers(port, host) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host });
    const done = (result) => {
      socket.destroy();
      resolve(result);
    };
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
    socket.setTimeout(500, () => done(false));
  });
}

/** True when this process is able to open the port. */
function canListen(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.listen(port, () => server.close(() => resolve(true)));
  });
}

/** The preferred port, or the next free one. */
async function freePort(preferred, taken) {
  for (let port = preferred; port < preferred + 200; port++) {
    if (taken.has(port)) continue;
    if (await answers(port, '127.0.0.1')) continue;
    if (await answers(port, '::1')) continue;
    if (await canListen(port)) return port;
  }
  throw new Error(`No free port from ${preferred}`);
}

/** Picks every port once, then tells each app where the others are. */
async function choosePorts() {
  const taken = new Set();
  const settings = {};
  for (const app of apps) {
    const preferred = Number(fileSettings[app.portName] || app.port);
    const port = await freePort(preferred, taken);
    taken.add(port);
    settings[app.portName] = String(port);
    const moved = port === preferred ? '' : ` (${preferred} was busy)`;
    console.log(`${app.name.padEnd(10)} port ${port}${moved}`);
  }
  settings.API_PORT = settings.PORT;
  // Cashfree sends the buyer back to the web page, so follow its port locally.
  const frontend = fileSettings.FRONTEND_URL;
  if (!frontend || new URL(frontend).hostname === 'localhost') {
    settings.FRONTEND_URL = `http://localhost:${settings.WEB_PORT}`;
  }
  // Only the web app may read these two; the others keep their own PORT.
  return Object.fromEntries(
    apps.map((app) => {
      const own = { ...settings };
      if (app.name !== 'backend') delete own.PORT;
      return [app.name, own];
    }),
  );
}

function hasWindowsTerminal() {
  if (process.platform !== 'win32' || process.env.CI || process.env.NO_SPLIT) {
    return false;
  }
  return spawnSync('where', ['wt.exe']).status === 0;
}

/** Splits one terminal tab into equal columns of two panes. */
function tabArguments(panes) {
  const columns = Math.ceil(panes.length / 2);
  const split = (direction, size, target) => [
    ';',
    'split-pane',
    direction,
    '--size',
    size.toFixed(3),
    ...target,
  ];
  const args = ['new-tab', ...panes[0]];
  // Equal columns: each split takes what the remaining columns need.
  for (let i = 1; i < columns; i++) {
    const remaining = columns - i;
    args.push(...split('-V', remaining / (remaining + 1), panes[i]));
  }
  // Halve the columns, working from the right.
  for (let column = columns - 1; column >= 0; column--) {
    const below = panes[columns + column];
    if (below) args.push(...split('-H', 0.5, below));
    if (column > 0) args.push(';', 'move-focus', 'left');
  }
  return args;
}

/** Windows Terminal commands: one new window with a tab for each group. */
function terminalArguments(pane) {
  const groups = [...new Set(apps.map((app) => app.group))];
  const tabs = groups.flatMap((group, index) => [
    ...(index ? [';'] : []),
    ...tabArguments(apps.filter((app) => app.group === group).map(pane)),
  ]);
  return ['--window', 'new', '--maximized', ...tabs, ';', 'focus-tab', '-t', '0'];
}

const ports = task === 'dev' ? await choosePorts() : {};
const paneScript = join(root, 'scripts/pane.mjs');
const paneArguments = (app) => [
  task,
  app.name,
  ...(task === 'dev'
    ? [Buffer.from(JSON.stringify(ports[app.name])).toString('base64url')]
    : []),
];
const pane = (app) => [
  '--title',
  app.name,
  '--suppressApplicationTitle',
  '-d',
  join(root, app.folder),
  'cmd',
  '/k',
  'node',
  paneScript,
  ...paneArguments(app),
];

if (dryRun) {
  console.log(
    hasWindowsTerminal()
      ? `Would open Windows Terminal with ${apps.length} panes`
      : 'Windows Terminal is not available; would run in this terminal',
  );
} else if (
  hasWindowsTerminal() &&
  spawnSync('wt.exe', terminalArguments(pane), { stdio: 'inherit' }).status ===
    0
) {
  console.log(`Opened a split window to ${task} all apps.`);
  if (task === 'dev') {
    for (const app of apps.filter((item) => item.website)) {
      const url = `http://localhost:${ports[app.name][app.portName]}`;
      console.log(`${app.name.padEnd(6)} ${url}  (${app.folder})`);
    }
  }
} else if (task === 'install') {
  // No split window: install one after another here.
  for (const app of apps) {
    console.log(`\n== ${app.folder}`);
    execSync('npm install', {
      cwd: join(root, app.folder),
      stdio: 'inherit',
    });
  }
} else {
  console.log('No split window available: running everything here.');
  const env = Object.assign({}, process.env, ...Object.values(ports));
  execSync('npm run dev:one', { cwd: root, env, stdio: 'inherit' });
}
