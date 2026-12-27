/** Minimal CSV/JSON intake for sales and purchases. */
import { fail } from '../core/errors.ts';
import type { IntakeRow } from './columns.ts';

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let quoted = false;
  for (const ch of line) {
    if (ch === '"') quoted = !quoted;
    else if (ch === ',' && !quoted) {
      cells.push(current);
      current = '';
    } else current += ch;
  }
  cells.push(current);
  return cells.map((cell) => cell.trim());
}

function cellValue(raw: string): unknown {
  if (/^-?\d+$/.test(raw)) return Number(raw);
  return raw;
}

function rowObject(headers: readonly string[], cells: readonly string[]): IntakeRow {
  const row: Record<string, unknown> = {};
  headers.forEach((header, i) => {
    row[header] = cellValue(cells[i] ?? '');
  });
  return row;
}

function isRecord(value: unknown): value is IntakeRow {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function unwrapRecords(parsed: unknown): IntakeRow[] {
  if (Array.isArray(parsed)) return parsed.filter(isRecord);
  if (!isRecord(parsed)) fail('INVALID_INPUT', 'JSON intake must be an object or array.');
  const nested = parsed['sales'] ?? parsed['purchases'] ?? parsed['records'];
  if (Array.isArray(nested)) return nested.filter(isRecord);
  return [parsed];
}

function parseJsonRecords(trimmed: string): IntakeRow[] {
  return unwrapRecords(JSON.parse(trimmed) as unknown);
}

function parseCsvRecords(trimmed: string): IntakeRow[] {
  const lines = trimmed.split(/\r?\n/).filter((line) => line.trim().length > 0);
  const headers = splitCsvLine(lines[0] ?? '');
  if (headers.length === 0 || headers[0] === '') fail('INVALID_INPUT', 'CSV intake requires a header row.');
  return lines.slice(1).map((line) => rowObject(headers, splitCsvLine(line)));
}

/** Parses a JSON array or CSV table into record objects. */
export function parseRecords(text: string): IntakeRow[] {
  const trimmed = text.trim();
  if (trimmed.length === 0) return [];
  if (/^[[{"]/.test(trimmed) || /^-?\d/.test(trimmed)) return parseJsonRecords(trimmed);
  return parseCsvRecords(trimmed);
}
