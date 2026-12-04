/**
 * Register the generated service worker (production builds only; it doesn't
 * exist in dev). A new version installs in the background and takes over the
 * next time the app is opened; `onUpdate` lets the UI say so.
 */
export function registerServiceWorker(onUpdate: () => void): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js')
      .then((reg) => {
        reg.addEventListener('updatefound', () => {
          const worker = reg.installing;
          worker?.addEventListener('statechange', () => {
            // An older worker is in control, so this is an update, not a first install.
            if (worker.state === 'installed' && navigator.serviceWorker.controller) onUpdate();
          });
        });
      })
      .catch((e) => console.warn('Service worker registration failed', e));
  });
}
