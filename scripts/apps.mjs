import { join } from 'node:path';

export const root = join(import.meta.dirname, '..');

const service = (name, folder, portName, port) => ({
  name,
  folder,
  script: 'start:dev',
  portName,
  port,
});

/** Every app, its npm script and the setting that holds its port. */
export const apps = [
  service('backend', 'backend', 'PORT', 3000),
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
  {
    name: 'web',
    folder: 'frontend',
    script: 'dev',
    portName: 'WEB_PORT',
    port: 5180,
  },
];
