import { useState } from 'react';
import { attendanceToday } from '@/lib/attendanceDate';
import { useAttendance, type ServerSemester } from '@/lib/useAttendance';
import { api } from '@/src/lib/api';
import { Button } from './ui/button';

export function AttendanceCheck({ term, compact = false }: { term: ServerSemester; compact?: boolean }) {
  const { refreshData } = useAttendance();
  const [checkpoint, setCheckpoint] = useState(Boolean(term.nextCheckpoint));
  const [date, setDate] = useState(term.nextCheckpoint ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const today = attendanceToday();
  return (
    <form className="space-y-3 text-sm" onSubmit={async e => {
      e.preventDefault();
      setSaving(true);
      setError('');
      try {
        await api.patch('/api/semesters/' + term.id, { nextCheckpoint: checkpoint ? date : null });
        await refreshData(term.id);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not save the checkpoint.');
      } finally { setSaving(false); }
    }}>
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1">When is attendance checked?
          <select value={checkpoint ? 'checkpoint' : 'end'} onChange={e => setCheckpoint(e.target.value === 'checkpoint')}>
            <option value="end">Semester end</option>
            <option value="checkpoint">Checkpoints</option>
          </select>
        </label>
        {checkpoint && <label className="grid gap-1">Next checkpoint
          <input type="date" required min={today > term.startDate ? today : term.startDate}
            max={term.lastWorkingDay ?? term.endDate} value={date} onChange={e => setDate(e.target.value)} />
        </label>}
        <Button type="submit" disabled={saving || (checkpoint ? date : null) === (term.nextCheckpoint ?? null)}>
          {saving ? 'Saving…' : 'Save timing'}
        </Button>
      </div>
      {!compact && <p className="text-muted-foreground">Applies to all subjects in {term.name}. Use your college’s attendance policy.</p>}
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
