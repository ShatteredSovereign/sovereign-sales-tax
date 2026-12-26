/** Markdown and CSV exports for filing worksheets. */
import { encodeCsv, formatCents } from '../core/money.ts';
import type { ReturnWorksheet } from './types.ts';

/** Renders a Markdown filing worksheet. */
export function worksheetToMarkdown(ws: ReturnWorksheet): string {
  const lines = [
    `# ${ws.form} ${ws.periodKey}`,
    '',
    `- Client: ${ws.clientId}`,
    `- State: ${ws.state}`,
    `- Gross sales: ${formatCents(ws.grossSalesCents)}`,
    `- Exempt sales: ${formatCents(ws.exemptSalesCents)}`,
    `- Taxable sales: ${formatCents(ws.taxableSalesCents)}`,
    `- Tax collected: ${formatCents(ws.taxCollectedCents)}`,
    `- State tax: ${formatCents(ws.stateTaxCents)}`,
    `- Local tax: ${formatCents(ws.localTaxCents)}`,
    `- Use tax: ${formatCents(ws.useTaxCents)}`,
    `- Vendor compensation: ${formatCents(ws.vendorCompensationCents)}`,
    `- Net due: ${formatCents(ws.netDueCents)}`,
    '',
  ];
  if (ws.parishSchedule.length > 0) {
    lines.push('## Parish E-File schedule', '');
    for (const row of ws.parishSchedule) {
      lines.push(`- ${row.parish} ${row.domicileCode}: taxable ${formatCents(row.taxableSalesCents)} local tax ${formatCents(row.localTaxCents)}`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

/** Renders a CSV filing worksheet. */
export function worksheetToCsv(ws: ReturnWorksheet): string {
  const rows: string[][] = [
    ['field', 'cents'],
    ['grossSalesCents', String(ws.grossSalesCents)],
    ['exemptSalesCents', String(ws.exemptSalesCents)],
    ['taxableSalesCents', String(ws.taxableSalesCents)],
    ['taxCollectedCents', String(ws.taxCollectedCents)],
    ['useTaxCents', String(ws.useTaxCents)],
    ['vendorCompensationCents', String(ws.vendorCompensationCents)],
    ['netDueCents', String(ws.netDueCents)],
  ];
  return encodeCsv(rows);
}

/** Builds a Louisiana Parish E-File local worksheet from a prepared return. */
export function toParishEfileWorksheet(ws: ReturnWorksheet): ReturnWorksheet {
  return { ...ws, form: 'LA-PARISH-EFILE' };
}
