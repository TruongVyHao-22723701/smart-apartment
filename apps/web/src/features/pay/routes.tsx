import type { ComponentType } from 'react';
import { Link } from 'react-router';
import { DebtPage } from '../debt/DebtPage';
import { MyDebtPage } from '../debt/MyDebtPage';
import { ReplacementPage } from '../fee/ReplacementPage';
import { AdjustmentPage } from './AdjustmentPage';
import { ClaimsPage } from './ClaimsPage';
import { PaymentExceptionsPage, PaymentGatewayPage } from './GatewayPages';
import { PaymentPage } from './PaymentPage';
import { PeriodClosePage } from './PeriodClosePage';

/** Money screens and the roles whose menu lists them (UI convenience; the server decides). */
export const PAY_ROUTES: {
  path: string;
  label: string;
  roles: string[];
  Page: ComponentType;
}[] = [
  { path: '/payments', label: 'Ghi thu', roles: ['ACCOUNTANT', 'TREASURER'], Page: PaymentPage },
  {
    path: '/debts',
    label: 'Công nợ',
    roles: ['ADMIN_CSKH', 'BQL_HEAD', 'ACCOUNTANT', 'TREASURER'],
    Page: DebtPage,
  },
  { path: '/my-debts', label: 'Công nợ và biên nhận', roles: ['RESIDENT'], Page: MyDebtPage },
  {
    path: '/adjustments',
    label: 'Điều chỉnh và hoàn tiền',
    roles: ['ACCOUNTANT', 'TREASURER', 'BQL_HEAD', 'BQT_REP'],
    Page: AdjustmentPage,
  },
  {
    path: '/fee-replacements',
    label: 'Thay thế thông báo phí',
    roles: ['ACCOUNTANT', 'TREASURER', 'BQL_HEAD', 'BQT_REP'],
    Page: ReplacementPage,
  },
  {
    path: '/period-close',
    label: 'Đóng sổ kỳ',
    roles: ['ACCOUNTANT', 'BQL_HEAD'],
    Page: PeriodClosePage,
  },
  {
    path: '/payment-exceptions',
    label: 'Ngoại lệ chuyển khoản QR',
    roles: ['ACCOUNTANT', 'TREASURER'],
    Page: PaymentExceptionsPage,
  },
  {
    path: '/payment-claims',
    label: 'Chờ xác nhận chuyển khoản',
    roles: ['ACCOUNTANT', 'TREASURER'],
    Page: ClaimsPage,
  },
  {
    path: '/payment-gateway',
    label: 'Cổng thanh toán QR',
    roles: ['SYSADMIN'],
    Page: PaymentGatewayPage,
  },
];

export function PayMenu({ role }: { role: string | undefined }) {
  return (
    <>
      {PAY_ROUTES.filter((r) => role !== undefined && r.roles.includes(role)).map((r) => (
        <Link
          key={r.path}
          className="block min-h-12 py-3 text-accent-strong underline decoration-1 underline-offset-4 hover:decoration-2"
          to={r.path}
        >
          {r.label}
        </Link>
      ))}
    </>
  );
}
