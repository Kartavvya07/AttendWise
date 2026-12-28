import type React from 'react';
import { api } from '@/src/lib/api';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from './ui/dialog';
import { Input } from './ui/input';
import { SubjectLine, level, levels, type Level } from './ui/attendance';
import { useState } from 'react';
import { useAttendance } from '@/lib/useAttendance';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { BookOpen, Plus } from 'lucide-react';
import { SubjectDetail } from './SubjectDetail';
import { NewSubjectModal } from './NewSubjectModal';

interface SubjectsProps {
  onNavigateTab?: (tab: string) => void;
}

export function Subjects({ onNavigateTab }: SubjectsProps) {
  const {
    getSubjectStats,
    isLoading,
    semesters,
    activeSemesterId,
    activeSemesterName,
    selectedSubjectId,
    setSelectedSubjectId,
    refreshData,
  } = useAttendance();

  const [showSubjectModal, setShowSubjectModal] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | Level>('all');

  const [requirement, setRequirement] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function applyRequirement(event: React.FormEvent) {
    event.preventDefault();
    if (!activeSemesterId || !requirement || saving) return;
    setSaving(true);
    setError('');
    try {
      const result = await api.patch<{count: number}>('/api/subjects/requirement', {
        semesterId: activeSemesterId, requiredThreshold: Number(requirement),
      });
      await refreshData(activeSemesterId);
      setStatusFilter('all');
      setMessage('Required attendance set to ' + Number(requirement) + '% for ' + result.count + (result.count === 1 ? ' subject.' : ' subjects.'));
      setRequirement(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update subjects. Please retry.');
    } finally { setSaving(false); }
  }

  // If a specific subject is opened, render the drill-down view
  if (selectedSubjectId) {
    return (
      <SubjectDetail
        subjectId={selectedSubjectId}
        onBack={() => setSelectedSubjectId(null)}
        onRefreshParent={refreshData}
      />
    );
  }

  // Distinct initial loading state
  if (isLoading && semesters.length === 0) {
    return <div role="status" className="status-block">Loading your subjects…</div>;
  }

  const stats = getSubjectStats();

  const filteredStats = stats.filter(s => statusFilter === 'all' || level(s) === statusFilter);
  return (
    <div className="space-y-6">
      <div className="page-header">
        <h2 className="sr-only">Subjects</h2>
        {activeSemesterId && stats.length > 0 && <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => {
            setError('');
            setMessage('');
            setRequirement(stats.every(s => s.requiredThreshold === stats[0].requiredThreshold) ? String(stats[0].requiredThreshold) : '');
          }}>Set % for all</Button>
          <Button onClick={() => setShowSubjectModal(true)}><Plus />Add Subject</Button>
        </div>}
      </div>
      {message && <p role="status" className="text-sm text-teal-900">{message}</p>}
      <Dialog open={requirement !== null} onOpenChange={open => { if (!open && !saving) setRequirement(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Set required attendance</DialogTitle>
            <DialogDescription>This replaces the requirement for all {stats.length} active subjects in {activeSemesterName}, including those hidden by filters.</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={applyRequirement}>
            <label className="block space-y-1 text-sm font-medium"><span>Required attendance (%)</span>
              <Input type="number" min="1" max="100" step="0.01" required placeholder="e.g. 85" value={requirement ?? ''}
                disabled={saving} onChange={event => setRequirement(event.target.value)} />
            </label>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <div className="form-actions">
              <Button type="button" variant="outline" disabled={saving} onClick={() => setRequirement(null)}>Cancel</Button>
              <Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Apply to all'}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      {stats.length > 0 && (
        <div className="flex gap-1 sm:flex-wrap" role="group" aria-label="Filter subjects">
          {(['all', ...Object.keys(levels)] as ('all' | Level)[]).map(key => {
            const count = key === 'all' ? stats.length : stats.filter(s => level(s) === key).length;
            return count > 0 && <button key={key} className="filter max-sm:grow max-sm:px-1 max-sm:text-xs" aria-pressed={key === statusFilter} onClick={() => setStatusFilter(key)}>
              {key === 'all' ? 'All' : levels[key].label} ({count})
            </button>;
          })}
        </div>
      )}

      {/* Subjects Grid */}
      {stats.length === 0 ? (
        <div className="status-block">
          <BookOpen className="size-7" />
          <h3>No subjects in {activeSemesterName || 'this semester'}</h3>
          <p>{activeSemesterId ? 'Add a subject to start tracking your attendance.' : 'Set up your semester first to start tracking attendance.'}</p>
          {activeSemesterId ? <Button onClick={() => setShowSubjectModal(true)}><Plus />Add Subject</Button>
            : <Button onClick={() => onNavigateTab?.('dashboard')}>Go to setup</Button>}
        </div>
      ) : filteredStats.length === 0 ? (
        <Card className="border-solid">
          <CardContent className="flex flex-col items-center justify-center p-8 text-center text-xs text-muted-foreground">
            No subjects match the selected filter. <Button variant="ghost" onClick={() => setStatusFilter('all')}>Show all</Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {filteredStats.map(subject => (
            <button key={subject.id} className="panel flex items-center interactive-card focus-visible:outline-2 focus-visible:outline-teal-700"
              onClick={() => setSelectedSubjectId(subject.id)}>
              <SubjectLine name={subject.name} percentage={subject.percentage} status={level(subject)} />
            </button>
          ))}
        </div>
      )}

      {/* Add Subject Modal */}
      {activeSemesterId && (
        <NewSubjectModal
          isOpen={showSubjectModal}
          onClose={() => setShowSubjectModal(false)}
          onSubjectCreated={() => refreshData(activeSemesterId)}
          semesterId={activeSemesterId}
        />
      )}
    </div>
  );
}
