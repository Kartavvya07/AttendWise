export type Slot = { kind: 'period' | 'break'; start: string; end: string };

export const defaultTimes: Slot[] = [
  { kind: 'period', start: '08:00', end: '08:55' },
  { kind: 'period', start: '08:55', end: '09:50' },
  { kind: 'break', start: '09:50', end: '10:20' },
  { kind: 'period', start: '10:20', end: '11:15' },
  { kind: 'period', start: '11:15', end: '12:10' },
  { kind: 'period', start: '12:10', end: '13:05' },
  { kind: 'break', start: '13:05', end: '14:00' },
  { kind: 'period', start: '14:00', end: '14:55' },
];

export function timesError(times: Slot[]) {
  const count = times.filter(t => t.kind === 'period').length;
  if (!count || count > 20) return 'Choose 1–20 periods.';
  if (times.length > 40) return 'Too many breaks.';
  for (const [i, time] of times.entries()) {
    if (time.start >= time.end) return 'End time must be after start time.';
    if (i && times[i - 1].end > time.start) return 'Times must be in order without overlaps.';
  }
}

type Entry = { startTime: string; endTime: string };

export function clock(time: string) {
  const [value, suffix] = time.trim().toLowerCase().split(/\s+/);
  const [hours, minutes] = value.split(':');
  const h = suffix ? Number(hours) % 12 + (suffix === 'pm' ? 12 : 0) : Number(hours);
  return String(h).padStart(2, '0') + ':' + minutes;
}

export function overlaps(slot: Slot, entry: Entry) {
  return clock(entry.startTime) < slot.end && clock(entry.endTime) > slot.start;
}

export function availableLengths(times: Slot[], index: number, entries: Entry[]) {
  const lengths: number[] = [];
  for (let i = index; i < index + 3; i++) {
    const slot = times[i];
    if (!slot || slot.kind === 'break' || (i > index && times[i - 1].end !== slot.start)
      || entries.some(entry => overlaps(slot, entry))) break;
    lengths.push(i - index + 1);
  }
  return lengths;
}

// Group entries sharing a grid cell so even two short legacy classes remain selectable.
export function placeClasses<T extends Entry>(times: Slot[], entries: T[]) {
  const groups: { first: number; last: number; classes: T[] }[] = [];
  const outside: T[] = [];
  for (const entry of [...entries].sort((a,b) => clock(a.startTime).localeCompare(clock(b.startTime)))) {
    const indices = times.flatMap((slot, i) => overlaps(slot, entry) ? [i] : []);
    if (!indices.length) {
      outside.push(entry);
      continue;
    }
    const first = indices[0], last = indices[indices.length - 1];
    const previous = groups[groups.length - 1];
    if (previous && previous.last >= first) {
      previous.last = Math.max(previous.last, last);
      previous.classes.push(entry);
    } else groups.push({ first, last, classes: [entry] });
  }
  return { groups, outside };
}
