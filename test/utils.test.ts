import { describe, it, expect } from 'vitest';
import { formatTime12Hour } from '@/lib/utils';

describe('formatTime12Hour', () => {
  it('converts 24-hour times to 12-hour format with AM/PM', () => {
    expect(formatTime12Hour('00:00')).toBe('12:00 AM');
    expect(formatTime12Hour('08:55')).toBe('8:55 AM');
    expect(formatTime12Hour('11:15')).toBe('11:15 AM');
    expect(formatTime12Hour('12:00')).toBe('12:00 PM');
    expect(formatTime12Hour('12:10')).toBe('12:10 PM');
    expect(formatTime12Hour('13:05')).toBe('1:05 PM');
    expect(formatTime12Hour('23:59')).toBe('11:59 PM');
  });

  it('handles seconds and whitespace', () => {
    expect(formatTime12Hour(' 13:05:00 ')).toBe('1:05 PM');
    expect(formatTime12Hour('09:00:30')).toBe('9:00 AM');
  });

  it('normalizes already-12-hour strings and preserves invalid strings', () => {
    expect(formatTime12Hour('1:05 pm')).toBe('1:05 PM');
    expect(formatTime12Hour('12:10 AM')).toBe('12:10 AM');
    expect(formatTime12Hour('')).toBe('');
    expect(formatTime12Hour('25:00')).toBe('25:00');
  });
});
