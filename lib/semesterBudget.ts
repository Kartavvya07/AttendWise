export interface BudgetEstimates {
  expectedClasses?: number | null;
  checkpointEstimate?: { date: string; total: number } | null;
}

// Imported lab baselines contain units only. Later meetings count once even
// when their recorded duration differs from the subject's usual weight.
export function completedMeetings(baseline: { effectiveDate: string; conductedUnits?: number }, weight: number,
  sessions: { sessionDate: string; status: string; outcome: string }[]) {
  const later = sessions.filter(s => s.sessionDate > baseline.effectiveDate && s.status === 'conducted'
    && (s.outcome === 'attended' || s.outcome === 'absent'));
  return Math.ceil((baseline.conductedUnits ?? 0) / weight) + later.length;
}

export function budgetWindow(term: {
  startDate: string; endDate: string; lastWorkingDay?: string | null; nextCheckpoint?: string | null;
}, today: string, estimates: BudgetEstimates) {
  const end = term.lastWorkingDay ?? term.endDate;
  const checkpoint = term.nextCheckpoint;
  const first = today < term.startDate ? term.startDate : today;
  const until = checkpoint ?? end;
  const manual = checkpoint
    ? estimates.checkpointEstimate?.date === checkpoint ? estimates.checkpointEstimate.total : null
    : estimates.expectedClasses ?? null;
  return { first, until, manual, ended: today > end, invalid: until < first || until > end };
}

export function semesterBudget(attended: number, conducted: number, weight: number, target: number, remaining: number) {
  // Use hundredths of a percent so an exact threshold never costs an extra class.
  const finalUnits = conducted + remaining * weight;
  const required = Math.ceil((finalUnits * Math.round(target * 100) - attended * 10000) / (weight * 10000));
  return {
    skips: Math.max(0, Math.min(remaining, remaining - required)),
    reachable: required <= remaining,
    belowAfterSkip: remaining > 0 && attended * 10000 < (conducted + weight) * Math.round(target * 100),
  };
}
