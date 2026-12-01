export interface PwaState {
  offline: boolean;
  unresolved: number;
  inFlight: number;
  identityVersion: number;
}

const isWrite = (method: string) => !['GET', 'HEAD', 'OPTIONS'].includes(method);

/** No payloads or responses retained: only operation keys and an identity marker, in RAM. */
export class PwaRuntime {
  private state: PwaState = { offline: false, unresolved: 0, inFlight: 0, identityVersion: 0 };
  private listeners = new Set<() => void>();
  private unknown = new Set<string | symbol>();
  private identity: string | null | undefined;
  private epoch = 0;
  private healthFailures = 0;
  private networkRevision = 0;
  private checking = false;
  private stopped = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly network: typeof fetch,
    private readonly origin: string,
  ) {}

  snapshot = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private update(patch: Partial<PwaState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((listener) => listener());
  }
  private account(identity: string | null) {
    if (this.identity === identity) return;
    const first = this.identity === undefined;
    this.identity = identity;
    // The first identification is not a switch: requests already in flight share that session.
    if (first) return;
    this.epoch++;
    this.unknown.clear();
    this.update({ unresolved: 0, inFlight: 0, identityVersion: this.state.identityVersion + 1 });
  }
  private remember(key: string | symbol) {
    this.unknown.add(key);
    this.update({ unresolved: this.unknown.size });
  }
  /** Consumers may call this only after journal reconciliation confirms the outcome. */
  reconciled(method: string, path: string, idempotencyKey: string) {
    this.unknown.delete(`${method.toUpperCase()} ${path} ${idempotencyKey}`);
    this.update({ unresolved: this.unknown.size });
  }
  /** Explicit user confirmation after reviewing the journal, including writes without keys. */
  reconciledAll() {
    if (this.state.offline || this.state.inFlight) return;
    this.unknown.clear();
    this.update({ unresolved: 0 });
  }
  beforeUnload = (event: BeforeUnloadEvent) => {
    if (this.state.unresolved || this.state.inFlight) {
      event.preventDefault();
      event.returnValue = '';
    }
  };

  fetch: typeof fetch = async (input, init) => {
    const request = new Request(
      input instanceof Request ? input : new URL(String(input), this.origin),
      init,
    );
    const url = new URL(request.url);
    if (url.origin !== this.origin || !/^\/api(\/|$)/.test(url.pathname))
      return this.network(input, init);
    if (request.signal.aborted) throw new DOMException('Already aborted', 'AbortError');
    const write = isWrite(request.method);
    if (write && this.state.offline) throw new TypeError('Mất mạng — dữ liệu không được ghi');
    // The push check is a read sent as POST (the endpoint must not be in a URL): it changes nothing.
    const businessWrite =
      write &&
      !url.pathname.startsWith('/api/v1/auth/') &&
      url.pathname !== '/api/v1/me/push-subscriptions/check';
    const idempotency = request.headers.get('Idempotency-Key');
    const key = idempotency ? `${request.method} ${url.pathname} ${idempotency}` : Symbol();
    const epoch = this.epoch;
    if (businessWrite) this.update({ inFlight: this.state.inFlight + 1 });
    try {
      const response = await this.network(new Request(request, { cache: 'no-store' }));
      // fetch resolves at headers: a broken response body is also a lost ACK for writes.
      if (write) await response.clone().arrayBuffer();
      if (epoch !== this.epoch) throw new DOMException('Session changed', 'AbortError');
      if (businessWrite) {
        if (response.status >= 500) this.remember(key);
        else if (response.ok) {
          this.unknown.delete(key);
          this.update({ unresolved: this.unknown.size });
        }
      }
      if (response.status === 401 && url.pathname !== '/api/v1/auth/login') this.account(null);
      else if (response.ok && url.pathname === '/api/v1/auth/logout') this.account(null);
      else if (response.ok && url.pathname === '/api/v1/auth/me') {
        const body: unknown = await response.clone().json();
        if (body && typeof body === 'object' && 'id' in body && typeof body.id === 'string')
          this.account(body.id);
      }
      return response;
    } catch (error) {
      if (epoch === this.epoch) {
        // Even an aborted write may have committed on the server (lost ACK).
        if (businessWrite) this.remember(key);
        if (!(error instanceof DOMException && error.name === 'AbortError')) {
          this.networkRevision++;
          this.update({ offline: true });
        }
      }
      throw error;
    } finally {
      if (businessWrite && epoch === this.epoch) this.update({ inFlight: this.state.inFlight - 1 });
    }
  };

  /** A successful probe, not navigator.onLine, is needed before writes resume. */
  check = async () => {
    if (this.checking || this.stopped || (this.healthFailures > 0 && this.timer)) return;
    this.checking = true;
    const networkRevision = this.networkRevision;
    clearTimeout(this.timer);
    try {
      const response = await this.network(new URL('/api/v1/health', this.origin), {
        cache: 'no-store',
        credentials: 'same-origin',
        signal: AbortSignal.timeout(4000),
      });
      if (!response.ok || (await response.json()).status !== 'ok') throw new Error('Health failed');
      this.healthFailures = 0;
      if (!this.stopped && networkRevision === this.networkRevision)
        this.update({ offline: false });
    } catch {
      if (++this.healthFailures >= 2 && !this.stopped) this.update({ offline: true });
    } finally {
      this.checking = false;
      if (!this.stopped)
        this.timer = setTimeout(() => {
          this.timer = undefined;
          void this.check();
        }, 5000);
    }
  };
  start() {
    this.stopped = false;
    void this.check();
  }
  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    this.timer = undefined;
  }
}
