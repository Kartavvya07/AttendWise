import { useState, useEffect, useRef, useMemo } from 'react';
import type React from 'react';
import { useAttendance, type ServerTimetableEntry } from '@/lib/useAttendance';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Clock, MapPin, AlertCircle, Trash2, BookOpen, Layers } from 'lucide-react';

interface TimetableModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialEntry?: ServerTimetableEntry | null;
  defaultDayOfWeek?: number;
}

const DAYS_OF_WEEK = [
  { value: 1, label: 'Mon', full: 'Monday' },
  { value: 2, label: 'Tue', full: 'Tuesday' },
  { value: 3, label: 'Wed', full: 'Wednesday' },
  { value: 4, label: 'Thu', full: 'Thursday' },
  { value: 5, label: 'Fri', full: 'Friday' },
  { value: 6, label: 'Sat', full: 'Saturday' },
  { value: 0, label: 'Sun', full: 'Sunday' },
];

export function TimetableModal({
  isOpen,
  onClose,
  initialEntry,
  defaultDayOfWeek = 1,
}: TimetableModalProps) {
  const {
    activeSemesterId,
    activeSemesterName,
    serverSubjects,
    subjects,
    createTimetableEntry,
    updateTimetableEntry,
    deleteTimetableEntry,
  } = useAttendance();

  const isEditing = Boolean(initialEntry);

  const [subjectId, setSubjectId] = useState('');
  const [dayOfWeek, setDayOfWeek] = useState<number>(defaultDayOfWeek);
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('09:55');
  const [room, setRoom] = useState('');
  const [sessionType, setSessionType] = useState<'Theory' | 'Lab' | 'Tutorial' | 'Seminar'>('Theory');
  const [periodNumber, setPeriodNumber] = useState(1);
  const [notes, setNotes] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const prevOpenRef = useRef(false);

  // Available subjects for current semester
  const availableSubjects = useMemo(() => {
    return serverSubjects.length > 0 ? serverSubjects : subjects;
  }, [serverSubjects, subjects]);

  useEffect(() => {
    if (isOpen && !prevOpenRef.current) {
      if (initialEntry) {
        setSubjectId(initialEntry.subjectId);
        setDayOfWeek(initialEntry.dayOfWeek ?? initialEntry.day ?? 1);
        setStartTime(initialEntry.startTime);
        setEndTime(initialEntry.endTime);
        setRoom(initialEntry.room || '');
        setSessionType(initialEntry.sessionType || 'Theory');
        setPeriodNumber(initialEntry.periodNumber || 1);
        setNotes(initialEntry.notes || '');
      } else {
        setSubjectId(availableSubjects[0]?.id || '');
        setDayOfWeek(defaultDayOfWeek);
        setStartTime('09:00');
        setEndTime('09:55');
        setRoom('');
        setSessionType('Theory');
        setPeriodNumber(1);
        setNotes('');
      }
      setErrorMessage(null);
      setConfirmDelete(false);
    } else if (isOpen && !subjectId && availableSubjects.length > 0 && !initialEntry) {
      setSubjectId(availableSubjects[0].id);
    }
    prevOpenRef.current = isOpen;
  }, [isOpen, initialEntry, defaultDayOfWeek, availableSubjects, subjectId]);

  function parseTimeToMinutes(timeStr: string): number | null {
    if (!timeStr) return null;
    const match24 = timeStr.trim().match(/^(\d{1,2}):(\d{2})$/);
    if (match24) {
      return parseInt(match24[1], 10) * 60 + parseInt(match24[2], 10);
    }
    const match12 = timeStr.trim().match(/^(\d{1,2}):(\d{2})\s*([aApP][mM])$/i);
    if (match12) {
      let h = parseInt(match12[1], 10);
      const m = parseInt(match12[2], 10);
      const meridian = match12[3].toUpperCase();
      if (meridian === 'AM' && h === 12) h = 0;
      if (meridian === 'PM' && h !== 12) h += 12;
      return h * 60 + m;
    }
    return null;
  }

  // Quick duration helper: calculates end time based on start time + minutes
  const applyDuration = (minutes: number) => {
    const startMins = parseTimeToMinutes(startTime);
    if (startMins === null) return;
    let totalMins = startMins + minutes;
    // Clamp to 23:59 max
    totalMins = Math.min(totalMins, 23 * 60 + 59);
    const endH = Math.floor(totalMins / 60)
      .toString()
      .padStart(2, '0');
    const endM = (totalMins % 60).toString().padStart(2, '0');
    setEndTime(`${endH}:${endM}`);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!subjectId) {
      setErrorMessage('Please select a subject.');
      return;
    }

    if (!startTime || !endTime) {
      setErrorMessage('Start and end times are required.');
      return;
    }

    const startMinutes = parseTimeToMinutes(startTime);
    const endMinutes = parseTimeToMinutes(endTime);
    if (startMinutes === null || endMinutes === null) {
      setErrorMessage('Start and end times must be valid times (e.g. 09:00 or 09:00 AM).');
      return;
    }

    if (endMinutes <= startMinutes) {
      setErrorMessage('End time must be later than start time.');
      return;
    }

    if (!activeSemesterId) {
      setErrorMessage('No active semester selected. Please create or activate a semester first.');
      return;
    }

    setIsSubmitting(true);
    try {
      if (isEditing && initialEntry) {
        const result = await updateTimetableEntry(initialEntry.id, {
          semesterId: activeSemesterId,
          subjectId,
          dayOfWeek,
          startTime,
          endTime,
          room: room.trim() || null,
          sessionType,
          periodNumber: Number(periodNumber) || 1,
          notes: notes.trim() || null,
        });

        if (!result.success) {
          setErrorMessage(result.error || 'Failed to update timetable entry.');
          return;
        }
      } else {
        const result = await createTimetableEntry({
          semesterId: activeSemesterId,
          subjectId,
          dayOfWeek,
          startTime,
          endTime,
          room: room.trim() || null,
          sessionType,
          periodNumber: Number(periodNumber) || 1,
          notes: notes.trim() || null,
        });

        if (!result.success) {
          setErrorMessage(result.error || 'Failed to create timetable entry.');
          return;
        }
      }

      onClose();
    } catch (err: any) {
      setErrorMessage(err.message || 'An unexpected error occurred.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!initialEntry) return;

    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await deleteTimetableEntry(initialEntry.id);
      if (!result.success) {
        setErrorMessage(result.error || 'Failed to delete timetable entry.');
        return;
      }
      onClose();
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to delete timetable entry.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[500px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-xl font-semibold">
            <Clock className="w-5 h-5 text-primary" />
            {isEditing ? 'Edit Recurring Class Slot' : 'Add Recurring Class Slot'}
          </DialogTitle>
          {activeSemesterName && (
            <p className="text-xs text-muted-foreground mt-0.5">
              Semester: <span className="font-medium text-foreground">{activeSemesterName}</span>
            </p>
          )}
        </DialogHeader>

        {errorMessage && (
          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-400 border border-red-200 dark:border-red-900 text-xs">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="flex-1 font-medium">{errorMessage}</div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 pt-1">
          {/* Day of Week Selector */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold">Day of Week</label>
            <div className="grid grid-cols-7 gap-1">
              {DAYS_OF_WEEK.map((d) => (
                <button
                  type="button"
                  key={d.value}
                  onClick={() => setDayOfWeek(d.value)}
                  className={`py-2 px-1 text-xs font-medium rounded-md border transition-all text-center ${
                    dayOfWeek === d.value
                      ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                      : 'bg-background hover:bg-muted text-muted-foreground hover:text-foreground border-border'
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>

          {/* Subject Dropdown */}
          <div className="space-y-1.5">
            <label htmlFor="tt-subject" className="text-xs font-semibold flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5" />
              Subject
            </label>
            <select
              id="tt-subject"
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
              className="w-full h-10 px-3 py-2 text-sm rounded-md border border-input bg-background focus:outline-hidden focus:ring-2 focus:ring-ring"
              required
            >
              {availableSubjects.length === 0 ? (
                <option value="">No subjects found in this semester</option>
              ) : (
                availableSubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} {(s as any).code ? `(${(s as any).code})` : ''} — {s.type}
                  </option>
                ))
              )}
            </select>
          </div>

          {/* Time Inputs & Duration Helpers */}
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="tt-start-time" className="text-xs font-semibold">
                  Start Time
                </label>
                <Input
                  id="tt-start-time"
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="font-mono text-sm"
                  required
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="tt-end-time" className="text-xs font-semibold">
                  End Time
                </label>
                <Input
                  id="tt-end-time"
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="font-mono text-sm"
                  required
                />
              </div>
            </div>

            {/* Quick duration presets */}
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[11px] text-muted-foreground mr-1">Quick Duration:</span>
              {[
                { label: '+45m', mins: 45 },
                { label: '+50m', mins: 50 },
                { label: '+55m', mins: 55 },
                { label: '+1h', mins: 60 },
                { label: '+1h 50m (Lab)', mins: 110 },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => applyDuration(preset.mins)}
                  className="px-2 py-0.5 text-[11px] font-medium rounded-sm bg-muted hover:bg-muted/80 text-muted-foreground hover:text-foreground border border-border/60 transition-colors"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Session Type & Period Slot */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="tt-session-type" className="text-xs font-semibold flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5" />
                Session Type
              </label>
              <select
                id="tt-session-type"
                value={sessionType}
                onChange={(e) => setSessionType(e.target.value as any)}
                className="w-full h-10 px-3 py-2 text-sm rounded-md border border-input bg-background focus:outline-hidden focus:ring-2 focus:ring-ring"
              >
                <option value="Theory">Theory</option>
                <option value="Lab">Lab / Practical</option>
                <option value="Tutorial">Tutorial</option>
                <option value="Seminar">Seminar</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="tt-period-number" className="text-xs font-semibold">
                Period Slot #
              </label>
              <Input
                id="tt-period-number"
                type="number"
                min={1}
                max={20}
                value={periodNumber}
                onChange={(e) => setPeriodNumber(parseInt(e.target.value, 10) || 1)}
                className="text-sm"
              />
            </div>
          </div>

          {/* Room / Location */}
          <div className="space-y-1.5">
            <label htmlFor="tt-room" className="text-xs font-semibold flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5" />
              Room or Location (Optional)
            </label>
            <Input
              id="tt-room"
              placeholder="e.g. Room 302, Physics Lab B, Hall 1"
              value={room}
              onChange={(e) => setRoom(e.target.value)}
              className="text-sm"
              maxLength={50}
            />
          </div>

          {/* Optional Notes */}
          <div className="space-y-1.5">
            <label htmlFor="tt-notes" className="text-xs font-semibold">
              Notes (Optional)
            </label>
            <Input
              id="tt-notes"
              placeholder="e.g. Bring lab coat, alternating weeks"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="text-sm"
              maxLength={200}
            />
          </div>

          <DialogFooter className="pt-2 sm:justify-between items-center gap-2">
            {isEditing ? (
              <Button
                type="button"
                variant={confirmDelete ? 'destructive' : 'outline'}
                size="sm"
                onClick={handleDelete}
                disabled={isSubmitting}
                className="gap-1.5 text-xs text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/40"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {confirmDelete ? 'Confirm Delete?' : 'Delete'}
              </Button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={onClose} disabled={isSubmitting}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={isSubmitting} className="min-w-[80px]">
                {isSubmitting ? 'Saving...' : isEditing ? 'Save Changes' : 'Add Class'}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
