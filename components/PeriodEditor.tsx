import { useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';
import { defaultTimes, timesError, type Slot } from '@/lib/periodTimes';
import { useAttendance } from '@/lib/useAttendance';
import { api } from '@/src/lib/api';

export function PeriodEditor({ times, initialSlot, onClose }: {
  times: Slot[]; initialSlot: number; onClose: () => void;
}) {
  const { activeSemesterId, refreshData } = useAttendance();
  const startInput = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState(times);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  function append(kind: Slot['kind']) {
    const start = draft.at(-1)?.end || '08:00';
    const [h, m] = start.split(':').map(Number);
    const end = Math.min(1439, h * 60 + m + (kind === 'break' ? 15 : 55));
    setDraft([...draft, { kind, start, end: String(Math.floor(end / 60)).padStart(2, '0') + ':' + String(end % 60).padStart(2, '0') }]);
  }

  async function save() {
    const periodTimes = [...draft].sort((a, b) => a.start.localeCompare(b.start));
    const issue = timesError(periodTimes);
    if (issue || !activeSemesterId) return setError(issue || 'Select a semester.');
    setSaving(true);
    try {
      await api.patch('/api/semesters/' + activeSemesterId, { periodTimes });
      await refreshData(activeSemesterId);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save period times.');
    } finally {
      setSaving(false);
    }
  }

  let period = 0;
  return <Dialog open onOpenChange={next => { if (!next && !saving) onClose(); }}>
    <DialogContent className="sm:max-w-md" initialFocus={() => {
      startInput.current?.scrollIntoView({ block: 'nearest' });
      return startInput.current;
    }}>
      <DialogHeader><DialogTitle>Period times</DialogTitle></DialogHeader>
      <form onSubmit={e => { e.preventDefault(); void save(); }} className="space-y-4">
        <fieldset disabled={saving} className="grid min-w-0 grid-cols-[auto_1fr_1fr_36px] items-center gap-x-1.5 gap-y-2 sm:gap-x-3">
          <span /><span className="text-xs text-muted-foreground">Start</span><span className="text-xs text-muted-foreground">End</span><span />
          {draft.map((slot, i) => {
            const label = slot.kind === 'break' ? 'Break' : 'P' + ++period;
            return <div key={i} className="contents">
              <span className={slot.kind === 'break' ? 'text-muted-foreground' : 'font-semibold'}>{label}</span>
              {(['start','end'] as const).map(field => <input key={field} aria-label={label + ' ' + field}
                ref={i === initialSlot && field === 'start' ? startInput : undefined}
                type="time" required className="w-full px-1! tabular-nums max-sm:text-sm! max-sm:[&::-webkit-calendar-picker-indicator]:hidden" value={slot[field]}
                onChange={e => setDraft(draft.map((s,j) => i === j ? { ...s, [field]: e.target.value } : s))} />)}
              <button type="button" aria-label={'Remove ' + label} className="grid h-11 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-destructive"
                onClick={() => setDraft(draft.filter((_,j) => i !== j))}><Trash2 className="size-4" /></button>
            </div>;
          })}
        </fieldset>
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" disabled={saving} onClick={() => append('period')}><Plus />Period</Button>
          <Button type="button" variant="outline" size="sm" disabled={saving} onClick={() => append('break')}><Plus />Break</Button>
        </div>
        {error && <p role="alert">{error}</p>}
        <div className="flex justify-between border-t pt-3">
          <Button variant="ghost" type="button" disabled={saving} onClick={() => setDraft(defaultTimes)}>Reset to defaults</Button>
          <Button type="submit" disabled={saving}>Save</Button>
        </div>
      </form>
    </DialogContent>
  </Dialog>;
}
