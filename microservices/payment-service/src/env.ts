import { existsSync } from 'node:fs';
import net from 'node:net';
import { join } from 'node:path';

// All server settings live in one file: backend/.env
const envFile = join(import.meta.dirname, '../../../backend/.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

// Node gives each resolved address 250 ms to connect by default, which is too
// short for a database in a distant region.
net.setDefaultAutoSelectFamilyAttemptTimeout(3000);
