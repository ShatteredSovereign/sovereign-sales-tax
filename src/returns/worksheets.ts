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
    `- State use tax: ${formatCents(ws.stateUseTaxCents)}`,
    `- Local use tax: ${formatCents(ws.localUseTaxCents)}`,
    `- Vendor compensation: ${formatCents(ws.vendorCompensationCents)}`,
    `- Penalty: ${formatCents(ws.penaltyCents)}`,
    `- Net due: ${formatCents(ws.netDueCents)}`,
    `- Local net due: ${formatCents(ws.localNetDueCents)}`,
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
    ['stateUseTaxCents', String(ws.stateUseTaxCents)],
    ['localUseTaxCents', String(ws.localUseTaxCents)],
    ['vendorCompensationCents', String(ws.vendorCompensationCents)],
    ['penaltyCents', String(ws.penaltyCents)],
    ['netDueCents', String(ws.netDueCents)],
    ['localNetDueCents', String(ws.localNetDueCents)],
  ];
  return encodeCsv(rows);
}

/** Builds a Louisiana Parish E-File local worksheet from a prepared return. */
export function toParishEfileWorksheet(ws: ReturnWorksheet): ReturnWorksheet {
  return { ...ws, form: 'LA-PARISH-EFILE' };
}
