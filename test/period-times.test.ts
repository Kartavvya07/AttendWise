import { describe, expect, it } from 'vitest';
import { availableLengths, defaultTimes, placeClasses, timesError } from '../lib/periodTimes';

describe('period grid', () => {
  it('starts with six 55-minute periods and two breaks', () => {
    expect(timesError(defaultTimes)).toBeUndefined();
    expect(defaultTimes.filter(s => s.kind === 'period').map(s => s.start))
      .toEqual(['08:00','08:55','10:20','11:15','12:10','14:00']);
    expect(defaultTimes.at(-1)?.end).toBe('14:55');
  });

  it('stops at breaks, existing bookings and the end of the day', () => {
    expect(availableLengths(defaultTimes, 0, [])).toEqual([1,2]);
    expect(availableLengths(defaultTimes, 3, [])).toEqual([1,2,3]);
    expect(availableLengths(defaultTimes, 7, [])).toEqual([1]);
    expect(availableLengths(defaultTimes, 3, [{startTime:'11:20',endTime:'12:00'}])).toEqual([1]);
  });

  it('keeps short, off-grid, multi-period and after-hours classes selectable', () => {
    const a = {startTime:'8:00 AM',endTime:'8:20 AM'};
    const b = {startTime:'08:30:00',endTime:'10:00:00'};
    const c = {startTime:'10:20',endTime:'13:05'};
    const d = {startTime:'3:00 PM',endTime:'4:00 PM'};
    expect(placeClasses(defaultTimes, [d,b,c,a])).toEqual({
      groups: [{first:0,last:2,classes:[a,b]}, {first:3,last:5,classes:[c]}], outside:[d],
    });
  });
});
