// Shared set-up for the DEMO-01…08 specs (success-criteria §3). The steps a scenario is about go
// through the screens; the data they stand on (periods, readings, an issued batch) is prepared over
// the same API with the actor's own session, idempotently, so every spec also runs on its own.
import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { crc32, deflateSync } from 'node:zlib';

export const login = (account: string) =>
  account.includes('@') ? account : `${account}.demo@example.test`;

export async function signIn(
  page: Page,
  account: string,
  password = process.env.E2E_SEED_PASSWORD!,
) {
  await page.goto('/login');
  await page.getByLabel('Tên đăng nhập').fill(login(account));
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Đăng xuất', exact: true })).toBeVisible();
}

/** One signed-in browser context per account, all closed at the end of the test. */
export function cast(browser: Browser) {
  const contexts: BrowserContext[] = [];
  const pages = new Map<string, Page>();
  const problems: string[] = [];
  return {
    /** Uncaught page errors and 5xx answers seen by any actor: both block a demo. */
    problems,
    async as(account: string): Promise<Page> {
      let page = pages.get(account);
      if (page) return page;
      const context = await browser.newContext({
        baseURL: process.env.E2E_BASE_URL,
        ignoreHTTPSErrors: true,
        timezoneId: 'Asia/Ho_Chi_Minh',
      });
      contexts.push(context);
      page = await context.newPage();
      page.on('pageerror', (error) => problems.push(`${account}: ${error.message}`));
      page.on('response', (response) => {
        if (response.status() >= 500)
          problems.push(
            `${account}: ${response.status()} ${response.request().method()} ${response.url()}`,
          );
      });
      await signIn(page, account);
      pages.set(account, page);
      return page;
    },
    async close() {
      for (const context of contexts) await context.close();
    },
  };
}
export type Cast = ReturnType<typeof cast>;

/** Opens a screen from the role menu, the way a person does it (reloads the home page first). */
export async function openMenu(page: Page, name: string) {
  await page.goto('/');
  await page.getByRole('link', { name, exact: true }).click();
}

export interface Answer<T> {
  status: number;
  body: T;
}

/** A same-origin API call with the page's own session cookie. */
export async function call<T>(
  page: Page,
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  path: string,
  body?: unknown,
): Promise<Answer<T>> {
  if (!page.url().startsWith('http')) await page.goto('/');
  return page.evaluate(
    async ({ method, path, body, key }) => {
      const csrf = decodeURIComponent(
        /(?:^|; )__Host-sa_csrf=([^;]*)/.exec(document.cookie)?.[1] ?? '',
      );
      const response = await fetch(`/api/v1${path}`, {
        method,
        cache: 'no-store',
        headers: {
          ...(method === 'GET' ? {} : { 'X-CSRF-Token': csrf }),
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
          ...(method === 'GET' ? {} : { 'Idempotency-Key': key }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const text = await response.text();
      return { status: response.status, body: text ? JSON.parse(text) : null };
    },
    { method, path, body, key: randomUUID() },
  ) as Promise<Answer<T>>;
}

/** Same, but the call must succeed. */
export async function api<T>(
  page: Page,
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  path: string,
  body?: unknown,
): Promise<T> {
  const answer = await call<T>(page, method, path, body);
  expect(answer.status, `${method} ${path} → ${JSON.stringify(answer.body)}`).toBeLessThan(300);
  return answer.body;
}

interface Items<T> {
  items: T[];
  next_cursor?: string | null;
}

export async function list<T>(page: Page, path: string): Promise<T[]> {
  const rows: T[] = [];
  let cursor: string | null | undefined;
  do {
    const join = path.includes('?') ? '&' : '?';
    const body: Items<T> = await api<Items<T>>(
      page,
      'GET',
      `${path}${join}limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
    );
    rows.push(...body.items);
    cursor = body.next_cursor;
  } while (cursor);
  return rows;
}

/** A small valid PNG with random pixels (synthetic; a photo may be used only once). */
export function png(): Buffer {
  const size = 32;
  const chunk = (type: string, data: Buffer) => {
    const head = Buffer.alloc(4);
    head.writeUInt32BE(data.length);
    const typed = Buffer.concat([Buffer.from(type), data]);
    const tail = Buffer.alloc(4);
    tail.writeUInt32BE(crc32(typed));
    return Buffer.concat([head, typed, tail]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const noise = Buffer.from(randomUUID().replaceAll('-', ''), 'hex');
  const pixels = Buffer.alloc(size * (1 + size * 3));
  for (let i = 0; i < pixels.length; i++)
    pixels[i] = i % (1 + size * 3) === 0 ? 0 : (noise[i % noise.length]! + i) % 256;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(pixels)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
export const photo = (name = 'anh-tong-hop.png') => ({
  name,
  mimeType: 'image/png',
  buffer: png(),
});

export async function upload(page: Page, purpose: string, buildingId?: string): Promise<string> {
  if (!page.url().startsWith('http')) await page.goto('/');
  const answer = await page.evaluate(
    async ({ bytes, purpose, buildingId }) => {
      const form = new FormData();
      form.set('file', new Blob([new Uint8Array(bytes)], { type: 'image/png' }), 'a.png');
      form.set('purpose', purpose);
      if (buildingId) form.set('building_id', buildingId);
      const csrf = decodeURIComponent(
        /(?:^|; )__Host-sa_csrf=([^;]*)/.exec(document.cookie)?.[1] ?? '',
      );
      const response = await fetch('/api/v1/files', {
        method: 'POST',
        headers: { 'X-CSRF-Token': csrf },
        body: form,
      });
      return { status: response.status, body: await response.json() };
    },
    { bytes: [...png()], purpose, buildingId },
  );
  expect(answer.status, JSON.stringify(answer.body)).toBeLessThan(300);
  return (answer.body as { id: string }).id;
}

// ---- reference data -------------------------------------------------------------------------

export interface Building {
  id: string;
  code: string;
  name: string;
}
export interface Unit {
  id: string;
  code: string;
  building_id: string;
}

export async function building(page: Page, code: 'A' | 'B'): Promise<Building> {
  const found = (await api<Items<Building>>(page, 'GET', '/buildings')).items.find(
    (b) => b.code === code,
  );
  if (!found) throw new Error(`building ${code}`);
  return found;
}

export async function unit(page: Page, code: string): Promise<Unit> {
  const b = await building(page, code.startsWith('A') ? 'A' : 'B');
  const found = (await list<Unit>(page, `/units?building_id=${b.id}`)).find((u) => u.code === code);
  if (!found) throw new Error(`unit ${code}`);
  return found;
}

// ---- billing periods and meter readings -----------------------------------------------------

export interface Period {
  id: string;
  code: string;
  period_start: string;
  cutoff_date: string;
  readings_state: 'open' | 'lock_requested' | 'locked';
}

export const todayVn = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());

/** The month `back` months before the current Vietnam month, as yyyy-mm. */
export function month(back: number): string {
  const [y = 0, m = 0] = todayVn().split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 - back, 1)).toISOString().slice(0, 7);
}

/**
 * Timeline shared by the specs (periods are project-wide and consecutive):
 * m-11 first baseline and m-10…m-4 the anomaly series (DEMO-08); m-3 baseline and m-2 the billed
 * period, already past its due date (DEMO-01, 06, 07); the current month stays open.
 */
export const FIRST_BACK = 11;

export async function ensurePeriods(c: Cast): Promise<Period[]> {
  const sys = await c.as('sysadmin');
  // finding QA-01: the system admin opens periods (QT-03) but may not list them.
  const acc = await c.as('ketoan');
  const have = await list<Period>(acc, '/billing-periods');
  const codes = new Set(have.map((p) => p.code));
  const newest =
    have
      .map((p) => p.code)
      .sort()
      .at(-1) ?? '';
  for (let back = FIRST_BACK; back >= 0; back--) {
    const code = month(back);
    if (!codes.has(code) && code > newest) await api(sys, 'POST', '/billing-periods', { code });
  }
  return list<Period>(acc, '/billing-periods');
}

export async function period(c: Cast, back: number): Promise<Period> {
  const found = (await ensurePeriods(c)).find((p) => p.code === month(back));
  if (!found) throw new Error(`period ${month(back)}`);
  return found;
}

export interface Meter {
  id: string;
  building_id: string;
  serial_no: string;
}

export async function meter(page: Page, serial: string): Promise<Meter> {
  const found = (await list<Meter>(page, '/meters')).find((m) => m.serial_no === serial);
  if (!found) throw new Error(`meter ${serial}`);
  return found;
}

/** A closing reading of one meter in one period; nothing to do when it is already there. */
export async function ensureReading(c: Cast, serial: string, p: Period, m3: number) {
  const tech = await c.as(`kythuat.toa-${serial.startsWith('WM-B') ? 'b' : 'a'}`);
  const target = await meter(tech, serial);
  const existing = await list<{ meter_id: string }>(tech, `/meter-readings?period_id=${p.id}`);
  if (existing.some((r) => r.meter_id === target.id)) return;
  await api(tech, 'POST', '/meter-readings', {
    meter_id: target.id,
    period_id: p.id,
    value_m3_x1000: m3 * 1000,
    photo_file_id: await upload(tech, 'meter_photo', target.building_id),
    reading_kind: 'period_close',
    measured_on: p.cutoff_date,
  });
}

export async function ensureLocked(c: Cast, back: number): Promise<Period> {
  const p = await period(c, back);
  if (p.readings_state === 'locked') return p;
  if (p.readings_state === 'open')
    await api(await c.as('ketoan'), 'POST', `/billing-periods/${p.id}/lock-readings`);
  await api(await c.as('bql'), 'POST', `/billing-periods/${p.id}/lock-readings/approve`);
  return period(c, back);
}

// ---- fee batch ------------------------------------------------------------------------------

export interface Batch {
  id: string;
  status: string;
  notice_count: number;
}

export async function findBatch(
  page: Page,
  periodId: string,
  buildingId: string,
): Promise<Batch | undefined> {
  return (
    await list<Batch>(page, `/fee-batches?period_id=${periodId}&building_id=${buildingId}`)
  )[0];
}

export async function waitBatch(page: Page, id: string, status: string): Promise<Batch> {
  await expect
    .poll(async () => (await api<Batch>(page, 'GET', `/fee-batches/${id}`)).status, {
      timeout: 60_000,
    })
    .toBe(status);
  return api<Batch>(page, 'GET', `/fee-batches/${id}`);
}

/** The issued batch of the billed period (m-2) for one building. */
export async function ensureIssued(
  c: Cast,
  code: 'A' | 'B',
): Promise<{ period: Period; batch: Batch }> {
  const p = await ensureLocked(c, 2);
  const acc = await c.as('ketoan');
  const bql = await c.as('bql');
  const b = await building(bql, code);
  let batch = await findBatch(acc, p.id, b.id);
  if (!batch) {
    const job = await api<{ batch_id: string }>(acc, 'POST', '/fee-notices/draft-batch', {
      period_id: p.id,
      building_id: b.id,
    });
    await expect
      .poll(
        async () => (await api<Batch>(acc, 'GET', `/fee-batches/${job.batch_id}`)).notice_count,
        { timeout: 60_000 },
      )
      .toBeGreaterThan(0);
    batch = await api<Batch>(acc, 'GET', `/fee-batches/${job.batch_id}`);
  }
  if (batch.status === 'draft') {
    await expect
      .poll(async () => (await call(acc, 'POST', `/fee-batches/${batch!.id}/submit`)).status, {
        timeout: 60_000,
      })
      .toBeLessThan(300);
    batch = await api<Batch>(acc, 'GET', `/fee-batches/${batch.id}`);
  }
  if (batch.status === 'pending_review') {
    await call(bql, 'POST', `/fee-batches/${batch.id}/review`);
    await api(bql, 'POST', `/fee-batches/${batch.id}/approve`);
    batch = await api<Batch>(acc, 'GET', `/fee-batches/${batch.id}`);
  }
  if (batch.status === 'pending_bqt') {
    await api(await c.as('bqt'), 'POST', `/fee-batches/${batch.id}/approve-bqt`);
    batch = await api<Batch>(acc, 'GET', `/fee-batches/${batch.id}`);
  }
  if (batch.status === 'approved') await api(bql, 'POST', `/fee-batches/${batch.id}/issue`);
  return { period: p, batch: await waitBatch(acc, batch.id, 'issued') };
}
