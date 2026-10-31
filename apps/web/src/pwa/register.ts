export async function registerShell(onUpdate: (activate: () => void) => void) {
  if (!import.meta.env.PROD || !window.isSecureContext || !('serviceWorker' in navigator)) return;
  try {
    const registration = await navigator.serviceWorker.register('/sw.js', {
      scope: '/',
      updateViaCache: 'none',
    });
    const hadController = Boolean(navigator.serviceWorker.controller);
    let reloadRequested = false;
    const offer = () => {
      if (registration.waiting && navigator.serviceWorker.controller) {
        onUpdate(() => {
          reloadRequested = true;
          if (registration.waiting) registration.waiting.postMessage({ type: 'ACTIVATE_UPDATE' });
          else window.location.reload();
        });
      }
    };
    const controllerChanged = () => {
      // Other tabs keep their forms. Only the tab that chose Reload reloads.
      if (reloadRequested) window.location.reload();
      else if (hadController) onUpdate(() => window.location.reload());
    };
    const installing = new Set<ServiceWorker>();
    const updateFound = () => {
      if (registration.installing) {
        installing.add(registration.installing);
        registration.installing.addEventListener('statechange', offer);
      }
    };
    navigator.serviceWorker.addEventListener('controllerchange', controllerChanged);
    registration.addEventListener('updatefound', updateFound);
    updateFound();
    offer();
    const focused = () => {
      void registration.update().catch(() => undefined);
    };
    window.addEventListener('focus', focused);
    return () => {
      navigator.serviceWorker.removeEventListener('controllerchange', controllerChanged);
      registration.removeEventListener('updatefound', updateFound);
      installing.forEach((worker) => worker.removeEventListener('statechange', offer));
      window.removeEventListener('focus', focused);
    };
  } catch {
    // The web app remains usable when SW is disabled/unavailable. No forced reload/retry.
  }
}
