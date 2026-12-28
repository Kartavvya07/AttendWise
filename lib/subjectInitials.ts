// Match the department's timetable when its abbreviation differs from the initials.
const aliases: Record<string, string> = {
  'database management systems': 'DBMS',
  'digital logic and computer organization': 'DLC',
  'object-oriented java programming laboratory': 'OOP',
  'seminar / workshop / proctor meet': 'SEM',
  'dip-math(a)': 'DM(A)',
  'artificial intelligence and machine learning': 'AI/ML',
};

export function subjectInitials(name: string, type?: string) {
  const clean = name.trim().replace(/\s+\(?lab(?:oratory)?\)?$/i, '').trim();
  const words = clean.split(/[\s\-/]+/).filter(word => word && !/^(and|the|of|in|for|to|&)$/i.test(word));
  const initials = aliases[name.trim().toLowerCase()] ?? (words.length > 1
    ? words.map(word => Array.from(word)[0]).join('').toUpperCase()
    : clean.slice(0, 5).toUpperCase());
  const lab = type === 'Lab' || /\blab(oratory)?\b/i.test(name);
  return initials + (lab ? ' Lab' : type === 'Tutorial' ? ' T' : '');
}
