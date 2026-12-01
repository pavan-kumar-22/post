import { existsSync } from 'node:fs';
import net from 'node:net';

if (existsSync('.env')) process.loadEnvFile('.env');

// Node gives each resolved address 250 ms to connect by default, which is too
// short for a database in a distant region.
net.setDefaultAutoSelectFamilyAttemptTimeout(3000);
