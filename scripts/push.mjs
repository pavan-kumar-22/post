// Commits and pushes this repository and the separate ../backend repository.
//   npm run push -- "your message"
//   npm run push -- --dry-run      (only shows what would be sent)
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { root } from './apps.mjs';

const dryRun = process.argv.includes('--dry-run');
const message = process.argv
  .slice(2)
  .filter((argument) => argument !== '--dry-run')
  .join(' ')
  .trim();

const repositories = [root, join(root, '../backend')].filter((folder) =>
  existsSync(join(folder, '.git')),
);

/** Runs git without a shell, so the message needs no escaping. */
function git(folder, args, show = false) {
  const result = spawnSync('git', ['-C', folder, ...args], {
    encoding: 'utf8',
    stdio: show ? 'inherit' : 'pipe',
  });
  if (result.status !== 0) {
    throw new Error(`git ${args[0]} failed in ${folder}\n${result.stderr ?? ''}`);
  }
  return result.stdout ?? '';
}

/** Files that must never reach GitHub. */
const isPrivate = (file) =>
  /(^|\/)node_modules\//.test(file) ||
  (/(^|\/)\.env(\.[^/]*)?$/.test(file) && !file.endsWith('.env.example'));

if (!message && !dryRun) {
  console.error('Give a message:  npm run push -- "your message"');
  process.exit(1);
}

// Check every repository before changing any of them.
for (const folder of repositories) {
  const changed = git(folder, ['status', '--porcelain', '-uall'])
    .split('\n')
    .filter(Boolean);
  const unsafe = changed
    // Removing such a file from git is fine; adding or changing it is not.
    .filter((line) => !line.slice(0, 2).includes('D'))
    .map((line) => line.slice(3))
    .filter(isPrivate);

  console.log(`\n== ${folder}: ${changed.length} changed file(s)`);
  if (dryRun) console.log(changed.join('\n'));
  if (unsafe.length) {
    console.error(`Stopped. Add these to .gitignore:\n${unsafe.join('\n')}`);
    process.exit(1);
  }
}

if (dryRun) process.exit(0);

for (const folder of repositories) {
  console.log(`\n== pushing ${folder}`);
  git(folder, ['add', '-A']);
  if (git(folder, ['diff', '--cached', '--name-only']).trim()) {
    git(folder, ['commit', '-m', message], true);
  }
  git(folder, ['push'], true);
}
console.log('\nAll repositories are pushed.');
