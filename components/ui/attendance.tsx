import { AlertTriangle, CheckCircle2, CircleDashed, ShieldAlert } from 'lucide-react';
import type { SubjectStats } from '@/lib/useAttendance';

export const levels = {
  danger: { label: 'Below target', tone: 'bg-rose-50 text-rose-900', bar: 'bg-rose-600', icon: ShieldAlert },
  warning: { label: 'At limit', tone: 'bg-amber-50 text-amber-900', bar: 'bg-amber-600', icon: AlertTriangle },
  safe: { label: 'Safe', tone: 'bg-emerald-50 text-emerald-900', bar: 'bg-emerald-700', icon: CheckCircle2 },
  unknown: { label: 'No records', tone: 'bg-muted text-muted-foreground', bar: 'bg-muted', icon: CircleDashed },
};
export type Level = keyof typeof levels;
export function attendanceLevel(percentage: number, required: number, personal?: number | null, classes?: number): Level {
  if (percentage < required) return 'danger';
  if (classes != null) return classes < 1 ? 'warning' : 'safe';
  if (percentage - required < 5 || (personal != null && percentage < personal)) return 'warning';
  return 'safe';
}
export function level(s: SubjectStats): Level {
  return !s.total && !s.isPercentageOnly ? 'unknown' : attendanceLevel(s.percentage, s.requiredThreshold, null, s.isPercentageOnly ? undefined : Math.floor(s.canMiss / (s.unitWeight || 1)));
}

export function advice(s: SubjectStats) {
  if (level(s) === 'unknown') return 'Record your first class or set a baseline.';
  if (s.isPercentageOnly) return 'Estimated percentage. Add class counts for a recovery plan.';
  const count = s.needed == null ? null : Math.ceil(s.needed / (s.unitWeight || 1));

  if (count && count > 0) return `Attend the next ${count} ${count === 1 ? 'class' : 'classes'} to reach ${s.targetPercentage}%.`;
  if (level(s) === 'danger' && s.targetPercentage === 100) return 'Past absences prevent a 100% result. Review your target.';
  if (level(s) === 'danger') return 'Review your attendance and target for this subject.';
  const remaining = Math.floor(s.canMiss / (s.unitWeight || 1));
  if (!remaining) return 'Missing the next class would put you below target.';
  return `You can miss ${remaining} ${remaining === 1 ? 'class' : 'classes'} and stay at or above target.`;
}
export function StatusBadge({ status }: {status: Level}) {
  const { label, tone, icon: Icon } = levels[status];
  return <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${tone}`}><Icon className="size-4" />{label}</span>;
}
export function AttendanceSummary({subject}: {subject: SubjectStats}) {
  const status = level(subject);
  return <div className="space-y-2">
    <div className="flex flex-wrap items-baseline gap-x-2 tabular-nums">
      <strong className="text-[32px] leading-[38px] tracking-tight">{status === 'unknown' ? '—' : Number(subject.percentage.toFixed(1)) + '%'}</strong>
      {subject.total > 0 && <span className="text-sm text-muted-foreground">{subject.attended}/{subject.total}</span>}
    </div>
    <p className="text-sm leading-relaxed">{advice(subject)}</p>
  </div>;
}

// Subject colors are a display preference on this device, separate from risk status.
export const subjectColors = ['#3b82f6', '#0ea5e9', '#10b981', '#14b8a6', '#8b5cf6', '#f59e0b', '#ef4444', '#ec4899'];
export function SubjectAccent({ id }: {id: string}) {
  let accent: string | null = null;
  try { accent = localStorage.getItem('subject-accent:' + id); } catch { /* Storage may be disabled. */ }
  return accent && subjectColors.includes(accent)
    ? <span aria-hidden="true" className="me-2 inline-block size-2.5 rounded-full" style={{ backgroundColor: accent }} />
    : null;
}


const percentageColor = {
  danger: 'text-rose-800', warning: 'text-amber-800', safe: 'text-emerald-800', unknown: 'text-muted-foreground',
};

export function SubjectLine({name, percentage, status}: {name: string; percentage: number; status: Level}) {
  return <span className="flex w-full items-center justify-between gap-3 text-start">
    <span className="min-w-0 wrap-anywhere text-base font-medium leading-snug">{name}</span>
    <span className={'shrink-0 text-xl font-bold tabular-nums tracking-tight ' + percentageColor[status]}>
      {status === 'unknown' ? '—' : Number(percentage.toFixed(1)) + '%'}
      <span className="sr-only"> {levels[status].label}</span>
    </span>
  </span>;
}
