import { initializeApp } from 'firebase/app'
import {
  getMessaging,
  getToken,
  isSupported,
  onMessage,
} from 'firebase/messaging'

const env = import.meta.env
const config = {
  apiKey: env.VITE_FIREBASE_API_KEY_TEST,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN_TEST,
  projectId: env.VITE_FIREBASE_PROJECT_ID_TEST,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET_TEST,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID_TEST,
  appId: env.VITE_FIREBASE_APP_ID_TEST,
}

let messaging

async function client() {
  if (!(await isSupported())) {
    throw new Error('This browser does not support push notifications')
  }
  messaging ??= getMessaging(initializeApp(config))
  return messaging
}

/** Asks for permission and returns this browser's device token. */
export async function enableNotifications() {
  const instance = await client()
  if ((await Notification.requestPermission()) !== 'granted') {
    throw new Error('Notification permission was not granted')
  }
  // A service worker cannot read Vite's env, so pass the public config in its URL.
  const registration = await navigator.serviceWorker.register(
    `/firebase-messaging-sw.js?${new URLSearchParams(config)}`,
  )
  await navigator.serviceWorker.ready
  return getToken(instance, {
    vapidKey: env.VITE_FIREBASE_VAPID_KEY_TEST,
    serviceWorkerRegistration: registration,
  })
}

/** Shows the same system popup that the service worker shows in the background. */
async function showPopup(data) {
  if (Notification.permission !== 'granted') return
  const registration = await navigator.serviceWorker.ready
  await registration.showNotification(data.title, {
    body: data.body,
    icon: '/favicon.svg',
    data,
  })
}

/**
 * Handles messages that arrive while this page is in front. Firebase shows no
 * popup then, so show one here as well as calling `handler`.
 */
export async function listenForMessages(handler) {
  return onMessage(await client(), (payload) => {
    handler(payload.data)
    showPopup(payload.data).catch(console.error)
  })
}
