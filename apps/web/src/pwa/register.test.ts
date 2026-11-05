import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerShell } from './register';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function setup(controlled = true) {
  vi.stubEnv('PROD', true);
  vi.stubGlobal('isSecureContext', true);
  const postMessage = vi.fn();
  const worker = Object.assign(new EventTarget(), { postMessage });
  const registration = Object.assign(new EventTarget(), {
    waiting: worker,
    installing: worker,
    update: vi.fn().mockResolvedValue(undefined),
  });
  const register = vi.fn().mockResolvedValue(registration);
  const serviceWorker = Object.assign(new EventTarget(), {
    register,
    controller: controlled ? worker : null,
  });
  vi.stubGlobal('navigator', { serviceWorker });
  return { postMessage, worker, registration, serviceWorker, register };
}

describe('PWA update lifecycle', () => {
  it('offers an update without activation and activates only after the explicit action; cleans up listeners', async () => {
    const h = setup();
    const onUpdate = vi.fn();
    const detach = await registerShell(onUpdate);
    expect(h.register).toHaveBeenCalledWith('/sw.js', { scope: '/', updateViaCache: 'none' });
    expect(onUpdate).toHaveBeenCalledOnce();
    expect(h.postMessage).not.toHaveBeenCalled();
    onUpdate.mock.calls[0]![0]();
    expect(h.postMessage).toHaveBeenCalledExactlyOnceWith({ type: 'ACTIVATE_UPDATE' });
    detach?.();
    h.worker.dispatchEvent(new Event('statechange'));
    window.dispatchEvent(new Event('focus'));
    expect(onUpdate).toHaveBeenCalledOnce();
    expect(h.registration.update).not.toHaveBeenCalled();
  });

  it('does not display an update banner for a first install', async () => {
    const h = setup(false);
    const onUpdate = vi.fn();
    const detach = await registerShell(onUpdate);
    h.serviceWorker.dispatchEvent(new Event('controllerchange'));
    expect(onUpdate).not.toHaveBeenCalled();
    expect(h.postMessage).not.toHaveBeenCalled();
    detach?.();
  });
});
