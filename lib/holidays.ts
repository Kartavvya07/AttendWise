import { addDays, format, parseISO } from 'date-fns';

export interface EssentialHoliday {
  date: string; // YYYY-MM-DD
  name: string;
  category: 'national' | 'cultural' | 'global';
  notes: string;
}

interface FixedHolidayTemplate {
  monthDay: string; // MM-DD
  name: string;
  category: EssentialHoliday['category'];
  notes: string;
}

const FIXED_ESSENTIAL_HOLIDAYS: FixedHolidayTemplate[] = [
  {
    monthDay: '01-01',
    name: "New Year's Day",
    category: 'global',
    notes: 'Essential public holiday',
  },
  {
    monthDay: '01-26',
    name: 'Republic Day',
    category: 'national',
    notes: 'National holiday',
  },
  {
    monthDay: '05-01',
    name: "International Workers' Day",
    category: 'global',
    notes: 'May Day / Labour Day',
  },
  {
    monthDay: '08-15',
    name: 'Independence Day',
    category: 'national',
    notes: 'National holiday',
  },
  {
    monthDay: '10-02',
    name: 'Gandhi Jayanti',
    category: 'national',
    notes: 'National holiday',
  },
  {
    monthDay: '12-25',
    name: 'Christmas Day',
    category: 'global',
    notes: 'Essential public holiday',
  },
];

const VARIABLE_ESSENTIAL_HOLIDAYS: Record<number, EssentialHoliday[]> = {
  2025: [
    { date: '2025-03-14', name: 'Holi', category: 'cultural', notes: 'Festival of Colours' },
    { date: '2025-03-31', name: 'Eid al-Fitr', category: 'cultural', notes: 'Public holiday' },
    { date: '2025-04-18', name: 'Good Friday', category: 'global', notes: 'Public holiday' },
    { date: '2025-10-20', name: 'Diwali', category: 'cultural', notes: 'Festival of Lights' },
  ],
  2026: [
    { date: '2026-03-04', name: 'Holi', category: 'cultural', notes: 'Festival of Colours' },
    { date: '2026-03-20', name: 'Eid al-Fitr', category: 'cultural', notes: 'Public holiday' },
    { date: '2026-04-03', name: 'Good Friday', category: 'global', notes: 'Public holiday' },
    { date: '2026-11-08', name: 'Diwali', category: 'cultural', notes: 'Festival of Lights' },
  ],
  2027: [
    { date: '2027-03-10', name: 'Eid al-Fitr', category: 'cultural', notes: 'Public holiday' },
    { date: '2027-03-22', name: 'Holi', category: 'cultural', notes: 'Festival of Colours' },
    { date: '2027-03-26', name: 'Good Friday', category: 'global', notes: 'Public holiday' },
    { date: '2027-10-29', name: 'Diwali', category: 'cultural', notes: 'Festival of Lights' },
  ],
};

/**
 * Returns the sorted list of essential holidays for a given calendar year.
 */
export function getEssentialHolidaysForYear(year: number): EssentialHoliday[] {
  const fixed: EssentialHoliday[] = FIXED_ESSENTIAL_HOLIDAYS.map((h) => ({
    date: `${year}-${h.monthDay}`,
    name: h.name,
    category: h.category,
    notes: h.notes,
  }));

  const variable = VARIABLE_ESSENTIAL_HOLIDAYS[year] ?? [];
  return [...fixed, ...variable].sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Checks whether a YYYY-MM-DD date string falls within an event's start/end range.
 */
export function isDateInEventRange(
  dateStr: string,
  event: { eventDate: string; endDate?: string | null }
): boolean {
  if (event.endDate && event.endDate >= event.eventDate) {
    return dateStr >= event.eventDate && dateStr <= event.endDate;
  }
  return dateStr === event.eventDate;
}

/**
 * Expands a single-day or multi-day event into all YYYY-MM-DD strings it covers.
 */
export function expandEventDates(
  eventDate: string,
  endDate?: string | null
): string[] {
  if (!endDate || endDate <= eventDate) {
    return [eventDate];
  }

  const dates: string[] = [];
  let cursor = parseISO(eventDate);
  const end = parseISO(endDate);
  let guard = 0;

  while (cursor <= end && guard < 366) {
    dates.push(format(cursor, 'yyyy-MM-dd'));
    cursor = addDays(cursor, 1);
    guard += 1;
  }

  return dates;
}

/**
 * Filters essential holidays for a year to those not yet covered by existing calendar events.
 */
export function getUnimportedEssentialHolidays(
  year: number,
  existingEvents: Array<{ eventDate: string; endDate?: string | null; eventType?: string }>
): EssentialHoliday[] {
  const holidays = getEssentialHolidaysForYear(year);
  return holidays.filter(
    (holiday) =>
      !existingEvents.some(
        (ev) =>
          (ev.eventType === 'holiday' || ev.eventType === 'no_class_day') &&
          isDateInEventRange(holiday.date, ev)
      )
  );
}
