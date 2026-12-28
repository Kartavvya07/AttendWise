import { SubjectLine, level, levels, type Level } from './ui/attendance';
import { useState, useEffect, useCallback, useMemo } from 'react';
import type React from 'react';
import { useAttendance, type SubjectStats } from '@/lib/useAttendance';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Calendar } from '@/components/ui/calendar';
import {
  CalendarRange,
  Plus,
  Trash2,
  CalendarOff,
  Loader2,
  CalendarCheck,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { api } from '@/src/lib/api';
import { format, parseISO } from 'date-fns';
import {
  expandEventDates,
  getUnimportedEssentialHolidays,
} from '@/lib/holidays';

export interface CalendarEventItem {
  id: string;
  userId: string;
  semesterId: string;
  eventDate: string;
  endDate?: string | null;
  name: string;
  eventType: 'holiday' | 'no_class_day' | 'class_cancellation' | 'academic_event';
  timetableEntryId?: string | null;
  subjectId?: string | null;
  periodNumber?: number | null;
  notes?: string | null;
  createdAt: string;
}

export interface SubjectRiskAnalysis {
  subjectId: string;
  subjectName: string;
  subjectCode?: string | null;
  requiredThreshold: number;
  personalTarget?: number | null;
  classCounts?: { attended: number; total: number };
  currentAttended: number;
  currentConducted: number;
  currentPercentage: number;
  riskLevel: 'critical' | 'at_risk' | 'safe';
  canMissWithoutDropping: number;
  neededToRecover: number | null;
  canMissBeforePersonalTarget?: number | null;
  neededForPersonalTarget?: number | null;
  isRecoveryImpossible: boolean;
  nextClassScenarios: {
    ifAttended: {
      projectedPercentage: number;
      percentageDelta: number;
    };
    ifMissed: {
      projectedPercentage: number;
      percentageDelta: number;
      wouldDropBelowThreshold: boolean;
    };
  };
}

function RiskCard({sub, stats, status}: {sub: SubjectRiskAnalysis; stats?: SubjectStats; status: Level}) {
  const [expanded, setExpanded] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const open = expanded || hovered || focused;
  const unavailable = status === 'unknown' || stats?.isPercentageOnly;
  const allowance = unavailable ? '—' : Math.floor((stats?.canMiss ?? sub.canMissWithoutDropping) / Math.max(1, stats?.unitWeight || 1));
  return (
    <button type="button" aria-expanded={open}
      onPointerEnter={event => { if (event.pointerType === 'mouse') setHovered(true); }}
      onPointerLeave={event => {
        setHovered(false);
        if (event.pointerType === 'mouse') setExpanded(false);
      }}
      onFocus={event => setFocused(event.currentTarget.matches(':focus-visible'))}
      onBlur={() => { setFocused(false); setExpanded(false); }}
      onClick={event => {
        if (event.detail === 0 && focused) { setFocused(false); setExpanded(false); }
        else setExpanded(value => !value);
      }}
      onKeyDown={event => { if (event.key === 'Escape') { setExpanded(false); setHovered(false); setFocused(false); } }}
      className="panel block w-full text-start interactive-card focus-visible:outline-2 focus-visible:outline-teal-700">
      <SubjectLine name={sub.subjectName} percentage={stats?.percentage ?? sub.currentPercentage} status={status} />
      <span className="mt-3 block text-sm">Can miss <strong>{allowance}</strong></span>
      <span aria-hidden={!open} className={'grid motion-safe:transition-[grid-template-rows,opacity] motion-safe:duration-150 ' +
        (open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0')}>
        <span className="overflow-hidden">
          <span className="mt-3 flex items-center justify-between gap-2 border-t pt-3 text-sm text-muted-foreground">
            {unavailable ? (stats?.isPercentageOnly ? 'Only a percentage was reported.' : 'No classes recorded yet.') : <>
              {!sub.classCounts && (stats?.unitWeight ?? 1) > 1 ? 'Attendance units' : 'Classes attended'}
              <strong className="tabular-nums text-foreground">{sub.classCounts?.attended ?? stats?.attended ?? sub.currentAttended} of {sub.classCounts?.total ?? stats?.total ?? sub.currentConducted}</strong>
            </>}
          </span>
        </span>
      </span>
    </button>
  );
}

export function CalendarPlanner() {
  const { activeSemesterId, activeSemester, serverSubjects, getSubjectStats, refreshData } = useAttendance();

  const [activeSubTab, setActiveSubTab] = useState<'planner' | 'calendar'>('planner');
  const [calendarEvents, setCalendarEvents] = useState<CalendarEventItem[]>([]);
  const [plannerOverview, setPlannerOverview] = useState<{
    subjects: SubjectRiskAnalysis[];
    overallStatus: 'critical' | 'at_risk' | 'safe';
  } | null>(null);

  const [isLoading, setIsLoading] = useState(false);
  const [plannerError, setPlannerError] = useState(false);
  const [isEventModalOpen, setIsEventModalOpen] = useState(false);

  // New Event Form State
  const [eventName, setEventName] = useState('');
  const [eventType, setEventType] = useState<'holiday' | 'no_class_day' | 'class_cancellation'>('holiday');
  const [eventDate, setEventDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [endDate, setEndDate] = useState('');
  const [targetSubjectId, setTargetSubjectId] = useState('');
  const [periodNumber, setPeriodNumber] = useState<number | ''>('');
  const [eventNotes, setEventNotes] = useState('');
  const [eventError, setEventError] = useState<string | null>(null);
  const [isSubmittingEvent, setIsSubmittingEvent] = useState(false);

  const cutoff = activeSemester?.lastWorkingDay;
  const [editingDay, setEditingDay] = useState(false);
  const [draftDay, setDraftDay] = useState('');
  const [savingDay, setSavingDay] = useState(false);
  const [dayError, setDayError] = useState('');

  // Interactive Calendar State
  const [selectedDate, setSelectedDate] = useState<Date>(() => new Date());
  const [calendarMonth, setCalendarMonth] = useState<Date>(() => new Date());
  const [isImportingHolidays, setIsImportingHolidays] = useState(false);
  const [importMessage, setImportMessage] = useState<string | null>(null);

  const activeSubjects = serverSubjects.filter((s) => !s.isArchived);

  const displayedYear = calendarMonth.getFullYear();
  const selectedDateStr = format(selectedDate, 'yyyy-MM-dd');

  useEffect(() => {
    if (cutoff && selectedDateStr > cutoff) {
      setSelectedDate(parseISO(cutoff));
      setCalendarMonth(parseISO(cutoff));
    }
  }, [cutoff, selectedDateStr]);

  const unimportedEssentialHolidays = useMemo(
    () => getUnimportedEssentialHolidays(displayedYear, calendarEvents).filter(h => !cutoff || h.date <= cutoff),
    [displayedYear, calendarEvents, cutoff]
  );

  const calendarModifiers = useMemo(() => {
    const declaredHoliday: Date[] = [];
    const noClassDay: Date[] = [];
    const classCancellation: Date[] = [];

    for (const ev of calendarEvents) {
      const dates = expandEventDates(ev.eventDate, ev.endDate).filter(day => !cutoff || day <= cutoff).map((d) => parseISO(d));
      if (ev.eventType === 'holiday') {
        declaredHoliday.push(...dates);
      } else if (ev.eventType === 'no_class_day') {
        noClassDay.push(...dates);
      } else if (ev.eventType === 'class_cancellation') {
        classCancellation.push(...dates);
      }
    }

    const essentialHoliday = unimportedEssentialHolidays.map((h) => parseISO(h.date));

    return {
      declaredHoliday,
      noClassDay,
      classCancellation,
      essentialHoliday,
    };
  }, [calendarEvents, unimportedEssentialHolidays, cutoff]);

  // Fetch Calendar Events
  const fetchCalendarEvents = useCallback(async () => {
    if (!activeSemesterId) return;
    try {
      const res = await api.get<{ events: CalendarEventItem[] }>(
        `/api/calendar/events?semesterId=${activeSemesterId}`
      );
      setCalendarEvents(res.events || []);
    } catch (err) {
      console.error('Error fetching calendar events:', err);
    }
  }, [activeSemesterId, cutoff]);

  // Fetch Planner Overview
  const fetchPlannerOverview = useCallback(async () => {
    setPlannerError(false);
    if (!activeSemesterId) return;
    setIsLoading(true);
    try {
      const res = await api.get<{
        subjects: SubjectRiskAnalysis[];
        overallStatus: 'critical' | 'at_risk' | 'safe';
      }>(`/api/planner/overview?semesterId=${activeSemesterId}`);
      setPlannerOverview(res);
    } catch (err) {
      setPlannerError(true);
      console.error('Error fetching planner overview:', err);
    } finally {
      setIsLoading(false);
    }
  }, [activeSemesterId, cutoff]);

  useEffect(() => {
    fetchCalendarEvents();
    fetchPlannerOverview();
  }, [fetchCalendarEvents, fetchPlannerOverview]);

  // Handle Event Creation
  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSemesterId) return;
    setEventError(null);
    setIsSubmittingEvent(true);

    try {
      if (endDate && endDate < eventDate) {
        setEventError('End date cannot be earlier than start date');
        setIsSubmittingEvent(false);
        return;
      }

      await api.post('/api/calendar/events', {
        semesterId: activeSemesterId,
        name: eventName.trim(),
        eventType,
        eventDate,
        endDate: endDate ? endDate : null,
        subjectId: eventType === 'class_cancellation' && targetSubjectId ? targetSubjectId : null,
        periodNumber:
          eventType === 'class_cancellation' && periodNumber !== '' ? Number(periodNumber) : null,
        notes: eventNotes.trim() ? eventNotes.trim() : null,
      });

      setIsEventModalOpen(false);
      resetEventForm();
      await fetchCalendarEvents();
      await fetchPlannerOverview();
    } catch (err: any) {
      setEventError(err.message || 'Failed to create calendar event');
    } finally {
      setIsSubmittingEvent(false);
    }
  };

  const resetEventForm = (prefillDate?: string) => {
    setEventName('');
    setEventType('holiday');
    setEventDate(prefillDate || format(new Date(), 'yyyy-MM-dd'));
    setEndDate('');
    setTargetSubjectId('');
    setPeriodNumber('');
    setEventNotes('');
    setEventError(null);
  };

  const openAddEventModal = (prefillDate?: string) => {
    resetEventForm(prefillDate);
    setIsEventModalOpen(true);
  };

  const handleImportEssentialHolidays = async () => {
    if (!activeSemesterId || unimportedEssentialHolidays.length === 0) return;
    setIsImportingHolidays(true);
    setImportMessage(null);
    try {
      await Promise.all(
        unimportedEssentialHolidays.map((h) =>
          api.post('/api/calendar/events', {
            semesterId: activeSemesterId,
            name: h.name,
            eventType: 'holiday',
            eventDate: h.date,
            endDate: null,
            notes: h.notes,
          })
        )
      );
      setImportMessage(
        `Added ${unimportedEssentialHolidays.length} essential ${
          unimportedEssentialHolidays.length === 1 ? 'holiday' : 'holidays'
        } for ${displayedYear}.`
      );
      await fetchCalendarEvents();
      await fetchPlannerOverview();
    } catch (err: any) {
      setImportMessage(err.message || 'Failed to import essential holidays');
    } finally {
      setIsImportingHolidays(false);
    }
  };

  // Handle Event Deletion
  const handleDeleteEvent = async (id: string) => {
    if (!window.confirm('Delete this calendar event? This may change expected classes.')) return;
    try {
      await api.delete(`/api/calendar/events/${id}`);
      await fetchCalendarEvents();
      await fetchPlannerOverview();
    } catch (err) {
      console.error('Error deleting calendar event:', err);
    }
  };

  async function saveDay(day: string | null) {
    if (!activeSemesterId || savingDay) return;
    setSavingDay(true);
    setDayError('');
    try {
      await api.patch('/api/semesters/' + activeSemesterId, { lastWorkingDay: day });
      await refreshData(activeSemesterId);
      setEditingDay(false);
    } catch (error) {
      setDayError(error instanceof Error ? error.message : 'Could not save the last working day.');
    } finally { setSavingDay(false); }
  }

  const summaries = new Map<string, SubjectStats>(getSubjectStats().map(s => [s.id, s] as const));
  const byPriority = (plannerOverview?.subjects ?? []).map(sub => {
    const stats = summaries.get(sub.subjectId);
    const status: Level = stats ? level(stats) : sub.riskLevel === 'critical' ? 'danger' : sub.canMissWithoutDropping < 1 ? 'warning' : 'safe';
    return { sub, status, stats };
  }).sort((a,b) => Object.keys(levels).indexOf(a.status) - Object.keys(levels).indexOf(b.status)
    || a.sub.currentPercentage - b.sub.currentPercentage);
  const groups = (Object.keys(levels) as Level[]).filter(key => key !== 'unknown' || byPriority.some(s => s.status === key));

  return (
    <div className="space-y-6">
      <h2 className="sr-only">Planner</h2>
      {activeSemesterId && <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3 text-sm">
        <span>Last working day <strong className="ms-1">{cutoff ? format(parseISO(cutoff), 'd MMM yyyy') : 'Not set'}</strong></span>
        <Button variant="outline" size="sm" onClick={() => {
          setDraftDay(cutoff ?? '');
          setDayError('');
          setEditingDay(true);
        }}>{cutoff ? 'Change date' : 'Set date'}</Button>
      </div>}
      <Dialog open={editingDay} onOpenChange={open => { if (!savingDay) setEditingDay(open); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Last working day</DialogTitle>
            <DialogDescription>Attendance includes this day. Later classes and events will be hidden until you extend or clear the date.</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={event => { event.preventDefault(); void saveDay(draftDay); }}>
            <label className="block space-y-2 text-sm font-medium">
              <span>{activeSemester?.name}</span>
              <Input aria-label="Last working day" type="date" min={activeSemester?.startDate} required value={draftDay}
                disabled={savingDay} onChange={event => setDraftDay(event.target.value)} />
            </label>
            {dayError && <p role="alert" className="text-sm text-destructive">{dayError}</p>}
            <div className="form-actions">
              {cutoff && <Button type="button" variant="ghost" disabled={savingDay} onClick={() => saveDay(null)}>Clear date</Button>}
              <Button type="button" variant="outline" disabled={savingDay} onClick={() => setEditingDay(false)}>Cancel</Button>
              <Button type="submit" disabled={savingDay || !draftDay}>{savingDay ? 'Saving…' : 'Save date'}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      <div className="subnav" role="group" aria-label="Planner sections">
        <button aria-pressed={activeSubTab === 'planner'} onClick={() => setActiveSubTab('planner')}>Risk overview</button>
        <button aria-pressed={activeSubTab === 'calendar'} onClick={() => setActiveSubTab('calendar')}>Calendar</button>
      </div>

      {/* SUB-VIEW 1: RISK OVERVIEW & SAFE ABSENCE PLANNER */}
      {activeSubTab === 'planner' && (
        <div className="space-y-6">
          {plannerOverview && <div className="grid grid-flow-col auto-cols-fr divide-x rounded-xl border bg-card py-3">
            {groups.map(key => (
              <div key={key} className="px-1 text-center">
                <strong className="block text-xl tabular-nums">{byPriority.filter(item => item.status === key).length}</strong>
                <span className="text-xs font-medium text-muted-foreground sm:text-sm">{levels[key].label}</span>
              </div>
            ))}
          </div>}

          {/* Subject Risk Cards Grid */}
          {isLoading ? (
            <div className="flex flex-col items-center justify-center py-16 space-y-2">
              <Loader2 className="w-6 h-6 animate-spin text-primary" />
              <p className="text-xs text-muted-foreground">Evaluating attendance margins and risk thresholds...</p>
            </div>
          ) : plannerError ? (
            <div className="status-block" role="alert">Couldn’t load attendance data.<Button variant="outline" onClick={fetchPlannerOverview}>Try again</Button></div>
          ) : plannerOverview && plannerOverview.subjects.length > 0 ? (
            <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
              {byPriority.map(({sub,status,stats}) => (
                <div key={sub.subjectId}><RiskCard sub={sub} status={status} stats={stats} /></div>
              ))}
            </div>
          ) : (
            <Card className="mx-auto max-w-xl text-center py-10">
              <CardContent className="space-y-3">
                <CalendarRange className="w-10 h-10 text-muted-foreground mx-auto" />
                <h3 className="font-semibold text-base">No active subjects to analyze</h3>
                <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                  Add a subject on the Subjects page to see your attendance forecast.
                </p>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {activeSubTab === 'calendar' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Month Calendar */}
            <Card className="min-w-0 lg:col-span-7">
              <CardHeader className="gap-3">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-xl">Academic calendar</CardTitle>
                  <Button size="sm" onClick={() => openAddEventModal(selectedDateStr)}>
                    <Plus />Add Event
                  </Button>
                </div>
                {unimportedEssentialHolidays.length > 0 && <Button
                  size="sm"
                  variant="outline"
                  onClick={handleImportEssentialHolidays}
                  disabled={
                    isImportingHolidays ||
                    unimportedEssentialHolidays.length === 0 ||
                    !activeSemesterId
                  }
                  className="justify-self-start gap-1.5 text-xs shrink-0"
                >
                  {isImportingHolidays && <Loader2 className="size-4 animate-spin" />}
                  Import {unimportedEssentialHolidays.length} holidays ({displayedYear})
                </Button>}
              </CardHeader>
              <CardContent className="space-y-4">
                {importMessage && (
                  <div className="p-2.5 rounded-lg border bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-300 flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5">
                      <CalendarCheck className="w-4 h-4 shrink-0" />
                      {importMessage}
                    </span>
                    <button
                      type="button"
                      onClick={() => setImportMessage(null)}
                      className="text-xs underline hover:no-underline"
                    >
                      Dismiss
                    </button>
                  </div>
                )}

                <div className="flex justify-center">
                  <Calendar
                    mode="single"
                    disabled={cutoff ? { after: parseISO(cutoff) } : undefined}
                    selected={selectedDate}
                    onSelect={(date) => date && setSelectedDate(date)}
                    month={calendarMonth}
                    onMonthChange={setCalendarMonth}
                    modifiers={calendarModifiers}
                    modifiersClassNames={{
                      declaredHoliday:
                        'bg-blue-500/15 text-blue-700 dark:text-blue-300 font-semibold ring-1 ring-blue-500/40 rounded-md',
                      noClassDay:
                        'bg-purple-500/15 text-purple-700 dark:text-purple-300 font-semibold ring-1 ring-purple-500/40 rounded-md',
                      classCancellation:
                        'bg-amber-500/15 text-amber-700 dark:text-amber-300 font-semibold ring-1 ring-amber-500/40 rounded-md',
                      essentialHoliday:
                        'bg-rose-500/10 text-rose-700 dark:text-rose-300 font-semibold ring-1 ring-dashed ring-rose-500/50 rounded-md',
                    }}
                    className="w-full max-w-md [--day-min:0px] [--cell-size:--spacing(8)] sm:[--cell-size:--spacing(11)] p-2 sm:p-3"
                  />
                </div>

                {/* Calendar Legend */}
                <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 pt-1 text-xs text-muted-foreground">
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded bg-blue-500/20 ring-1 ring-blue-500/50 inline-block" />
                    Declared Holiday
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded bg-rose-500/15 ring-1 ring-dashed ring-rose-500/60 inline-block" />
                    Essential Holiday
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded bg-purple-500/20 ring-1 ring-purple-500/50 inline-block" />
                    No-Class Day
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded bg-amber-500/20 ring-1 ring-amber-500/50 inline-block" />
                    Cancellation
                  </span>
                </div>
              </CardContent>
            </Card>

            <Card className="min-w-0 lg:col-span-5">
              <CardHeader className="pb-3">
                <CardTitle className="text-xl">Declared Holidays &amp; Cancellations</CardTitle>
                <CardDescription>
                  Classes cancelled on these dates will not count as absences.
                </CardDescription>
              </CardHeader>
              <CardContent className="max-h-[60vh] overflow-y-auto">
                {calendarEvents.length === 0 ? (
                  <div className="text-center py-12 space-y-2">
                    <CalendarOff className="w-8 h-8 text-muted-foreground mx-auto" />
                    <p className="text-sm font-semibold">No holidays or class cancellations configured</p>
                    <p className="text-xs text-muted-foreground">
                      Add semester breaks, institutional holidays, or individual class cancellations.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y border rounded-lg overflow-hidden">
                    {calendarEvents.map((ev) => {
                      const isMultiDay = Boolean(ev.endDate && ev.endDate !== ev.eventDate);
                      const isCancellation = ev.eventType === 'class_cancellation';

                      return (
                        <div
                          key={ev.id}
                          className="p-3.5 flex items-center justify-between hover:bg-muted/30 transition-colors"
                        >
                          <div className="flex min-w-0 items-start gap-3 [overflow-wrap:anywhere]">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-medium text-sm text-foreground">{ev.name}</span>
                              </div>

                              <p className="text-xs text-muted-foreground mt-0.5 flex flex-wrap items-center gap-2">
                                <span>
                                  {format(parseISO(ev.eventDate), 'd MMM yyyy')}
                                  {isMultiDay && ' - ' + format(parseISO(ev.endDate!), 'd MMM yyyy')}
                                </span>
                                {isCancellation && ev.periodNumber && (
                                  <span>| Period #{ev.periodNumber}</span>
                                )}
                              </p>

                              {ev.eventType !== 'holiday' && ev.notes && (
                                <p className="text-xs text-muted-foreground italic mt-1">{ev.notes}</p>
                              )}
                            </div>
                          </div>

                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Delete ${ev.name}`} onClick={() => handleDeleteEvent(ev.id)}
                            className="text-muted-foreground hover:text-rose-600 h-8 w-8"
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
      )}

      {/* MODAL: ADD CALENDAR EVENT / HOLIDAY */}
      <Dialog open={isEventModalOpen} onOpenChange={setIsEventModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add Calendar Event or Holiday</DialogTitle>
          </DialogHeader>

          <form onSubmit={handleCreateEvent} className="space-y-4 py-2">
            <div className="space-y-1.5">
              <label htmlFor="CalendarPlanner-field-2" className="text-xs font-medium">Event or Holiday Name *</label>
              <Input id="CalendarPlanner-field-2"
                placeholder="e.g. Winter Break, National Holiday, Faculty Leave"
                value={eventName}
                onChange={(e) => setEventName(e.target.value)}
                required
                className="text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="CalendarPlanner-field-3" className="text-xs font-medium">Event Type *</label>
              <select id="CalendarPlanner-field-3"
                value={eventType}
                onChange={(e) => setEventType(e.target.value as any)}
                className="w-full h-9 rounded-md border border-input bg-background px-3 py-1 text-xs shadow-xs focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring"
              >
                <option value="holiday">Full-Day Holiday (Whole Day Off)</option>
                <option value="no_class_day">No-Class Day (College Open, No Lectures)</option>
                <option value="class_cancellation">Individual Class Cancellation</option>
              </select>
            </div>

            <div className="field-grid">
              <div className="space-y-1.5">
                <label htmlFor="CalendarPlanner-field-4" className="text-xs font-medium">Start date *</label>
                <Input id="CalendarPlanner-field-4"
                  type="date"
                  max={cutoff ?? undefined}
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  required
                  className="text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="CalendarPlanner-field-5" className="text-xs font-medium">End date (optional)</label>
                <Input id="CalendarPlanner-field-5"
                  type="date"
                  max={cutoff ?? undefined}
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  min={eventDate}
                  className="text-xs"
                />
              </div>
            </div>

            {eventType === 'class_cancellation' && (
              <div className="field-grid bg-muted/40 p-3 rounded-lg border">
                <div className="space-y-1.5">
                  <label htmlFor="CalendarPlanner-field-6" className="text-xs font-medium">Affected Subject</label>
                  <select id="CalendarPlanner-field-6"
                    value={targetSubjectId}
                    onChange={(e) => setTargetSubjectId(e.target.value)}
                    className="w-full h-8 rounded-md border border-input bg-background px-2 py-1 text-xs"
                  >
                    <option value="">All Subjects on Date</option>
                    {activeSubjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.type})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="CalendarPlanner-field-7" className="text-xs font-medium">Period Slot # (Optional)</label>
                  <Input id="CalendarPlanner-field-7"
                    type="number"
                    min={1}
                    max={12}
                    placeholder="e.g. 1"
                    value={periodNumber}
                    onChange={(e) => setPeriodNumber(e.target.value ? Number(e.target.value) : '')}
                    className="h-8 text-xs"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="CalendarPlanner-field-8" className="text-xs font-medium">Notes (Optional)</label>
              <Input id="CalendarPlanner-field-8"
                placeholder="Optional notes or context"
                value={eventNotes}
                onChange={(e) => setEventNotes(e.target.value)}
                className="text-xs"
              />
            </div>

            {eventError && (
              <p className="text-xs text-rose-600 bg-rose-50 p-2.5 rounded border border-rose-200">
                {eventError}
              </p>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" size="sm" onClick={() => setIsEventModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={isSubmittingEvent} className="gap-1.5">
                {isSubmittingEvent && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Save Event
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
