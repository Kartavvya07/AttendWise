import { useState, useEffect, useCallback, useMemo } from 'react';
import type React from 'react';
import { useAttendance } from '@/lib/useAttendance';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Calendar } from '@/components/ui/calendar';
import {
  CalendarRange,
  Calendar as CalendarIcon,
  Plus,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  TrendingUp,
  TrendingDown,
  Info,
  CalendarOff,
  Loader2,
  CalendarCheck,
  ShieldAlert,
  Sparkles,
  BookOpen,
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
import { format, addMonths, parseISO } from 'date-fns';
import {
  expandEventDates,
  getEssentialHolidaysForYear,
  getUnimportedEssentialHolidays,
  isDateInEventRange,
  type EssentialHoliday,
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

export interface PeriodProjectionResult {
  startDate: string;
  endDate: string;
  totalCalendarDays: number;
  totalHolidayDays: number;
  subjectProjections: Array<{
    subjectId: string;
    subjectName: string;
    subjectCode?: string | null;
    requiredThreshold: number;
    personalTarget?: number | null;
    currentActual: {
      attendedUnits: number;
      conductedUnits: number;
      percentage: number;
    };
    upcomingClassesCount: number;
    scenarios: {
      attendAll: {
        projectedAttended: number;
        projectedConducted: number;
        projectedPercentage: number;
        meetsTarget: boolean;
        meetsRequiredThreshold: boolean;
        meetsPersonalTarget: boolean | null;
      };
      missAll: {
        projectedAttended: number;
        projectedConducted: number;
        projectedPercentage: number;
        meetsTarget: boolean;
        meetsRequiredThreshold: boolean;
        meetsPersonalTarget: boolean | null;
      };
    };
  }>;
}

export function CalendarPlanner() {
  const { activeSemesterId, activeSemester, serverSubjects, timetable } = useAttendance();

  const [activeSubTab, setActiveSubTab] = useState<'planner' | 'calendar' | 'projections'>('planner');
  const [calendarEvents, setCalendarEvents] = useState<CalendarEventItem[]>([]);
  const [plannerOverview, setPlannerOverview] = useState<{
    subjects: SubjectRiskAnalysis[];
    overallStatus: 'critical' | 'at_risk' | 'safe';
  } | null>(null);

  const [isLoading, setIsLoading] = useState(false);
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

  // Projection Simulator State
  const [projStartDate, setProjStartDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [projEndDate, setProjEndDate] = useState(
    activeSemester?.endDate || format(addMonths(new Date(), 2), 'yyyy-MM-dd')
  );
  const [projectionResult, setProjectionResult] = useState<PeriodProjectionResult | null>(null);
  const [isProjecting, setIsProjecting] = useState(false);
  const [projectionError, setProjectionError] = useState<string | null>(null);

  // Interactive Calendar State
  const [selectedDate, setSelectedDate] = useState<Date>(() => new Date());
  const [calendarMonth, setCalendarMonth] = useState<Date>(() => new Date());
  const [isImportingHolidays, setIsImportingHolidays] = useState(false);
  const [importMessage, setImportMessage] = useState<string | null>(null);

  const activeSubjects = serverSubjects.filter((s) => !s.isArchived);

  const displayedYear = calendarMonth.getFullYear();
  const selectedDateStr = format(selectedDate, 'yyyy-MM-dd');

  const essentialHolidaysForYear = useMemo(
    () => getEssentialHolidaysForYear(displayedYear),
    [displayedYear]
  );

  const unimportedEssentialHolidays = useMemo(
    () => getUnimportedEssentialHolidays(displayedYear, calendarEvents),
    [displayedYear, calendarEvents]
  );

  const calendarModifiers = useMemo(() => {
    const declaredHoliday: Date[] = [];
    const noClassDay: Date[] = [];
    const classCancellation: Date[] = [];

    for (const ev of calendarEvents) {
      const dates = expandEventDates(ev.eventDate, ev.endDate).map((d) => parseISO(d));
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
  }, [calendarEvents, unimportedEssentialHolidays]);

  const eventsOnSelectedDate = useMemo(
    () => calendarEvents.filter((ev) => isDateInEventRange(selectedDateStr, ev)),
    [calendarEvents, selectedDateStr]
  );

  const essentialHolidayOnSelectedDate = useMemo(
    () => essentialHolidaysForYear.find((h) => h.date === selectedDateStr) || null,
    [essentialHolidaysForYear, selectedDateStr]
  );

  const isSelectedDateSuppressed = useMemo(
    () =>
      eventsOnSelectedDate.some(
        (ev) => ev.eventType === 'holiday' || ev.eventType === 'no_class_day'
      ),
    [eventsOnSelectedDate]
  );

  const classesOnSelectedDate = useMemo(() => {
    const dayIdx = selectedDate.getDay();
    return timetable
      .filter((entry) => (entry.dayOfWeek ?? entry.day) === dayIdx)
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
  }, [timetable, selectedDate]);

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
  }, [activeSemesterId]);

  // Fetch Planner Overview
  const fetchPlannerOverview = useCallback(async () => {
    if (!activeSemesterId) return;
    setIsLoading(true);
    try {
      const res = await api.get<{
        subjects: SubjectRiskAnalysis[];
        overallStatus: 'critical' | 'at_risk' | 'safe';
      }>(`/api/planner/overview?semesterId=${activeSemesterId}`);
      setPlannerOverview(res);
    } catch (err) {
      console.error('Error fetching planner overview:', err);
    } finally {
      setIsLoading(false);
    }
  }, [activeSemesterId]);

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

  const handleQuickMarkHoliday = async (holiday: EssentialHoliday) => {
    if (!activeSemesterId) return;
    setIsImportingHolidays(true);
    setImportMessage(null);
    try {
      await api.post('/api/calendar/events', {
        semesterId: activeSemesterId,
        name: holiday.name,
        eventType: 'holiday',
        eventDate: holiday.date,
        endDate: null,
        notes: holiday.notes,
      });
      await fetchCalendarEvents();
      await fetchPlannerOverview();
    } catch (err: any) {
      setImportMessage(err.message || 'Failed to mark holiday');
    } finally {
      setIsImportingHolidays(false);
    }
  };

  // Handle Event Deletion
  const handleDeleteEvent = async (id: string) => {
    try {
      await api.delete(`/api/calendar/events/${id}`);
      await fetchCalendarEvents();
      await fetchPlannerOverview();
    } catch (err) {
      console.error('Error deleting calendar event:', err);
    }
  };

  // Run Schedule Projection
  const handleRunProjection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSemesterId) return;
    setIsProjecting(true);
    setProjectionError(null);

    try {
      const res = await api.get<PeriodProjectionResult>(
        `/api/planner/project?semesterId=${activeSemesterId}&startDate=${projStartDate}&endDate=${projEndDate}`
      );
      setProjectionResult(res);
    } catch (err: any) {
      setProjectionError(err.message || 'Failed to calculate attendance projection');
    } finally {
      setIsProjecting(false);
    }
  };

  const criticalCount = plannerOverview?.subjects.filter((s) => s.riskLevel === 'critical').length || 0;
  const atRiskCount = plannerOverview?.subjects.filter((s) => s.riskLevel === 'at_risk').length || 0;
  const safeCount = plannerOverview?.subjects.filter((s) => s.riskLevel === 'safe').length || 0;

  return (
    <div className="space-y-6">
      {/* Module Navigation Sub-Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b pb-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-2xl font-bold tracking-tight">Academic Calendar & Planner</h2>
            <Badge variant="outline" className="font-mono text-xs">
              {activeSemester?.name || 'Current Term'}
            </Badge>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex rounded-lg border bg-muted/40 p-0.5 text-xs">
            <button
              onClick={() => setActiveSubTab('planner')}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
                activeSubTab === 'planner'
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Risk Overview
            </button>
            <button
              onClick={() => setActiveSubTab('projections')}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
                activeSubTab === 'projections'
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Future Projections
            </button>
            <button
              onClick={() => setActiveSubTab('calendar')}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
                activeSubTab === 'calendar'
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Calendar & Holidays ({calendarEvents.length})
            </button>
          </div>

          <Button
            size="sm"
            onClick={() =>
              openAddEventModal(activeSubTab === 'calendar' ? selectedDateStr : undefined)
            }
            className="gap-1.5 text-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Event
          </Button>
        </div>
      </div>

      {/* SUB-VIEW 1: RISK OVERVIEW & SAFE ABSENCE PLANNER */}
      {activeSubTab === 'planner' && (
        <div className="space-y-6">
          {/* Summary Metric Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Card className="border-rose-200 dark:border-rose-950/60 bg-rose-50/20 dark:bg-rose-950/10">
              <CardContent className="p-4 flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-rose-700 dark:text-rose-400 uppercase tracking-wider">
                    Critical Subjects
                  </p>
                  <p className="text-2xl font-bold text-rose-800 dark:text-rose-300 mt-1">{criticalCount}</p>
                  <p className="text-[11px] text-muted-foreground mt-0.5">Below required attendance threshold</p>
                </div>
                <div className="w-10 h-10 rounded-full bg-rose-500/10 text-rose-600 flex items-center justify-center">
                  <ShieldAlert className="w-5 h-5" />
                </div>
              </CardContent>
            </Card>

            <Card className="border-amber-200 dark:border-amber-950/60 bg-amber-50/20 dark:bg-amber-950/10">
              <CardContent className="p-4 flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-amber-700 dark:text-amber-400 uppercase tracking-wider">
                    At Risk / Near Target
                  </p>
                  <p className="text-2xl font-bold text-amber-800 dark:text-amber-300 mt-1">{atRiskCount}</p>
                  <p className="text-[11px] text-muted-foreground mt-0.5">Within 5% buffer or below personal goal</p>
                </div>
                <div className="w-10 h-10 rounded-full bg-amber-500/10 text-amber-600 flex items-center justify-center">
                  <AlertTriangle className="w-5 h-5" />
                </div>
              </CardContent>
            </Card>

            <Card className="border-emerald-200 dark:border-emerald-950/60 bg-emerald-50/20 dark:bg-emerald-950/10">
              <CardContent className="p-4 flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">
                    Safe Subjects
                  </p>
                  <p className="text-2xl font-bold text-emerald-800 dark:text-emerald-300 mt-1">{safeCount}</p>
                  <p className="text-[11px] text-muted-foreground mt-0.5">Comfortable margin above requirement</p>
                </div>
                <div className="w-10 h-10 rounded-full bg-emerald-500/10 text-emerald-600 flex items-center justify-center">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Subject Risk Cards Grid */}
          {isLoading ? (
            <div className="flex flex-col items-center justify-center py-16 space-y-2">
              <Loader2 className="w-6 h-6 animate-spin text-primary" />
              <p className="text-xs text-muted-foreground">Evaluating attendance margins and risk thresholds...</p>
            </div>
          ) : plannerOverview && plannerOverview.subjects.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {plannerOverview.subjects.map((sub) => {
                const isCritical = sub.riskLevel === 'critical';
                const isAtRisk = sub.riskLevel === 'at_risk';

                return (
                  <Card
                    key={sub.subjectId}
                    className={`transition-shadow hover:shadow-xs border ${
                      isCritical
                        ? 'border-rose-300 dark:border-rose-900 bg-rose-50/10'
                        : isAtRisk
                        ? 'border-amber-300 dark:border-amber-900 bg-amber-50/10'
                        : 'border-border'
                    }`}
                  >
                    <CardHeader className="pb-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <CardTitle className="text-base font-semibold">{sub.subjectName}</CardTitle>
                            {sub.subjectCode && (
                              <Badge variant="outline" className="text-[10px] font-mono">
                                {sub.subjectCode}
                              </Badge>
                            )}
                          </div>
                          <div className="flex items-center gap-3 text-xs text-muted-foreground mt-1">
                            <span>
                              Req: <strong className="text-foreground">{sub.requiredThreshold}%</strong>
                            </span>
                            {sub.personalTarget && (
                              <span>
                                Target: <strong className="text-foreground">{sub.personalTarget}%</strong>
                              </span>
                            )}
                            <span>
                              Attended: {sub.currentAttended}/{sub.currentConducted}
                            </span>
                          </div>
                        </div>

                        <Badge
                          variant={isCritical ? 'destructive' : isAtRisk ? 'secondary' : 'default'}
                          className={`text-xs font-semibold capitalize ${
                            !isCritical && !isAtRisk ? 'bg-emerald-600 hover:bg-emerald-600' : ''
                          }`}
                        >
                          {isCritical ? 'Critical' : isAtRisk ? 'At Risk' : 'Safe'}
                        </Badge>
                      </div>
                    </CardHeader>

                    <CardContent className="space-y-4 text-xs">
                      {/* Attendance Percentage Metric */}
                      <div className="flex items-baseline justify-between border-b pb-2.5">
                        <span className="text-muted-foreground">Current Attendance:</span>
                        <span
                          className={`text-xl font-bold font-mono ${
                            isCritical
                              ? 'text-rose-600 dark:text-rose-400'
                              : isAtRisk
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {sub.currentPercentage.toFixed(1)}%
                        </span>
                      </div>

                      {/* Actionable Guidance Card */}
                      <div
                        className={`p-3 rounded-lg border flex items-start gap-2.5 ${
                          isCritical
                            ? 'bg-rose-500/10 border-rose-200 dark:border-rose-900 text-rose-900 dark:text-rose-200'
                            : isAtRisk
                            ? 'bg-amber-500/10 border-amber-200 dark:border-amber-900 text-amber-900 dark:text-amber-200'
                            : 'bg-emerald-500/10 border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-200'
                        }`}
                      >
                        <Info className="w-4 h-4 shrink-0 mt-0.5" />
                        <div>
                          {isCritical ? (
                            <p className="font-medium">
                              Need to attend{' '}
                              <strong>
                                {sub.neededToRecover} consecutive {sub.neededToRecover === 1 ? 'class' : 'classes'}
                              </strong>{' '}
                              to recover above the {sub.requiredThreshold}% requirement.
                            </p>
                          ) : isAtRisk ? (
                            <p className="font-medium">
                              Low margin: You can miss at most{' '}
                              <strong>
                                {sub.canMissWithoutDropping} {sub.canMissWithoutDropping === 1 ? 'class' : 'classes'}
                              </strong>{' '}
                              before dropping below {sub.requiredThreshold}%.
                              {sub.neededForPersonalTarget && sub.neededForPersonalTarget > 0 ? (
                                <span> ({sub.neededForPersonalTarget} needed for personal target)</span>
                              ) : null}
                            </p>
                          ) : (
                            <p className="font-medium">
                              Safe buffer: You can miss up to{' '}
                              <strong>
                                {sub.canMissWithoutDropping} {sub.canMissWithoutDropping === 1 ? 'class' : 'classes'}
                              </strong>{' '}
                              while staying at or above {sub.requiredThreshold}%.
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Next Class Marginal Delta */}
                      <div className="bg-muted/40 p-2.5 rounded-lg border space-y-1.5">
                        <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block">
                          Next Class Scenario Impact
                        </span>
                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <div className="flex items-center justify-between bg-background p-1.5 rounded border">
                            <span className="text-muted-foreground flex items-center gap-1">
                              <TrendingUp className="w-3.5 h-3.5 text-emerald-600" /> Attended:
                            </span>
                            <span className="font-mono font-semibold text-emerald-600">
                              {sub.nextClassScenarios.ifAttended.projectedPercentage.toFixed(1)}% (
                              +{sub.nextClassScenarios.ifAttended.percentageDelta.toFixed(1)}%)
                            </span>
                          </div>

                          <div className="flex items-center justify-between bg-background p-1.5 rounded border">
                            <span className="text-muted-foreground flex items-center gap-1">
                              <TrendingDown className="w-3.5 h-3.5 text-rose-600" /> Missed:
                            </span>
                            <span
                              className={`font-mono font-semibold ${
                                sub.nextClassScenarios.ifMissed.wouldDropBelowThreshold
                                  ? 'text-rose-600'
                                  : 'text-amber-600'
                              }`}
                            >
                              {sub.nextClassScenarios.ifMissed.projectedPercentage.toFixed(1)}% (
                              {sub.nextClassScenarios.ifMissed.percentageDelta.toFixed(1)}%)
                            </span>
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          ) : (
            <Card className="text-center py-12">
              <CardContent className="space-y-3">
                <CalendarRange className="w-10 h-10 text-muted-foreground mx-auto" />
                <h3 className="font-semibold text-base">No active subjects to analyze</h3>
                <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                  Enroll subjects in Settings or Timetable to view attendance margins and risk forecasts.
                </p>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* SUB-VIEW 2: FORWARD SCHEDULE PROJECTION SIMULATOR */}
      {activeSubTab === 'projections' && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Forward Attendance Trajectory Simulator</CardTitle>
              <CardDescription>
                Simulate future attendance across a date window based on your timetable schedule, automatically
                accounting for declared holidays and cancellations.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleRunProjection} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-foreground">Projection Start Date</label>
                    <Input
                      type="date"
                      value={projStartDate}
                      onChange={(e) => setProjStartDate(e.target.value)}
                      required
                      className="text-xs"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-foreground">Projection End Date</label>
                    <Input
                      type="date"
                      value={projEndDate}
                      onChange={(e) => setProjEndDate(e.target.value)}
                      required
                      className="text-xs"
                    />
                  </div>
                </div>

                {projectionError && (
                  <p className="text-xs text-rose-600 bg-rose-50 p-2.5 rounded border border-rose-200">
                    {projectionError}
                  </p>
                )}

                <Button type="submit" disabled={isProjecting} className="gap-2 text-xs">
                  {isProjecting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Simulate Projection Window
                </Button>
              </form>
            </CardContent>
          </Card>

          {/* Simulation Results Display */}
          {projectionResult && (
            <div className="space-y-4">
              {/* Notice Banner */}
              <div className="p-3 bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 rounded-lg text-xs text-blue-900 dark:text-blue-200 flex items-start gap-2">
                <Info className="w-4 h-4 shrink-0 mt-0.5 text-blue-600" />
                <div>
                  <strong>Projection Boundary Notice:</strong> This projection covers{' '}
                  <strong>{projectionResult.totalCalendarDays} calendar days</strong> with{' '}
                  <strong>{projectionResult.totalHolidayDays} holiday/suppressed days</strong> excluded. Future
                  simulations are mathematical models and do not alter official recorded attendance.
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {projectionResult.subjectProjections.map((proj) => (
                  <Card key={proj.subjectId} className="border">
                    <CardHeader className="pb-2">
                      <div className="flex items-center justify-between">
                        <CardTitle className="text-base font-semibold">{proj.subjectName}</CardTitle>
                        <Badge variant="outline" className="text-xs font-mono">
                          {proj.upcomingClassesCount} Upcoming {proj.upcomingClassesCount === 1 ? 'Class' : 'Classes'}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Current: {proj.currentActual.attendedUnits}/{proj.currentActual.conductedUnits} (
                        {proj.currentActual.percentage.toFixed(1)}%) | Req: {proj.requiredThreshold}%
                      </p>
                    </CardHeader>

                    <CardContent className="space-y-3 pt-2 text-xs">
                      {/* Scenario 1: Attend All */}
                      <div className="bg-emerald-50/40 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900 p-3 rounded-lg space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                            <TrendingUp className="w-4 h-4" /> Attend All Upcoming Classes
                          </span>
                          <Badge
                            variant={proj.scenarios.attendAll.meetsRequiredThreshold ? 'default' : 'destructive'}
                            className="text-[10px]"
                          >
                            {proj.scenarios.attendAll.meetsRequiredThreshold ? 'Meets Requirement' : 'Below Req'}
                          </Badge>
                        </div>
                        <p className="text-muted-foreground">
                          Projected:{' '}
                          <strong className="text-emerald-700 dark:text-emerald-300 font-mono">
                            {proj.scenarios.attendAll.projectedPercentage.toFixed(1)}%
                          </strong>{' '}
                          ({proj.scenarios.attendAll.projectedAttended}/{proj.scenarios.attendAll.projectedConducted}{' '}
                          units)
                        </p>
                      </div>

                      {/* Scenario 2: Miss All */}
                      <div className="bg-rose-50/40 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900 p-3 rounded-lg space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-rose-800 dark:text-rose-300 flex items-center gap-1.5">
                            <TrendingDown className="w-4 h-4" /> Miss All Upcoming Classes
                          </span>
                          <Badge
                            variant={proj.scenarios.missAll.meetsRequiredThreshold ? 'default' : 'destructive'}
                            className="text-[10px]"
                          >
                            {proj.scenarios.missAll.meetsRequiredThreshold ? 'Meets Requirement' : 'Below Req'}
                          </Badge>
                        </div>
                        <p className="text-muted-foreground">
                          Projected:{' '}
                          <strong className="text-rose-700 dark:text-rose-300 font-mono">
                            {proj.scenarios.missAll.projectedPercentage.toFixed(1)}%
                          </strong>{' '}
                          ({proj.scenarios.missAll.projectedAttended}/{proj.scenarios.missAll.projectedConducted} units)
                        </p>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* SUB-VIEW 3: ACADEMIC CALENDAR & HOLIDAYS MANAGEMENT */}
      {activeSubTab === 'calendar' && (
        <div className="space-y-6">
          {/* Interactive Calendar + Day Inspector */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Month Calendar */}
            <Card className="lg:col-span-7">
              <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3">
                <div>
                  <CardTitle className="text-lg">Academic Calendar</CardTitle>
                  <CardDescription>
                    Essential holidays and declared events are highlighted. Click any date to inspect or add an event.
                  </CardDescription>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleImportEssentialHolidays}
                  disabled={
                    isImportingHolidays ||
                    unimportedEssentialHolidays.length === 0 ||
                    !activeSemesterId
                  }
                  className="gap-1.5 text-xs shrink-0"
                >
                  {isImportingHolidays ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 text-rose-500" />
                  )}
                  {unimportedEssentialHolidays.length > 0
                    ? `Import ${unimportedEssentialHolidays.length} Essential (${displayedYear})`
                    : `Essential Holidays Added (${displayedYear})`}
                </Button>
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
                      className="text-[11px] underline hover:no-underline"
                    >
                      Dismiss
                    </button>
                  </div>
                )}

                <div className="flex justify-center">
                  <Calendar
                    mode="single"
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
                    className="w-full max-w-md [--cell-size:--spacing(10)] sm:[--cell-size:--spacing(11)] border rounded-lg p-3"
                  />
                </div>

                {/* Calendar Legend */}
                <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 pt-1 text-[11px] text-muted-foreground">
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

            {/* Selected Date Inspector */}
            <Card className="lg:col-span-5">
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">
                      {format(selectedDate, 'EEEE, MMM d, yyyy')}
                    </CardTitle>
                    <CardDescription className="text-xs mt-0.5">
                      Events, holidays, and timetable slots for this date
                    </CardDescription>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => openAddEventModal(selectedDateStr)}
                    className="gap-1 text-xs h-8 shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                {/* Essential Holiday Suggestion */}
                {essentialHolidayOnSelectedDate && (
                  <div className="p-3 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50/40 dark:bg-rose-950/20 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-rose-600 shrink-0" />
                        <span className="font-semibold text-sm text-rose-900 dark:text-rose-200">
                          {essentialHolidayOnSelectedDate.name}
                        </span>
                      </div>
                      <Badge variant="outline" className="text-[10px] capitalize border-rose-300 text-rose-700 dark:text-rose-300">
                        {essentialHolidayOnSelectedDate.category} Holiday
                      </Badge>
                    </div>
                    <p className="text-muted-foreground">{essentialHolidayOnSelectedDate.notes}</p>
                    {!isSelectedDateSuppressed ? (
                      <Button
                        size="sm"
                        onClick={() => handleQuickMarkHoliday(essentialHolidayOnSelectedDate)}
                        disabled={isImportingHolidays || !activeSemesterId}
                        className="w-full h-8 text-xs gap-1.5"
                      >
                        <CalendarCheck className="w-3.5 h-3.5" />
                        Mark as Semester Holiday
                      </Button>
                    ) : (
                      <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Active in semester calendar (classes suppressed)
                      </p>
                    )}
                  </div>
                )}

                {/* Declared Events on Date */}
                <div className="space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Declared Events ({eventsOnSelectedDate.length})
                  </p>
                  {eventsOnSelectedDate.length === 0 ? (
                    <p className="text-muted-foreground py-2">
                      No declared events on this date.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {eventsOnSelectedDate.map((ev) => (
                        <div
                          key={ev.id}
                          className="p-2.5 rounded-lg border bg-muted/30 flex items-center justify-between gap-2"
                        >
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="font-semibold text-foreground">{ev.name}</span>
                              <Badge variant="outline" className="text-[10px] capitalize">
                                {ev.eventType.replace('_', ' ')}
                              </Badge>
                            </div>
                            {ev.notes && (
                              <p className="text-[11px] text-muted-foreground mt-0.5">{ev.notes}</p>
                            )}
                          </div>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleDeleteEvent(ev.id)}
                            className="text-muted-foreground hover:text-rose-600 h-7 w-7 shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Timetable Classes on Date */}
                <div className="space-y-2 border-t pt-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Timetable Schedule ({classesOnSelectedDate.length})
                  </p>
                  {isSelectedDateSuppressed ? (
                    <div className="p-2.5 rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50/40 dark:bg-blue-950/20 text-blue-900 dark:text-blue-200 flex items-start gap-2">
                      <CalendarOff className="w-4 h-4 shrink-0 mt-0.5 text-blue-600" />
                      <span>
                        Classes are suppressed on this date. No expected sessions or absence penalties will be generated.
                      </span>
                    </div>
                  ) : classesOnSelectedDate.length === 0 ? (
                    <p className="text-muted-foreground py-1">
                      No classes scheduled on {format(selectedDate, 'EEEE')}s.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {classesOnSelectedDate.map((cls) => {
                        const isSlotCancelled = eventsOnSelectedDate.some(
                          (ev) =>
                            ev.eventType === 'class_cancellation' &&
                            (!ev.subjectId || ev.subjectId === cls.subjectId) &&
                            (!ev.periodNumber || ev.periodNumber === cls.periodNumber)
                        );
                        return (
                          <div
                            key={cls.id}
                            className={`p-2 rounded border flex items-center justify-between ${
                              isSlotCancelled ? 'bg-amber-50/30 opacity-75' : 'bg-background'
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              <BookOpen className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                              <div>
                                <p className={`font-medium ${isSlotCancelled ? 'line-through' : ''}`}>
                                  {cls.subjectName || 'Subject'}
                                </p>
                                <p className="text-[11px] text-muted-foreground font-mono">
                                  {cls.startTime}–{cls.endTime}
                                  {cls.room ? ` · ${cls.room}` : ''}
                                </p>
                              </div>
                            </div>
                            {isSlotCancelled && (
                              <Badge variant="outline" className="text-[10px] text-amber-700 border-amber-300">
                                Cancelled
                              </Badge>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <div>
                <CardTitle className="text-lg">Declared Holidays & Cancellations</CardTitle>
                <CardDescription>
                  Dates declared here will suppress expected classes from the timetable and prevent false absence
                  penalties.
                </CardDescription>
              </div>
              <Button
                size="sm"
                onClick={() => openAddEventModal(selectedDateStr)}
                className="gap-1.5 text-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Holiday or Cancellation
              </Button>
            </CardHeader>
            <CardContent>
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
                        <div className="flex items-start gap-3">
                          <div
                            className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                              isCancellation
                                ? 'bg-amber-500/10 text-amber-600'
                                : ev.eventType === 'no_class_day'
                                ? 'bg-purple-500/10 text-purple-600'
                                : 'bg-blue-500/10 text-blue-600'
                            }`}
                          >
                            <CalendarIcon className="w-4 h-4" />
                          </div>

                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-sm text-foreground">{ev.name}</span>
                              <Badge variant="outline" className="capitalize text-[10px]">
                                {ev.eventType.replace('_', ' ')}
                              </Badge>
                              {isMultiDay && (
                                <Badge variant="secondary" className="text-[10px]">
                                  Multi-day Event
                                </Badge>
                              )}
                            </div>

                            <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-2 font-mono">
                              <span>
                                {ev.eventDate}
                                {ev.endDate && ` → ${ev.endDate}`}
                              </span>
                              {isCancellation && ev.periodNumber && (
                                <span>| Period #{ev.periodNumber}</span>
                              )}
                            </p>

                            {ev.notes && (
                              <p className="text-xs text-muted-foreground italic mt-1">{ev.notes}</p>
                            )}
                          </div>
                        </div>

                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleDeleteEvent(ev.id)}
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
            <DialogDescription>
              Declared holidays and cancellations suppress timetable generation so you are never penalized for unexcused
              absences.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateEvent} className="space-y-4 py-2">
            <div className="space-y-1.5">
              <label className="text-xs font-medium">Event or Holiday Name *</label>
              <Input
                placeholder="e.g. Winter Break, National Holiday, Faculty Leave"
                value={eventName}
                onChange={(e) => setEventName(e.target.value)}
                required
                className="text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium">Event Type *</label>
              <select
                value={eventType}
                onChange={(e) => setEventType(e.target.value as any)}
                className="w-full h-9 rounded-md border border-input bg-background px-3 py-1 text-xs shadow-xs focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring"
              >
                <option value="holiday">Full-Day Holiday (Whole Day Off)</option>
                <option value="no_class_day">No-Class Day (College Open, No Lectures)</option>
                <option value="class_cancellation">Individual Class Cancellation</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium">Start Date *</label>
                <Input
                  type="date"
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  required
                  className="text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium">End Date (For Multi-Day Range)</label>
                <Input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  min={eventDate}
                  className="text-xs"
                />
              </div>
            </div>

            {eventType === 'class_cancellation' && (
              <div className="grid grid-cols-2 gap-3 bg-muted/40 p-3 rounded-lg border">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium">Affected Subject</label>
                  <select
                    value={targetSubjectId}
                    onChange={(e) => setTargetSubjectId(e.target.value)}
                    className="w-full h-8 rounded-md border border-input bg-background px-2 py-1 text-xs"
                  >
                    <option value="">All Subjects on Date</option>
                    {activeSubjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.code || s.type})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium">Period Slot # (Optional)</label>
                  <Input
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
              <label className="text-xs font-medium">Notes (Optional)</label>
              <Input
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
