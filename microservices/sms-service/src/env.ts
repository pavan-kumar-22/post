import { existsSync } from 'node:fs';
import net from 'node:net';
import { join } from 'node:path';

// This service's own .env wins. Inside this project, backend/.env fills the rest.
for (const file of ['../.env', '../../../backend/.env']) {
  const path = join(import.meta.dirname, file);
  if (existsSync(path)) process.loadEnvFile(path);
}

// Allow slow connections more than the default 250 ms per resolved address.
net.setDefaultAutoSelectFamilyAttemptTimeout(3000);
