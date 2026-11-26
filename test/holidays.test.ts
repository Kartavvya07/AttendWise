import { describe, it, expect } from 'vitest';
import {
  expandEventDates,
  getEssentialHolidaysForYear,
  getUnimportedEssentialHolidays,
  isDateInEventRange,
} from '@/lib/holidays';

describe('Essential Holidays & Calendar Helpers', () => {
  it('returns essential fixed and variable holidays for 2026 sorted by date', () => {
    const holidays = getEssentialHolidaysForYear(2026);
    expect(holidays.length).toBeGreaterThanOrEqual(10);

    const dates = holidays.map((h) => h.date);
    expect(dates).toContain('2026-01-01'); // New Year's Day
    expect(dates).toContain('2026-01-26'); // Republic Day
    expect(dates).toContain('2026-08-15'); // Independence Day
    expect(dates).toContain('2026-10-02'); // Gandhi Jayanti
    expect(dates).toContain('2026-11-08'); // Diwali
    expect(dates).toContain('2026-12-25'); // Christmas Day

    const sorted = [...dates].sort((a, b) => a.localeCompare(b));
    expect(dates).toEqual(sorted);
  });

  it('expands single-day and multi-day event ranges accurately', () => {
    expect(expandEventDates('2026-12-25')).toEqual(['2026-12-25']);
    expect(expandEventDates('2026-12-24', '2026-12-26')).toEqual([
      '2026-12-24',
      '2026-12-25',
      '2026-12-26',
    ]);
  });

  it('checks date membership within single-day and multi-day events', () => {
    const single = { eventDate: '2026-08-15', endDate: null };
    expect(isDateInEventRange('2026-08-15', single)).toBe(true);
    expect(isDateInEventRange('2026-08-16', single)).toBe(false);

    const multi = { eventDate: '2026-11-07', endDate: '2026-11-09' };
    expect(isDateInEventRange('2026-11-08', multi)).toBe(true);
    expect(isDateInEventRange('2026-11-10', multi)).toBe(false);
  });

  it('filters out essential holidays already covered by declared holiday or no-class events', () => {
    const existing = [
      { eventDate: '2026-01-01', endDate: null, eventType: 'holiday' },
      { eventDate: '2026-11-07', endDate: '2026-11-09', eventType: 'no_class_day' }, // covers Diwali 2026-11-08
      { eventDate: '2026-12-25', endDate: null, eventType: 'class_cancellation' }, // cancellation only, not full-day holiday
    ];

    const unimported = getUnimportedEssentialHolidays(2026, existing);
    const dates = unimported.map((h) => h.date);

    expect(dates).not.toContain('2026-01-01');
    expect(dates).not.toContain('2026-11-08');
    expect(dates).toContain('2026-12-25');
  });
});
