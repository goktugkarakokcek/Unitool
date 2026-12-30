/**
 * Cleans up legacy v4.x Service Workers (unitool-static-v4.4) and CacheStorage
 * so existing PWA users never remain stuck on stale cached HTML.
 */
export async function cleanupLegacyServiceWorkers(): Promise<void> {
  if (typeof window === 'undefined') return;

  try {
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(
        registrations.map(async (registration) => {
          try {
            await registration.unregister();
          } catch {
            // Ignore individual unregister errors
          }
        })
      );
    }

    if ('caches' in window) {
      const cacheKeys = await caches.keys();
      await Promise.all(
        cacheKeys
          .filter((key) => key.startsWith('unitool-static'))
          .map((key) => caches.delete(key))
      );
    }
  } catch {
    // Non-blocking cleanup
  }
}
