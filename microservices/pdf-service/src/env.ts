import { existsSync } from 'node:fs';
import net from 'node:net';
import { join } from 'node:path';

// All server settings live in one file: backend/.env
const envFile = join(import.meta.dirname, '../../../backend/.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

// Allow slow connections more than the default 250 ms per resolved address.
net.setDefaultAutoSelectFamilyAttemptTimeout(3000);
