// PAY (L3) may use RES (L2) through its index and its own tables.
import { buildingTable } from '../res';

export const paySql = 'select * from payment_txn where note <> ' + buildingTable;
