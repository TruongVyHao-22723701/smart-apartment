// Fixture: RES (L2) reaching into PAY (L3) past its index, and naming a PAY table.
import { payTotal } from '../pay/pay.service';

export const resName = 'res' + String(payTotal);
export const debtSql = 'select sum(amount) from ledger_entry';
