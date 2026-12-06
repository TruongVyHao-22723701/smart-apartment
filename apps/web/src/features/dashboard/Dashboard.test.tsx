import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ROLE_SHELLS } from '../../app/roles';
import { createSessionApi } from '../auth/session-api';
import { Dashboard } from './Dashboard';
import { DASHBOARDS, vietnamToday } from './data';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function show(role: (typeof ROLE_SHELLS)[number]['code']) {
  render(
    <MemoryRouter>
      <Dashboard client={createSessionApi(() => {}).client} role={role} />
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('role home page (D-171)', () => {
  it('gives every one of the nine roles figures to look at', () => {
    for (const role of ROLE_SHELLS) expect(DASHBOARDS[role.code].tiles.length).toBeGreaterThan(2);
  });

  it('shows counts, marks more pages with + and keeps a refused figure to its own card', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (request: Request) => {
        const url = new URL(request.url);
        if (url.pathname.endsWith('/incidents'))
          return json({ items: [{}, {}], next_cursor: 'more' });
        if (url.pathname.endsWith('/me/alerts'))
          return json({ items: [], next_cursor: null, unread_count: 7 });
        return json({ code: 'FORBIDDEN', title: 'Không có quyền' }, 403);
      }),
    );
    show('GUARD');
    expect(await screen.findByText('2+')).toBeTruthy();
    expect(await screen.findByText('7')).toBeTruthy();
    expect((await screen.findAllByRole('alert')).length).toBeGreaterThan(0);
    // The guard has no move-request page in the menu: that figure is not a link.
    const links = screen.getAllByRole('link').map((a) => a.getAttribute('href'));
    expect(links).toContain('/incidents');
    expect(links).not.toContain('/access-passes');
  });

  it('writes every bar value out and says when a chart has no data', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (request: Request) => {
        const url = new URL(request.url);
        if (url.pathname.endsWith('/reports/tickets'))
          return json({ by_status: [{ key: 'new', count: 3 }], by_category: [] });
        return json({ items: [], next_cursor: null, unread_count: 0 });
      }),
    );
    show('SYSADMIN');
    const list = await screen.findByRole('list', { name: 'Phản ánh theo trạng thái' });
    expect(list.textContent).toBe('Mới3');
    expect(await screen.findByText('Tháng này chưa có phản ánh nào.')).toBeTruthy();
  });

  it('takes the day in Vietnam time', () => {
    expect(vietnamToday(new Date('2026-12-05T17:30:00Z'))).toBe('2026-12-06');
  });
});
