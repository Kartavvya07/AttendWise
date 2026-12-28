import { describe, expect, it } from 'vitest';
import { budgetWindow, completedMeetings, semesterBudget } from '../lib/semesterBudget';
import { remainingClasses } from '../lib/termGuidance';

describe('semester bunk budget', () => {
  it.each([[0,0,15], [1,1,15], [2,2,15], [3,3,15], [8,10,13], [18,20,13], [36,40,11], [45,50,10]])(
    'projects %i of %i over 60 meetings', (a, t, skips) => {
      expect(semesterBudget(a,t,1,75,60-t)).toMatchObject({ skips, reachable: true });
    });
  it('separates an immediate drop from the final target', () => {
    expect(semesterBudget(8,10,1,75,50).belowAfterSkip).toBe(true);
    expect(semesterBudget(3,3,1,75,57).belowAfterSkip).toBe(false);
  });
  it('caps skips by remaining classes and distinguishes unreachable from zero spare', () => {
    expect(semesterBudget(50,50,1,75,2).skips).toBe(2);
    expect(semesterBudget(14,20,1,75,3)).toMatchObject({skips: 0, reachable: false});
    expect(semesterBudget(14,20,1,75,4)).toMatchObject({skips: 0, reachable: true});
    expect(semesterBudget(2,3,1,100,80)).toMatchObject({skips: 0, reachable: false});
    expect(semesterBudget(3,4,1,75,0)).toMatchObject({skips: 0, reachable: true});
  });
  it('counts whole labs and keeps partial attendance units', () => {
    expect(completedMeetings({ effectiveDate: '2026-01-01', conductedUnits: 20 }, 2, [
      { sessionDate: '2026-01-01', status: 'conducted', outcome: 'attended' },
      { sessionDate: '2026-01-02', status: 'conducted', outcome: 'absent' },
      { sessionDate: '2026-01-03', status: 'cancelled', outcome: 'cancelled' },
    ])).toBe(11);
    expect(semesterBudget(16,20,2,75,50).skips).toBe(13);
    expect(semesterBudget(15,20,2,75,50).skips).toBe(12);
    expect(semesterBudget(3,5,2,75,1).reachable).toBe(false);
    expect(semesterBudget(2,3,1,66.67,0).reachable).toBe(false);
  });
  const term = {startDate:'2026-01-01', endDate:'2026-06-30', lastWorkingDay:'2026-06-15'};
  const estimates = {expectedClasses:60, checkpointEstimate:{date:'2026-02-02', total:15}};
  it('keeps manual totals scoped to their own period even without a timetable', () => {
    expect(budgetWindow(term,'2025-12-01',estimates)).toMatchObject({first:term.startDate,until:term.lastWorkingDay,manual:60});
    expect(budgetWindow({...term,nextCheckpoint:'2026-02-02'},term.startDate,estimates).manual).toBe(15);
    expect(budgetWindow({...term,nextCheckpoint:'2026-04-01'},term.startDate,estimates).manual).toBeNull();
    expect(budgetWindow({...term,nextCheckpoint:'2026-02-02'},'2026-02-03',estimates).invalid).toBe(true);
  });
  it('includes the checkpoint day and excludes recorded slots, holidays and later sessions', () => {
    const {first,until}=budgetWindow({...term,nextCheckpoint:'2026-02-02'},'2026-01-12',{});
    const slots=[{id:'a',subjectId:'s',dayOfWeek:1,periodNumber:1}];
    const left=remainingClasses(first,until,slots,[{subjectId:'s',date:first,periodNumber:1}],
      [{eventDate:'2026-01-26',eventType:'holiday'}]).get('s');
    expect(left).toBe(2);
    expect(semesterBudget(8,10,1,75,left!)).toMatchObject({skips:1,reachable:true});
  });
});
