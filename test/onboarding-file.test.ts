import { expect, it } from 'vitest';
import { Workbook } from 'exceljs';
import { parseAttendanceFile, parseAttendanceWorkbook } from '../lib/onboarding-file';

it('reads quoted CSV subject names, count aliases, and zero percentages', () => {
  const data = parseAttendanceFile(
    '\uFEFFCourse,Classes Attended,Classes Held,Attendance %\r\n"Design, Art",8,10,80%\r\nMath,,,0%',
    'csv',
  );
  expect(data.subjects).toMatchObject([
    { name: 'Design, Art', attended: 8, total: 10, percentage: 80 },
    { name: 'Math', percentage: 0 },
  ]);
});

it('rejects impossible counts while identifying the subject row', () => {
  expect(() => parseAttendanceFile('name\ttotal\tattended\nMath\t4\t5', 'tsv'))
    .toThrow('Subject 1. Attended classes cannot exceed total classes');
});

it('accepts structured JSON with semester metadata', () => {
  expect(parseAttendanceFile('{"semester":{"name":"Term 2"},"subjects":[{"name":"Math"}]}', 'json'))
    .toMatchObject({ semester: { name: 'Term 2' }, subjects: [{ name: 'Math' }] });
});

it('explains the subjects array for malformed JSON and invalid document shapes', () => {
  for (const input of ['{', '{}', 'null', '{"subjects":"Math"}']) {
    expect(() => parseAttendanceFile(input, 'json')).toThrow('JSON files need a subjects array.');
  }
});

it('keeps bare JSON arrays and row-specific errors working', () => {
  expect(parseAttendanceFile('[{"name":"Math"}]', 'json').subjects[0].name).toBe('Math');
  expect(() => parseAttendanceFile('[{"name":"Math","attended":3,"total":2}]', 'json'))
    .toThrow('Subject 1. Attended classes cannot exceed total classes');
});

it('finds a worksheet with subjects and preserves displayed Excel percentages', async () => {
  const workbook = new Workbook();
  workbook.addWorksheet('Cover').addRow(['College attendance report']);
  const sheet = workbook.addWorksheet('Attendance');
  sheet.addRow(['Semester 2']);
  sheet.addRow(['Course name', 'Classes attended', 'Classes held', 'Attendance %']);
  sheet.addRow(['Physics', 9, 12, { formula: 'B3/C3', result: 0.75 }]).getCell(4).numFmt = '0.00%';
  sheet.addRow(['English', null, null, 0.5]);

  expect((await parseAttendanceWorkbook(await workbook.xlsx.writeBuffer())).subjects).toMatchObject([
    { name: 'Physics', attended: 9, total: 12, percentage: 75 },
    { name: 'English', percentage: 0.5 },
  ]);
});
