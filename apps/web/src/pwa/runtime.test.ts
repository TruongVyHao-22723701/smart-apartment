import { afterEach, describe, expect, it, vi } from 'vitest';
import { PwaRuntime } from './runtime';

const origin = 'https://smart-apartment.local';
const ok = () => Response.json({ status: 'ok' });
const command = (key = 'synthetic-command') =>
  new Request(`${origin}/api/v1/gate/scan`, {
    method: 'POST',
    headers: { 'Idempotency-Key': key },
    body: '{"synthetic":true}',
  });
const tick = () => new Promise<void>((resolve) => queueMicrotask(resolve));

afterEach(() => vi.useRealTimers());

describe('PWA network and RAM-only uncertain operations', () => {
  it('blocks writes after network loss, does not queue, recovers only via a probe and deduplicates retries', async () => {
    const network = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError('Network failed'))
      .mockImplementation(async () => ok());
    const runtime = new PwaRuntime(network, origin);
    await expect(runtime.fetch(command())).rejects.toThrow('Network failed');
    expect(runtime.snapshot()).toMatchObject({ offline: true, unresolved: 1, inFlight: 0 });
    await expect(runtime.fetch(command('never-sent'))).rejects.toThrow('Mất mạng');
    expect(network).toHaveBeenCalledTimes(1);
    await runtime.check();
    expect(runtime.snapshot()).toMatchObject({ offline: false, unresolved: 1 });
    network.mockRejectedValueOnce(new TypeError('Lost ACK again'));
    await expect(runtime.fetch(command())).rejects.toThrow();
    expect(runtime.snapshot().unresolved).toBe(1);
    await runtime.check();
    await runtime.fetch(command());
    expect(runtime.snapshot()).toMatchObject({ unresolved: 0, inFlight: 0 });
    runtime.stop();
  });

  it('requires two failed probes 5 seconds apart, including when manually checked early', async () => {
    vi.useFakeTimers();
    const network = vi.fn<typeof fetch>().mockRejectedValue(new Error('Health down'));
    const runtime = new PwaRuntime(network, origin);
    runtime.start();
    await tick();
    expect(runtime.snapshot().offline).toBe(false);
    await runtime.check();
    expect(network).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(4999);
    expect(runtime.snapshot().offline).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(runtime.snapshot().offline).toBe(true);
    network.mockResolvedValue(ok());
    await vi.advanceTimersByTimeAsync(5000);
    expect(runtime.snapshot().offline).toBe(false);
    runtime.stop();
  });

  it('keeps unknown writes on 5xx or an aborted/lost body, but not validation errors or cancelled reads', async () => {
    const network = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('', { status: 503 }))
      .mockResolvedValueOnce(new Response('', { status: 422 }))
      .mockRejectedValueOnce(new DOMException('Cancelled', 'AbortError'));
    const runtime = new PwaRuntime(network, origin);
    await runtime.fetch(command('first'));
    await runtime.fetch(command('validation'));
    await expect(runtime.fetch(`${origin}/api/v1/units`)).rejects.toThrow();
    expect(runtime.snapshot()).toMatchObject({ unresolved: 1, offline: false });
    network.mockRejectedValueOnce(new DOMException('Cancelled write', 'AbortError'));
    await expect(runtime.fetch(command('second'))).rejects.toThrow();
    const stream = new ReadableStream({
      start(controller) {
        controller.error(new TypeError('Broken body'));
      },
    });
    network.mockResolvedValueOnce(new Response(stream));
    await expect(runtime.fetch(command('third'))).rejects.toThrow('Broken body');
    expect(runtime.snapshot()).toMatchObject({ unresolved: 3, offline: true });
    runtime.reconciled('POST', '/api/v1/gate/scan', 'first');
    expect(runtime.snapshot().unresolved).toBe(2);
  });

  it('warns before unload for unresolved or in-flight writes', async () => {
    let finish!: (value: Response) => void;
    const runtime = new PwaRuntime(
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve;
        }),
      origin,
    );
    const call = runtime.fetch(command());
    const event = new Event('beforeunload', { cancelable: true }) as BeforeUnloadEvent;
    runtime.beforeUnload(event);
    expect(event.defaultPrevented).toBe(true);
    finish(ok());
    await call;
    const clean = new Event('beforeunload', { cancelable: true }) as BeforeUnloadEvent;
    runtime.beforeUnload(clean);
    expect(clean.defaultPrevented).toBe(false);
  });

  it('forgets page state on logout/401/account switch and rejects late responses from the prior identity', async () => {
    const network = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ id: 'synthetic-a' }));
    const runtime = new PwaRuntime(network, origin);
    await runtime.fetch(`${origin}/api/v1/auth/me`);
    network.mockResolvedValueOnce(new Response('', { status: 503 }));
    await runtime.fetch(command());
    let finish!: (response: Response) => void;
    network.mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve;
        }),
    );
    const stale = runtime.fetch(`${origin}/api/v1/units`);
    network.mockResolvedValueOnce(Response.json({ id: 'synthetic-b' }));
    await runtime.fetch(`${origin}/api/v1/auth/me`);
    expect(runtime.snapshot()).toMatchObject({ identityVersion: 1, unresolved: 0, inFlight: 0 });
    finish(Response.json({ old: 'synthetic-data' }));
    await expect(stale).rejects.toMatchObject({ name: 'AbortError' });
    network.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await runtime.fetch(`${origin}/api/v1/auth/logout`, { method: 'POST' });
    expect(runtime.snapshot().identityVersion).toBe(2);
    network.mockResolvedValueOnce(new Response(null, { status: 401 }));
    await runtime.fetch(`${origin}/api/v1/auth/me`);
    expect(runtime.snapshot().identityVersion).toBe(2);
  });

  it('does not abort or forget requests that were already in flight when the first identity is learned', async () => {
    let finish!: (response: Response) => void;
    const network = vi.fn<typeof fetch>().mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve;
        }),
    );
    const runtime = new PwaRuntime(network, origin);
    const early = runtime.fetch(`${origin}/api/v1/units`);
    network.mockResolvedValueOnce(Response.json({ id: 'synthetic-a' }));
    await runtime.fetch(`${origin}/api/v1/auth/me`);
    finish(Response.json([]));
    await expect(early).resolves.toMatchObject({ status: 200 });
    expect(runtime.snapshot()).toMatchObject({ identityVersion: 0, inFlight: 0 });
  });

  it('bypasses third parties and files, and forces no-store for API requests', async () => {
    const network = vi.fn<typeof fetch>().mockResolvedValue(ok());
    const runtime = new PwaRuntime(network, origin);
    await runtime.fetch(`${origin}/api/v1/units`);
    expect((network.mock.calls[0]![0] as Request).cache).toBe('no-store');
    await runtime.fetch('https://other.invalid/api/v1/units');
    expect(network.mock.calls[1]![0]).toBe('https://other.invalid/api/v1/units');
    // No storage adapter exists; inspecting the public snapshot cannot reveal keys/bodies/user IDs.
    expect(JSON.stringify(runtime.snapshot())).not.toContain('synthetic');
  });
});
