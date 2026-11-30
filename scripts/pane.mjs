// Runs one app inside one terminal pane: node pane.mjs <install|dev> <name> [settings]
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { apps, root } from './apps.mjs';

const [task, name, settings] = process.argv.slice(2);
const app = apps.find((item) => item.name === name);
if (!app) throw new Error(`Unknown app: ${name}`);

// The chosen ports, which take priority over backend/.env.
const env = settings
  ? JSON.parse(Buffer.from(settings, 'base64url').toString())
  : {};
const command = task === 'install' ? 'npm install' : `npm run ${app.script}`;

console.log(`[${name}] ${command}`);
spawn(command, {
  cwd: join(root, app.folder),
  env: { ...process.env, ...env },
  shell: true,
  stdio: 'inherit',
}).on('exit', (code) => {
  console.log(`[${name}] finished with code ${code}`);
  process.exitCode = code ?? 1;
});
