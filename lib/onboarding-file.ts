import { parse } from 'csv-parse/browser/esm/sync';
import { importedAttendanceSchema, onboardingIssue } from './onboarding';

const columns = {
  name: ['name', 'subject', 'subjectname', 'course', 'coursename'],
  code: ['code', 'subjectcode', 'coursecode'],
  type: ['type', 'subjecttype'],
  attended: ['attended', 'classesattended', 'attendedclasses', 'present', 'baseattended'],
  total: ['total', 'totalclasses', 'classesheld', 'conducted', 'classesscheduled', 'basetotal'],
  percentage: ['percentage', 'attendancepercentage', 'attendance', 'attendancepercent'],
  requiredThreshold: ['requiredthreshold', 'requiredpercentage', 'minimumattendance'],
} as const;

const normalizeHeader = (value: string) => value.toLowerCase().replace(/[^a-z]/g, '');

function normalizeSubject(row: unknown) {
  if (typeof row !== 'object' || row === null || Array.isArray(row)) return row;
  const cells = new Map(Object.entries(row).map(([key, value]) => [normalizeHeader(key), value]));

  return Object.fromEntries(Object.entries(columns).map(([field, aliases]) => {
    const value = aliases.map((alias) => cells.get(alias)).find((cell) => cell != null && cell !== '');
    if (typeof value !== 'string') return [field, value];
    const trimmed = value.trim();
    if (!trimmed) return [field, undefined];
    if (field === 'name' || field === 'code') return [field, trimmed];
    if (field === 'type') return [field, trimmed[0].toUpperCase() + trimmed.slice(1).toLowerCase()];
    return [field, Number(trimmed.replace(/%$/, ''))];
  }));
}

export function parseAttendanceFile(text: string, extension: string) {
  if (extension === 'json') {
    let document;
    const message = 'JSON files need a subjects array.';
    try {
      document = JSON.parse(text.replace(/^\uFEFF/, ''));
    } catch {
      throw new Error('Invalid JSON. ' + message);
    }
    if (!Array.isArray(document) && !Array.isArray(document?.subjects)) throw new Error(message);
    return validateImport(document);
  }
  let data;
  try {
    data = parse(text, { columns: true, delimiter: extension === 'tsv' ? '\t' : ',', bom: true, skip_empty_lines: true, trim: true });
  } catch {
    throw new Error('This file could not be read. Check the file format and try again.');
  }
  return validateImport(data);
}

export async function parseAttendanceWorkbook(data: ArrayBuffer) {
  const { Workbook } = await import('exceljs');
  const workbook = new Workbook();
  try {
    await workbook.xlsx.load(data);
  } catch {
    throw new Error('This workbook could not be read. Save it as an .xlsx file and try again.');
  }

  for (const sheet of workbook.worksheets) {
    let headers: { column: number; name: string }[] | undefined;
    const rows: Record<string, unknown>[] = [];
    sheet.eachRow((row) => {
      if (!headers) {
        const cells: { column: number; name: string }[] = [];
        row.eachCell((cell, column) => cells.push({ column, name: normalizeHeader(cell.text) }));
        if (cells.some(({ name }) => columns.name.some((alias) => alias === name))) headers = cells;
        return;
      }

      const values = Object.fromEntries(headers.map(({ column, name }) => {
        const cell = row.getCell(column);
        const value = cell.result ?? cell.value;
        const isPercent = typeof value === 'number' && /%/.test(cell.numFmt?.replace(/"[^"]*"|\\./g, '') ?? '');
        return [name, isPercent ? Number((Number(value) * 100).toFixed(2)) : cell.text];
      }));
      const name = columns.name.map((alias) => values[alias]).find(Boolean);
      if (name) rows.push(values);
    });
    if (rows.length) return validateImport(rows);
  }

  throw new Error('No subjects were found. Include a Subject or Course column in the workbook.');
}

function validateImport(data: unknown) {
  const document = Array.isArray(data) ? { subjects: data } : data as { subjects?: unknown } | null;
  const result = importedAttendanceSchema.safeParse({
    ...document,
    subjects: Array.isArray(document?.subjects) ? document.subjects.map(normalizeSubject) : document?.subjects,
  });
  if (!result.success) throw new Error(onboardingIssue(result.error));
  return result.data;
}
