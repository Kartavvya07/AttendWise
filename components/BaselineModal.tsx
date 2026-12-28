import { attendanceToday } from '@/lib/attendanceDate';
import { useAttendance } from '@/lib/useAttendance';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';
import { useState } from 'react';
import type React from 'react';
import { ShieldCheck, Calendar, X, Loader2, AlertTriangle, CheckCircle2, History, Clock } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { api } from '@/src/lib/api';

export type BaselineMethod =
  | 'exact_counts'
  | 'percentage_only'
  | 'historical_reconstruction'
  | 'start_from_today';

interface Props {
  subjectId: string;
  subjectName: string;
  isOpen: boolean;
  onClose: () => void;
  onBaselineSaved: () => void;
}

const METHODS: Array<{
  id: BaselineMethod;
  label: string;
  desc: string;
  badge: string;
  badgeClass: string;
  icon: typeof ShieldCheck;
}> = [
  {
    id: 'exact_counts',
    label: 'Exact Counts',
    desc: 'I know the exact total classes conducted and how many I attended.',
    badge: 'Verified',
    badgeClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300',
    icon: ShieldCheck,
  },
  {
    id: 'percentage_only',
    label: 'Percentage Only',
    desc: 'I only have a percentage from my portal (no count of classes).',
    badge: 'Percentage Only',
    badgeClass: 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300',
    icon: AlertTriangle,
  },
  {
    id: 'historical_reconstruction',
    label: 'Class history',
    desc: 'Entering past classes estimated from notes or timetable records.',
    badge: 'Estimated',
    badgeClass: 'bg-blue-100 text-blue-800 dark:bg-blue-950/50 dark:text-blue-300',
    icon: History,
  },
  {
    id: 'start_from_today',
    label: 'Start From Today',
    desc: 'No prior history. Start attendance calculation clean from today.',
    badge: 'Unverified',
    badgeClass: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
    icon: Clock,
  },
];

export function BaselineModal({
  subjectId,
  subjectName,
  isOpen,
  onClose,
  onBaselineSaved,
}: Props) {
  const { activeSemester } = useAttendance();
  const cutoff = activeSemester?.lastWorkingDay;
  const today = attendanceToday();
  const [method, setMethod] = useState<BaselineMethod>('exact_counts');
  const [attended, setAttended] = useState('');
  const [conducted, setConducted] = useState('');
  const [percentage, setPercentage] = useState('');
  const [effectiveDate, setEffectiveDate] = useState(cutoff && today > cutoff ? cutoff : today);
  const [sourceType, setSourceType] = useState<'manual_entry' | 'portal_import' | 'estimate'>('manual_entry');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  function validate(): string | null {
    if (method === 'exact_counts' || method === 'historical_reconstruction') {
      const a = Number(attended);
      const c = Number(conducted);
      if (!Number.isInteger(a) || a < 0) return 'Attended units must be a non-negative whole number.';
      if (!Number.isInteger(c) || c <= 0) return 'Conducted units must be a positive whole number.';
      if (a > c) return 'Attended units cannot exceed conducted units.';
    }
    if (method === 'percentage_only') {
      const p = Number(percentage);
      if (Number.isNaN(p) || p < 0 || p > 100) return 'Percentage must be between 0 and 100.';
    }
    if (!effectiveDate || !/^\d{4}-\d{2}-\d{2}$/.test(effectiveDate)) {
      return 'Please provide a valid effective date (YYYY-MM-DD).';
    }
    return null;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }

    setIsSubmitting(true);
    setError(null);

    const payload: {
      baselineMethod: BaselineMethod;
      effectiveDate: string;
      sourceType: 'manual_entry' | 'portal_import' | 'estimate';
      confidenceLevel: 'verified' | 'estimated' | 'unverified';
      attendedUnits?: number;
      conductedUnits?: number;
      reportedPercentage?: number;
      notes?: string;
    } = {
      baselineMethod: method,
      effectiveDate,
      sourceType,
      confidenceLevel:
        method === 'exact_counts'
          ? 'verified'
          : method === 'start_from_today'
          ? 'unverified'
          : 'estimated',
      notes: notes.trim() || undefined,
    };

    if (method === 'exact_counts' || method === 'historical_reconstruction') {
      payload.attendedUnits = Number(attended);
      payload.conductedUnits = Number(conducted);
      payload.reportedPercentage = (Number(attended) / Number(conducted)) * 100;
    } else if (method === 'percentage_only') {
      payload.reportedPercentage = Number(percentage);
      // Strictly do not fabricate attendedUnits or conductedUnits
    } else if (method === 'start_from_today') {
      payload.attendedUnits = 0;
      payload.conductedUnits = 0;
      payload.reportedPercentage = 100;
    }

    try {
      await api.post(`/api/subjects/${subjectId}/baselines`, payload);
      onBaselineSaved();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to save baseline');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={open => { if (!open && !isSubmitting) onClose(); }}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Set Attendance Baseline</DialogTitle>
          <p className="text-sm text-muted-foreground">{subjectName}</p>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div role="alert" className="p-3 text-sm bg-red-50 dark:bg-red-950/30 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-900 rounded-lg flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Baseline method selector cards */}
          <div className="space-y-2">
            <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Starting attendance
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {METHODS.map((m) => {
                const isSelected = method === m.id;
                const Icon = m.icon;
                return (
                  <button type="button" aria-pressed={isSelected}
                    key={m.id}
                    onClick={() => {
                      setMethod(m.id);
                      setError(null);
                    }}
                    className={`cursor-pointer border rounded-lg p-3.5 transition-all text-left flex flex-col justify-between ${
                      isSelected
                        ? 'border-teal-800 bg-secondary'
                        : 'border-border hover:border-muted-foreground/30 hover:bg-muted/30'
                    }`}
                  >
                    <span>
                      <span className="flex items-center justify-between mb-1.5">
                        <span className="flex items-center gap-2 font-semibold text-sm">
                          <Icon className={`w-4 h-4 ${isSelected ? 'text-teal-900' : 'text-muted-foreground'}`} />
                          <span>{m.label}</span>
                        </span>
                        <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium ${m.badgeClass}`}>
                          {m.badge}
                        </span>
                      </span>
                      <span className="text-xs text-muted-foreground leading-relaxed">{m.desc}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Conditional Input Fields */}
          {(method === 'exact_counts' || method === 'historical_reconstruction') && (
            <div className="field-grid">
              <div>
                <label htmlFor="Baseline-0" className="text-xs font-medium text-foreground block mb-1">
                  Classes Attended *
                </label>
                <input id="Baseline-0"
                  type="number"
                  min="0"
                  step="1"
                  required
                  placeholder="e.g. 26"
                  value={attended}
                  onChange={(e) => setAttended(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-md border bg-background focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
              <div>
                <label htmlFor="Baseline-1" className="text-xs font-medium text-foreground block mb-1">
                  Total Conducted *
                </label>
                <input id="Baseline-1"
                  type="number"
                  min="1"
                  step="1"
                  required
                  placeholder="e.g. 32"
                  value={conducted}
                  onChange={(e) => setConducted(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-md border bg-background focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
            </div>
          )}

          {method === 'percentage_only' && (
            <div className="bg-amber-50/50 dark:bg-amber-950/20 p-4 rounded-lg border border-amber-200/60 dark:border-amber-900/40 space-y-3">
              <div>
                <label className="text-xs font-medium text-foreground block mb-1">
                  Reported Attendance Percentage *
                </label>
                <div className="relative">
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    required
                    placeholder="e.g. 81.25"
                    value={percentage}
                    onChange={(e) => setPercentage(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-md border bg-background focus:outline-none focus:ring-2 focus:ring-primary pr-8"
                  />
                  <span className="absolute right-3 top-2 text-sm text-muted-foreground font-semibold">%</span>
                </div>
              </div>
              <p className="text-xs text-amber-700 dark:text-amber-400">
                Notice: Exact counts are not fabricated. Bunk allowance and needed-classes projections
                will remain safely bounded until exact counts are supplied.
              </p>
            </div>
          )}

          {method === 'start_from_today' && (
            <div className="p-3.5 bg-muted/40 rounded-lg border text-xs text-muted-foreground space-y-1">
              <p className="font-medium text-foreground">Clean Start</p>
              <p>
                Calculations will track strictly from new class sessions recorded after today. Prior
                history will be marked as non-attributable.
              </p>
            </div>
          )}

          {/* Effective Date & Source */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="Baseline-2" className="text-xs font-medium text-foreground block mb-1">
                Effective / Valid Through Date *
              </label>
              <input id="Baseline-2"
                type="date" max={cutoff && cutoff < today ? cutoff : today}
                required
                value={effectiveDate}
                onChange={(e) => setEffectiveDate(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-md border bg-background focus:outline-none focus:ring-2 focus:ring-primary"
              />
              <p className="text-xs text-muted-foreground mt-1">
                Classes on or before this date will not be double-counted.
              </p>
            </div>
            <div>
              <label htmlFor="Baseline-3" className="text-xs font-medium text-foreground block mb-1">
                Source Type
              </label>
              <select id="Baseline-3"
                value={sourceType}
                onChange={(e) => setSourceType(e.target.value as any)}
                className="w-full px-3 py-2 text-sm rounded-md border bg-background focus:outline-none focus:ring-2 focus:ring-primary"
              >
                <option value="manual_entry">Student Notes / Manual Entry</option>
                <option value="portal_import">Official College Portal</option>
                <option value="estimate">Approximate Estimate</option>
              </select>
            </div>
          </div>

          {/* Notes */}
          <div>
            <label htmlFor="Baseline-4" className="text-xs font-medium text-foreground block mb-1">
              Notes (Optional)
            </label>
            <input id="Baseline-4"
              type="text"
              placeholder="e.g. Verified against ERP portal on 25 Oct"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-md border bg-background focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>

          {/* Actions */}
          <div className="form-actions">
            <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting} className="gap-2">
              {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
              Save Baseline
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
