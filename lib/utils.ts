import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatTime12Hour(timeStr: string): string {
  const trimmed = timeStr.trim();
  if (!trimmed) return timeStr;

  const match24 = trimmed.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (match24) {
    const hours = parseInt(match24[1], 10);
    const minutes = parseInt(match24[2], 10);
    if (hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59) {
      const period = hours >= 12 ? 'PM' : 'AM';
      const hour12 = hours % 12 || 12;
      return `${hour12}:${String(minutes).padStart(2, '0')} ${period}`;
    }
    return timeStr;
  }

  const match12 = trimmed.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*([aApP][mM])$/);
  if (match12) {
    const hours = parseInt(match12[1], 10);
    const minutes = parseInt(match12[2], 10);
    if (hours >= 1 && hours <= 12 && minutes >= 0 && minutes <= 59) {
      return `${hours}:${String(minutes).padStart(2, '0')} ${match12[3].toUpperCase()}`;
    }
  }

  return timeStr;
}
