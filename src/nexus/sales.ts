/** Maps stored or imported sales onto nexus evaluation rows. */
import { SalesTaxError } from '../core/errors.ts';
import { canonicalizeSale } from '../store/intake.ts';
import type { SaleRecord } from '../store/types.ts';
import type { NexusSale } from './evaluate.ts';

function txCount(row: { readonly [extra: string]: unknown }): number | undefined {
  const raw = row['transactionCount'];
  return typeof raw === 'number' && Number.isInteger(raw) && raw > 0 ? raw : undefined;
}

function trySale(row: unknown, index: number): SaleRecord | null {
  try {
    return canonicalizeSale(row, index);
  } catch (err) {
    if (err instanceof SalesTaxError) return null;
    throw err;
  }
}

function toNexusSale(sale: SaleRecord): NexusSale {
  const count = txCount(sale);
  return {
    date: sale.date,
    destinationState: sale.destinationState,
    amountCents: sale.amountCents,
    ...(count === undefined ? {} : { transactionCount: count }),
    ...(sale.isMarketplaceFacilitator === true ? { isMarketplaceFacilitator: true } : {}),
    ...(sale.isExemptResale === true ? { isExemptResale: true } : {}),
  };
}

/** Converts client-file sales into nexus rows, accepting alias columns. */
export function nexusSalesFromStore(rows: readonly unknown[]): NexusSale[] {
  const sales: NexusSale[] = [];
  rows.forEach((row, index) => {
    const sale = trySale(row, index);
    if (sale !== null) sales.push(toNexusSale(sale));
  });
  return sales;
}
