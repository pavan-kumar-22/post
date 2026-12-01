import { existsSync } from 'node:fs';
import net from 'node:net';
import { join } from 'node:path';

// This service's own .env wins. Inside this project, backend/.env fills the rest.
for (const file of ['../.env', '../../../backend/.env']) {
  const path = join(import.meta.dirname, file);
  if (existsSync(path)) process.loadEnvFile(path);
}

// Node gives each resolved address 250 ms to connect by default, which is too
// short for a database in a distant region.
net.setDefaultAutoSelectFamilyAttemptTimeout(3000);
