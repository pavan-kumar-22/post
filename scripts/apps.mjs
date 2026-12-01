import { join } from 'node:path';

export const root = join(import.meta.dirname, '..');

/** Websites and the main backend share one terminal tab. */
const website = (name, folder, portName, port) => ({
  name,
  folder,
  script: 'dev',
  portName,
  port,
  group: 'apps',
  website: true,
});

const service = (name, folder, portName, port) => ({
  name,
  folder: `microservices/${folder}`,
  script: 'start:dev',
  portName,
  port,
  group: 'services',
});

/** Every app, its npm script and the setting that holds its port. */
export const apps = [
  {
    name: 'backend',
    folder: 'backend',
    script: 'start:dev',
    portName: 'PORT',
    port: 3000,
    group: 'apps',
  },
  website('web', 'frontend', 'WEB_PORT', 5180),
  website('ecom', 'ecomService', 'ECOM_PORT', 5181),
  website('staff', 'serviceperson', 'STAFF_PORT', 5182),
  website('owner', 'shopowner', 'OWNER_PORT', 5183),
  service('payment', 'payment-service', 'PAYMENT_SERVICE_PORT', 4001),
  service('notify', 'notification-service', 'NOTIFICATION_SERVICE_PORT', 4002),
  service('shipping', 'shipping-service', 'SHIPPING_SERVICE_PORT', 4003),
  service('storage', 'storage-service', 'STORAGE_SERVICE_PORT', 4004),
  service('maps', 'maps-service', 'MAPS_SERVICE_PORT', 4005),
  service('delhivery', 'delhivery-service', 'DELHIVERY_SERVICE_PORT', 4006),
  service('uber', 'uber-service', 'UBER_SERVICE_PORT', 4007),
  service('whatsapp', 'whatsapp-service', 'WHATSAPP_SERVICE_PORT', 4008),
  service('sms', 'sms-service', 'SMS_SERVICE_PORT', 4009),
  service('email', 'email-service', 'EMAIL_SERVICE_PORT', 4010),
  service('pdf', 'pdf-service', 'PDF_SERVICE_PORT', 4011),
];
