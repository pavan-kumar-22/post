import { join } from 'node:path';

export const root = join(import.meta.dirname, '..');

const website = (name, folder, portName, port) => ({
  name,
  folder,
  script: 'dev',
  portName,
  port,
  group: 'apps',
  website: true,
});

/**
 * The three apps that are installed, run and deployed. The microservices and
 * the staff and shop apps stay in the repository but are not started.
 */
export const apps = [
  {
    name: 'backend',
    folder: 'backend',
    script: 'start:dev',
    portName: 'PORT',
    port: 3000,
    group: 'apps',
  },
  website('admin', 'frontend', 'WEB_PORT', 5180),
  website('customer', 'ecomService', 'ECOM_PORT', 5181),
];
