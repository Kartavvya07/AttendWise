import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns';
import type { CalendarEventItem } from '@/components/CalendarPlanner';
import type { ServerTimetableEntry } from './useAttendance';
import type { withCertificates } from './certificateAttendance';

type Subject = ReturnType<typeof withCertificates>;
type Mark = {subjectId: string; date: string; periodNumber?: number};
type Slot = Pick<ServerTimetableEntry, 'subjectId' | 'id' | 'dayOfWeek' | 'periodNumber'>;
type Event = Pick<CalendarEventItem, 'eventDate' | 'endDate' | 'eventType' | 'subjectId' | 'periodNumber' | 'timetableEntryId'>;

// Count weekly occurrences, then subtract each holiday, cancellation or recorded slot once.
export function remainingClasses(today: string, cutoff: string, slots: Slot[], marks: Mark[], events: Event[]) {
  const counts = new Map<string, number>();
  const start = parseISO(today);
  const end = parseISO(cutoff);
  const recorded = new Set(marks.map(m => [m.subjectId, m.date, m.periodNumber ?? 1].join('/')));
  for (const slot of slots) {
    const first = addDays(start, (slot.dayOfWeek - start.getDay() + 7) % 7);
    let count = counts.get(slot.subjectId) ?? 0;
    for (let day = first; day <= end; day = addDays(day, 7)) {
      const date = format(day, 'yyyy-MM-dd');
      if (recorded.has([slot.subjectId, date, slot.periodNumber].join('/'))) continue;
      const cancelled = events.some(e => {
        if (date < e.eventDate || date > (e.endDate || e.eventDate)) return false;
        if (e.eventType === 'holiday' || e.eventType === 'no_class_day') return true;
        if (e.eventType !== 'class_cancellation') return false;
        return e.timetableEntryId ? e.timetableEntryId === slot.id :
          e.subjectId === slot.subjectId && (!e.periodNumber || e.periodNumber === slot.periodNumber);
      });
      if (!cancelled) count++;
    }
    counts.set(slot.subjectId, count);
  }
  return counts;
}

function classes(n: number) {
  return n + (n === 1 ? ' class' : ' classes');
}

export function termGuidance(today: string, cutoff: string, subjects: Subject[], remaining: Map<string, number> | null) {
  const days = differenceInCalendarDays(parseISO(cutoff), parseISO(today));
  const date = format(parseISO(cutoff), 'd MMM yyyy');
  const timing = days < 0 ? 'Attendance closed on ' + date : days === 0 ? 'Today is your last working day'
    : days === 1 ? 'Tomorrow is your last working day' : days + ' days until your last working day';
  const known = subjects.filter(s => s.total || s.isPercentageOnly);
  const missing = subjects.length - known.length;
  const below = known.filter(s => s.percentage < s.requiredThreshold);
  const met = known.length - below.length;
  const summary = !known.length ? 'No attendance recorded yet.' :
    !below.length && !missing ? (met === 1 ? 'You meet the attendance requirement.' : 'You meet the requirement in all ' + met + ' subjects.') :
    (below.length ? below.length + (below.length === 1 ? ' subject is' : ' subjects are') + ' below the requirement.' :
      known.every(s => s.percentage > s.requiredThreshold) ? 'All tracked subjects are above target.' : 'All tracked subjects meet the target.') +
    (missing ? ' ' + missing + (missing === 1 ? ' subject has' : ' have') + ' no records.' : '');
  const focus = below.find(s => !s.isPercentageOnly && (remaining?.get(s.id) ?? 0) > 0)
    ?? below.find(s => !s.isPercentageOnly) ?? below[0] ?? known.find(s => !s.isPercentageOnly && s.canMiss < (s.unitWeight || 1) && remaining?.get(s.id));
  let detail = '';
  if (!subjects.length) detail = days < 0 ? 'Start a new term when your next semester begins.' : 'Add your first subject to track attendance through ' + date + '.';
  else if (focus) {
    const left = remaining?.get(focus.id);
    const required = focus.requiredThreshold;
    const weight = focus.unitWeight || 1;
    const mustAttend = left ? Math.ceil(((focus.total + left * weight) * Math.round(required * 100) - 10000 * focus.attended) / (10000 * weight)) : 0;
    const current = focus.name + ' is at ' + Number(focus.percentage.toFixed(1)) + '% against a ' + required + '% requirement.';
    if (days < 0) detail = current + ' Check your recorded absences against the college portal.';
    else if (focus.isPercentageOnly) detail = current + ' Add class totals to calculate what you need.';
    else if (!below.length) detail = 'Attend the next ' + focus.name + ' class to stay at or above ' + required + '%.';
    else if (!remaining) detail = current + ' The remaining schedule is unavailable.';
    else if (left === undefined) detail = current + ' Add this subject to your timetable to check what’s possible.';
    else if (!left) detail = current + ' No unmarked classes remain on your timetable for this subject.';
    else if (mustAttend > left) {
      const best = 100 * (focus.attended + left * weight) / (focus.total + left * weight);
      detail = 'Even if you attend ' + (left === 1 ? 'the last class' : left === 2 ? 'both remaining classes' : 'all ' + classes(left)) + ' in ' + focus.name +
        ', you’ll reach ' + Number(best.toFixed(1)) + '%, below the ' + required + '% requirement.';
    } else {
      // Every remaining class increases the denominator, even when missed.
      const action = left === 1 ? 'Attend the last ' + focus.name + ' class' :
        mustAttend === left ? 'Attend ' + (left === 2 ? 'both' : 'all ' + left) + ' remaining ' + focus.name + ' classes' :
        'Attend at least ' + mustAttend + ' of the ' + left + ' remaining ' + focus.name + ' classes';
      detail = action + ' to finish at or above ' + required + '%.';
    }
  } else if (days < 0) {
    detail = known.length ? 'Your totals include records through the last working day.' : 'You can still add records dated on or before ' + date + '.';
  } else if (!known.length) detail = 'Record a class or add your starting totals to see your progress.';
  else if (days === 0) detail = 'Check that you’ve marked all of today’s classes.';
  else if (missing) detail = '';
  else if (remaining && known.every(s => remaining.has(s.id) && !remaining.get(s.id))) detail = 'All scheduled classes through ' + date + ' are accounted for.';
  const note = focus?.pending && focus.percentage < focus.requiredThreshold && focus.projected >= focus.requiredThreshold
    ? 'If your pending attendance is granted, ' + focus.name + ' would rise to ' + Number(focus.projected.toFixed(1)) + '%.'
    : '';
  return { timing, date, summary, detail, note, ended: days < 0, focus };
}
