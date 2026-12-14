/** @param {HTMLElement} status @param {HTMLButtonElement} update */
export async function registerPWA(status, update) {
  if (!('serviceWorker' in navigator)) return;
  const worker = navigator.serviceWorker;
  let reloadOnActivation = false;

  worker.addEventListener('controllerchange', () => {
    status.hidden = !worker.controller;
    if (reloadOnActivation) location.reload();
  });

  try {
    const registration = await worker.register('./sw.js', { updateViaCache: 'none' });
    status.hidden = !worker.controller;
    update.hidden = !registration.waiting;

    registration.addEventListener('updatefound', () => {
      const candidate = registration.installing;
      candidate?.addEventListener('statechange', () => {
        if (candidate.state === 'installed' && worker.controller) update.hidden = false;
      });
    });
    update.addEventListener('click', () => {
      if (!registration.waiting) return;
      reloadOnActivation = true;
      registration.waiting.postMessage('ACTIVATE_UPDATE');
      update.disabled = true;
    });
  } catch (error) {
    console.warn('Offline setup is unavailable', error);
  }
}
