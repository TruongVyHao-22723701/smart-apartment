/**
 * What each role sees on the home page (D-171, P0-6). Every loader calls only an endpoint the role holds a
 * grant for (`auth/policy/grants.ts`); the server still decides each request and its building scope.
 */
import type { ShellRole } from '../../app/roles';
import { formatVnd } from '../../ui';
import type { createSessionApi } from '../auth/session-api';
import { CATEGORY_LABEL, STATUS_LABEL, type TicketStatus } from '../tkt/labels';

export type Client = ReturnType<typeof createSessionApi>['client'];

export interface Stat {
  value: string;
  hint?: string;
  tone?: 'warning' | 'danger';
}
export interface Tile {
  label: string;
  /** Only pages the role's menu lists; a tile without a page is plain text, never a dead link. */
  to?: string;
  load: (client: Client, signal: AbortSignal) => Promise<Stat>;
}
export interface Bar {
  label: string;
  value: number;
  text: string;
}
export interface Chart {
  title: string;
  to?: string;
  empty: string;
  load: (client: Client, signal: AbortSignal) => Promise<Bar[]>;
}

/** One page of a cursor list: the most the server returns at once; more shows as `100+`. */
const PAGE = 100;

function need<T>(data: T | undefined): T {
  if (data === undefined || data === null || typeof data !== 'object')
    throw new Error('Missing dashboard data');
  return data;
}
interface Page<T> {
  items: T[];
  next_cursor?: string | null;
}
function page<T>(data: Page<T> | undefined): Page<T> {
  const body = need(data);
  if (!Array.isArray(body.items)) throw new Error('Missing dashboard list');
  return body;
}
const counted = (n: number, more: unknown) => `${n.toLocaleString('vi-VN')}${more ? '+' : ''}`;
const stat = (n: number, more: unknown, tone?: Stat['tone'], hint?: string): Stat => ({
  value: counted(n, more),
  tone: n > 0 ? tone : undefined,
  hint,
});
const listStat = <T>(data: Page<T> | undefined, tone?: Stat['tone']): Stat => {
  const body = page(data);
  return stat(body.items.length, body.next_cursor, tone);
};
const bar = (label: string, value: number, text = value.toLocaleString('vi-VN')): Bar => ({
  label,
  value,
  text,
});

/** The Vietnam calendar day on screen; display filtering only, never a business rule. */
export const vietnamToday = (now = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(now);

// ---------------------------------------------------------------- shared tiles

const unreadAlerts: Tile = {
  label: 'Cảnh báo chưa đọc',
  to: '/alerts',
  load: async (client, signal) => {
    const { data } = await client.GET('/me/alerts', {
      params: { query: { unread: true, limit: 1 } },
      signal,
    });
    const body = need(data);
    return stat(body.unread_count, false, 'warning');
  },
};

const activeIncidents: Tile = {
  label: 'Sự cố khẩn đang mở',
  to: '/incidents',
  load: async (client, signal) => {
    const { data } = await client.GET('/incidents', {
      params: { query: { active: true, limit: PAGE } },
      signal,
    });
    return listStat(data, 'danger');
  },
};

const ticketTile = (
  label: string,
  query: { status?: TicketStatus; overdue?: boolean },
  tone?: Stat['tone'],
): Tile => ({
  label,
  to: '/tickets',
  load: async (client, signal) => {
    const { data } = await client.GET('/tickets', {
      params: { query: { ...query, limit: PAGE } },
      signal,
    });
    return listStat(data, tone);
  },
});

const totalDebt: Tile = {
  label: 'Tổng công nợ còn phải thu',
  to: '/debts',
  load: async (client, signal) => {
    const { data } = await client.GET('/reports/debt-aging', {
      params: { query: { group_by: 'tower', limit: PAGE } },
      signal,
    });
    const body = need(data);
    const t = body.totals;
    const late = t.d1_30 + t.d31_60 + t.d61_90 + t.d90_plus;
    return {
      value: formatVnd(body.total_vnd),
      hint: `Quá hạn: ${formatVnd(late)}`,
      tone: late > 0 ? 'warning' : undefined,
    };
  },
};

const AGING: [string, string][] = [
  ['current', 'Chưa quá hạn'],
  ['d1_30', '1–30 ngày'],
  ['d31_60', '31–60 ngày'],
  ['d61_90', '61–90 ngày'],
  ['d90_plus', 'Trên 90 ngày'],
];
const agingBars = (totals: Record<string, unknown>): Bar[] => {
  const bars = AGING.map(([key, label]) => {
    const value = Number(totals[key] ?? 0);
    return bar(label, value, formatVnd(value));
  });
  return bars.some((b) => b.value > 0) ? bars : [];
};

const debtChart: Chart = {
  title: 'Công nợ theo tuổi nợ',
  to: '/debts',
  empty: 'Không còn khoản nợ nào.',
  load: async (client, signal) => {
    const { data } = await client.GET('/reports/debt-aging', {
      params: { query: { group_by: 'tower', limit: PAGE } },
      signal,
    });
    return agingBars(need(data).totals);
  },
};

const monthReport = async (client: Client, signal: AbortSignal) => {
  const { data } = await client.GET('/reports/tickets', {
    params: { query: { period: 'month' } },
    signal,
  });
  return need(data);
};

const statusChart: Chart = {
  title: 'Phản ánh theo trạng thái',
  to: '/reports',
  empty: 'Chưa có phản ánh nào.',
  load: async (client, signal) =>
    (await monthReport(client, signal)).by_status.map((r) =>
      bar(STATUS_LABEL[r.key as TicketStatus] ?? r.key, r.count),
    ),
};

const categoryChart: Chart = {
  title: 'Phản ánh trong tháng theo loại',
  to: '/reports',
  empty: 'Tháng này chưa có phản ánh nào.',
  load: async (client, signal) =>
    (await monthReport(client, signal)).by_category.map((r) =>
      bar(r.key === '-' ? 'Chưa phân loại' : (CATEGORY_LABEL[r.key] ?? r.key), r.count),
    ),
};

const openAnomalies: Tile = {
  label: 'Cảnh báo nước bất thường đang mở',
  to: '/anomalies',
  load: async (client, signal) => {
    const { data } = await client.GET('/anomaly-flags', {
      params: { query: { status: 'open' } },
      signal,
    });
    return listStat(data, 'warning');
  },
};

const feeBatches = (
  label: string,
  status: 'draft' | 'pending_review' | 'pending_bqt',
  to?: string,
): Tile => ({
  label,
  to,
  load: async (client, signal) => {
    const { data } = await client.GET('/fee-batches', {
      params: { query: { status, limit: PAGE } },
      signal,
    });
    return listStat(data, 'warning');
  },
});

const adjustments = (label: string, status: 'pending' | 'pending_bqt'): Tile => ({
  label,
  to: '/adjustments',
  load: async (client, signal) => {
    const { data } = await client.GET('/adjustments', {
      params: { query: { status, limit: PAGE } },
      signal,
    });
    return listStat(data, 'warning');
  },
});

const payments = (label: string, status: 'unidentified' | 'assigned'): Tile => ({
  label,
  to: '/payments',
  load: async (client, signal) => {
    const { data } = await client.GET('/payments', {
      params: { query: { status, limit: PAGE } },
      signal,
    });
    return listStat(data, 'warning');
  },
});

const paymentExceptions: Tile = {
  label: 'Ngoại lệ chuyển khoản QR',
  to: '/payment-exceptions',
  load: async (client, signal) => {
    const { data } = await client.GET('/payment-exceptions', {
      params: { query: { status: 'exception', limit: PAGE } },
      signal,
    });
    return listStat(data, 'warning');
  },
};

const paymentClaims: Tile = {
  label: 'Báo chuyển khoản chờ xác nhận',
  to: '/payment-claims',
  load: async (client, signal) => {
    const { data } = await client.GET('/payment-claims', {
      params: { query: { status: 'submitted', limit: PAGE } },
      signal,
    });
    return listStat(data, 'warning');
  },
};

const householdRequests = (label: string, status: 'submitted' | 'verified'): Tile => ({
  label,
  to: '/households',
  load: async (client, signal) => {
    const { data } = await client.GET('/household-requests', {
      params: { query: { status, limit: PAGE } },
      signal,
    });
    return listStat(data, 'warning');
  },
});

const moveRequests = (label: string, status: 'pending' | 'approved', to?: string): Tile => ({
  label,
  to,
  load: async (client, signal) => {
    const { data } = await client.GET('/move-requests', {
      params: { query: { status, limit: PAGE } },
      signal,
    });
    return listStat(data, status === 'pending' ? 'warning' : undefined);
  },
});

const scansToday = (label: string, denied: boolean): Tile => ({
  label,
  to: '/gate/logs',
  load: async (client, signal) => {
    const day = vietnamToday();
    const { data } = await client.GET('/gate/scan-logs', {
      params: {
        query: { from: `${day}T00:00:00+07:00`, to: `${day}T23:59:59+07:00`, limit: PAGE },
      },
      signal,
    });
    const body = page(data);
    const n = body.items.filter((s) => s.result.startsWith('denied') === denied).length;
    return stat(n, body.next_cursor, denied ? 'warning' : undefined);
  },
});

const reportTotals = async (
  client: Client,
  name: 'debt-aging-summary' | 'overdue-tickets' | 'overdue-maintenance',
  signal: AbortSignal,
) => {
  const { data } = await client.GET('/reports/{name}', {
    params: { path: { name } },
    signal,
  });
  return need(data).totals as Record<string, unknown>;
};

const summaryTile = (label: string, name: 'overdue-tickets' | 'overdue-maintenance'): Tile => ({
  label,
  to: '/reports',
  load: async (client, signal) => {
    const totals = await reportTotals(client, name, signal);
    const overdue = Number(totals.overdue ?? 0);
    return stat(overdue, false, 'danger', `Đang xử lý: ${Number(totals.open ?? 0)}`);
  },
});

// ---------------------------------------------------------------- per role

type Code = ShellRole['code'];

export const DASHBOARDS: Record<Code, { tiles: Tile[]; charts: Chart[] }> = {
  RESIDENT: {
    tiles: [
      {
        label: 'Còn phải nộp',
        to: '/my-debts',
        load: async (client, signal) => {
          const { data } = await client.GET('/receivables', {
            params: { query: { status: 'open', limit: PAGE } },
            signal,
          });
          const body = page(data);
          const total = body.items.reduce((sum, r) => sum + r.balance_vnd, 0);
          const late = body.items.filter((r) => r.overdue).length;
          return {
            value: `${formatVnd(total)}${body.next_cursor ? '+' : ''}`,
            hint: late ? `${late} khoản quá hạn` : 'Không có khoản quá hạn',
            tone: late ? 'danger' : undefined,
          };
        },
      },
      {
        label: 'Phản ánh đang mở',
        to: '/tickets',
        load: async (client, signal) => {
          const { data } = await client.GET('/tickets', {
            params: { query: { limit: PAGE } },
            signal,
          });
          const body = page(data);
          const open = body.items.filter((t) => t.status !== 'closed');
          const waiting = open.filter((t) => t.status === 'pending_confirm').length;
          return stat(
            open.length,
            body.next_cursor,
            waiting ? 'warning' : undefined,
            waiting ? `${waiting} chờ bạn xác nhận` : undefined,
          );
        },
      },
      {
        label: 'QR khách đang hiệu lực',
        to: '/access-passes',
        load: async (client, signal) => {
          const { data } = await client.GET('/access-passes', {
            params: { query: { status: 'active', limit: PAGE } },
            signal,
          });
          return listStat(data);
        },
      },
      {
        label: 'Lịch tiện ích đã xác nhận',
        to: '/amenities',
        load: async (client, signal) => {
          const { data } = await client.GET('/amenity-bookings', {
            params: { query: { status: 'confirmed', limit: PAGE } },
            signal,
          });
          return listStat(data);
        },
      },
    ],
    charts: [],
  },
  ADMIN_CSKH: {
    tiles: [
      ticketTile('Phản ánh mới chờ phân loại', { status: 'new' }, 'warning'),
      ticketTile('Phản ánh quá hạn', { overdue: true }, 'danger'),
      {
        label: 'Đặt tiện ích chờ duyệt',
        to: '/amenities',
        load: async (client, signal) => {
          const { data } = await client.GET('/amenity-bookings', {
            params: { query: { status: 'requested', limit: PAGE } },
            signal,
          });
          return listStat(data, 'warning');
        },
      },
      householdRequests('Khai báo cư trú hộ chờ xác minh', 'submitted'),
      moveRequests('Chuyển đồ, thi công chờ duyệt', 'pending', '/access-passes'),
      {
        label: 'Xe chờ duyệt',
        to: '/vehicles',
        load: async (client, signal) => {
          const { data } = await client.GET('/vehicles', {
            params: { query: { status: 'pending', limit: PAGE } },
            signal,
          });
          return listStat(data, 'warning');
        },
      },
      activeIncidents,
      unreadAlerts,
    ],
    charts: [],
  },
  BQL_HEAD: {
    tiles: [
      ticketTile('Phản ánh quá hạn', { overdue: true }, 'danger'),
      activeIncidents,
      totalDebt,
      feeBatches('Đợt phí chờ duyệt', 'pending_review', '/fee-batches'),
      adjustments('Điều chỉnh chờ duyệt', 'pending'),
      householdRequests('Khai báo cư trú hộ chờ duyệt', 'verified'),
      {
        label: 'Quan hệ cư trú chờ duyệt',
        to: '/res',
        load: async (client, signal) => {
          const { data } = await client.GET('/residencies', {
            params: { query: { status: 'pending', limit: PAGE } },
            signal,
          });
          return listStat(data, 'warning');
        },
      },
      {
        label: 'Thông báo chung chờ duyệt',
        to: '/staff/notices',
        load: async (client, signal) => {
          const { data } = await client.GET('/announcements', {
            params: { query: { status: 'pending_approval', limit: PAGE } },
            signal,
          });
          return listStat(data, 'warning');
        },
      },
      openAnomalies,
      unreadAlerts,
    ],
    charts: [{ ...statusChart, to: '/tickets' }, { ...categoryChart, to: '/tickets' }, debtChart],
  },
  BQT_REP: {
    tiles: [
      {
        label: 'Tổng công nợ còn phải thu',
        to: '/reports',
        load: async (client, signal) => {
          const totals = await reportTotals(client, 'debt-aging-summary', signal);
          return { value: formatVnd(Number(totals.total ?? 0)) };
        },
      },
      summaryTile('Phản ánh quá hạn', 'overdue-tickets'),
      summaryTile('Bảo trì quá hạn', 'overdue-maintenance'),
      activeIncidents,
      feeBatches('Đợt phí chờ BQT duyệt', 'pending_bqt', '/fee-batches'),
      adjustments('Điều chỉnh chờ BQT duyệt', 'pending_bqt'),
      openAnomalies,
    ],
    charts: [
      {
        title: 'Công nợ theo tuổi nợ',
        to: '/reports',
        empty: 'Không còn khoản nợ nào.',
        load: async (client, signal) =>
          agingBars(await reportTotals(client, 'debt-aging-summary', signal)),
      },
    ],
  },
  ACCOUNTANT: {
    tiles: [
      totalDebt,
      payments('Giao dịch chưa xác định', 'unidentified'),
      paymentExceptions,
      paymentClaims,
      feeBatches('Đợt phí nháp', 'draft', '/fee-batches'),
      adjustments('Điều chỉnh chờ duyệt', 'pending'),
      openAnomalies,
      unreadAlerts,
    ],
    charts: [debtChart],
  },
  TREASURER: {
    tiles: [
      totalDebt,
      payments('Giao dịch chưa xác định', 'unidentified'),
      payments('Giao dịch chờ ghi thu', 'assigned'),
      paymentExceptions,
      paymentClaims,
      adjustments('Điều chỉnh chờ duyệt', 'pending'),
      unreadAlerts,
    ],
    charts: [debtChart],
  },
  TECH: {
    tiles: [
      {
        label: 'Phản ánh được giao đang mở',
        to: '/tickets',
        load: async (client, signal) => {
          const { data } = await client.GET('/tickets', {
            params: { query: { limit: PAGE } },
            signal,
          });
          const body = page(data);
          return stat(body.items.filter((t) => t.status !== 'closed').length, body.next_cursor);
        },
      },
      ticketTile('Phản ánh quá hạn', { overdue: true }, 'danger'),
      {
        label: 'Việc bảo trì quá hạn',
        to: '/maintenance',
        load: async (client, signal) => {
          const { data } = await client.GET('/maintenance-tasks', {
            params: { query: { overdue: true, limit: PAGE } },
            signal,
          });
          return listStat(data, 'danger');
        },
      },
      activeIncidents,
      openAnomalies,
      unreadAlerts,
    ],
    charts: [
      {
        title: 'Phản ánh được giao theo trạng thái',
        to: '/tickets',
        empty: 'Chưa được giao phản ánh nào.',
        load: async (client, signal) => {
          const { data } = await client.GET('/tickets', {
            params: { query: { limit: PAGE } },
            signal,
          });
          const items = page(data).items;
          return (Object.keys(STATUS_LABEL) as TicketStatus[])
            .map((s) => bar(STATUS_LABEL[s], items.filter((t) => t.status === s).length))
            .filter((b) => b.value > 0);
        },
      },
    ],
  },
  GUARD: {
    tiles: [
      scansToday('Lượt qua chốt hôm nay', false),
      scansToday('Lượt bị từ chối hôm nay', true),
      moveRequests('Chuyển đồ, thi công đã duyệt', 'approved'),
      activeIncidents,
      unreadAlerts,
    ],
    charts: [],
  },
  SYSADMIN: {
    tiles: [
      {
        label: 'Tài khoản',
        to: '/admin/accounts',
        load: async (client, signal) => {
          const { data } = await client.GET('/accounts', {
            params: { query: { limit: PAGE } },
            signal,
          });
          const body = page(data);
          const locked = body.items.filter((a) => a.status !== 'active').length;
          return stat(
            body.items.length,
            body.next_cursor,
            undefined,
            locked ? `${locked} đang khóa hoặc ngưng` : undefined,
          );
        },
      },
      {
        label: 'Trợ lý AI',
        load: async (client, signal) => {
          const { data } = await client.GET('/ai/status', { signal });
          const body = need(data);
          return body.kill_switch
            ? { value: 'Đang ngắt', hint: 'Công tắc khẩn đang bật', tone: 'danger' }
            : { value: body.local_ai ? 'Đang chạy' : 'Đang tắt', hint: 'AI nội bộ' };
        },
      },
      {
        label: 'Thao tác ghi nhật ký hôm nay',
        to: '/audit-logs',
        load: async (client, signal) => {
          const day = vietnamToday();
          const { data } = await client.GET('/audit-logs', {
            params: { query: { from: day, to: day, limit: PAGE } },
            signal,
          });
          return listStat(data);
        },
      },
      summaryTile('Phản ánh quá hạn', 'overdue-tickets'),
      unreadAlerts,
    ],
    charts: [statusChart, categoryChart],
  },
};
