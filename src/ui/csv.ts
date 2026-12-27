/** Minimal CSV/JSON intake for sales and purchases pasted or uploaded in the UI. */
import { fail } from '../core/errors.ts';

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

function rowObject(headers: readonly string[], cells: readonly string[]): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  headers.forEach((header, i) => {
    const raw = cells[i] ?? '';
    row[header] = /^-?\d+$/.test(raw) ? Number(raw) : raw;
  });
  return row;
}

/** Parses a JSON array or CSV table into record objects. */
export function parseRecords(text: string): Record<string, unknown>[] {
  const trimmed = text.trim();
  if (trimmed.length === 0) return [];
  if (/^[[{"]/.test(trimmed) || /^-?\d/.test(trimmed)) return parseJsonRecords(trimmed);
  return parseCsvRecords(trimmed);
}

function parseJsonRecords(trimmed: string): Record<string, unknown>[] {
  const parsed: unknown = JSON.parse(trimmed);
  if (Array.isArray(parsed)) return parsed.filter(isRecord);
  if (isRecord(parsed)) return [parsed];
  fail('INVALID_INPUT', 'JSON intake must be an object or array.');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseCsvRecords(trimmed: string): Record<string, unknown>[] {
  const lines = trimmed.split(/\r?\n/).filter((line) => line.trim().length > 0);
  const headers = splitCsvLine(lines[0] ?? '');
  if (headers.length === 0 || headers[0] === '') fail('INVALID_INPUT', 'CSV intake requires a header row.');
  return lines.slice(1).map((line) => rowObject(headers, splitCsvLine(line)));
}
