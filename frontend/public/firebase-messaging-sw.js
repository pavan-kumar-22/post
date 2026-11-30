/* global importScripts, firebase */
// Keep this version in step with the "firebase" package in package.json.
importScripts(
  'https://www.gstatic.com/firebasejs/13.4.0/firebase-app-compat.js',
)
importScripts(
  'https://www.gstatic.com/firebasejs/13.4.0/firebase-messaging-compat.js',
)

firebase.initializeApp(
  Object.fromEntries(new URL(self.location).searchParams),
)

// Runs when no tab of this site is in front.
firebase.messaging().onBackgroundMessage(({ data }) => {
  return self.registration.showNotification(data.title, {
    body: data.body,
    icon: '/favicon.svg',
    data,
  })
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(self.clients.openWindow('/notifications'))
})
