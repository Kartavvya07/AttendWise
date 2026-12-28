const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function isoDate(year: number, month: number, day: number) {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() + 1 !== month || date.getUTCDate() !== day) return '';
  return date.toISOString().slice(0, 10);
}

// Only use dates connected to event wording. Leave unlabeled and conflicting dates for review.
export function certificateDates(raw: string) {
  const text = raw.normalize('NFKC').toLowerCase()
    .replace(/(\d)\s*(?:st|nd|rd|th)\b/g, '$1')
    .replace(/[,–—]/g, c => c === ',' ? ' ' : '-')
    .replace(/\s+/g, ' ')
    .replace(/\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\b/g,
      month => '#' + (months.indexOf(month.slice(0, 3)) + 1))
    .replace(/#(\d+)\.?\s+(\d{1,2})\s+(\d{4})\b/g, '$2/$1/$3')
    .replace(/(\d{1,2})[ -]+#(\d+)\.?[ -]+(\d{4})\b/g, '$1/$2/$3')
    .replace(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/g, '$3/$2/$1')
    .replace(/\b(\d{1,2})\s*(?:-|to)\s*(\d{1,2}\/\d{1,2}\/\d{4})\b/g, '$1 to $2');
  const dates = new Set<string>();
  let lastEnd = -1;
  for (const match of text.matchAll(/\b(\d{1,2})(?:\s+to\s+(\d{1,2}))?[./-](\d{1,2})[./-](\d{4})\b/g)) {
    const before = text.slice(Math.max(0, match.index - 100), match.index).trim();
    const continuation = lastEnd >= 0 && /^(?:-|to|until|through)$/.test(text.slice(lastEnd, match.index).trim());
    if (!continuation && !/\b(?:on|from|held|conducted|organized|organised|event dates?|dates? of (?:the )?event)\s*(?:the\s*)?[:\-]?$/.test(before)) continue;
    if (/\b(?:issued?|printed|signed|awarded|expires?|expiry|generated|dated|valid)\s*(?:date\s*)?(?:on|from)?\s*[:\-]?$/.test(before)) continue;
    const [, first, last, month, year] = match;
    const start = isoDate(+year, +month, +first);
    const end = last ? isoDate(+year, +month, +last) : start;
    if (!start || !end || end < start || (dates.size && !continuation && !dates.has(start))) return;
    dates.add(start);
    dates.add(end);
    lastEnd = match.index + match[0].length;
  }
  const [startDate, endDate] = dates;
  if (startDate && dates.size <= 2 && (!endDate || endDate >= startDate)) return { startDate, endDate: endDate || null };
}
