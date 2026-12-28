import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';
import { useState } from 'react';
import type React from 'react';
import { Calendar, X, Loader2, AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { api } from '@/src/lib/api';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSemesterCreated: (semester?: { id: string; name: string }) => void;
}

export function NewSemesterModal({
  isOpen,
  onClose,
  onSemesterCreated,
}: Props) {
  const today = new Date().toISOString().slice(0, 10);
  const future = new Date(Date.now() + 120 * 86400000).toISOString().slice(0, 10);

  const [institutionName, setInstitutionName] = useState('');
  const [academicYear, setAcademicYear] = useState('2026-2027');
  const [name, setName] = useState('');
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(future);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (endDate <= startDate) {
      setError('End date must be after start date.');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const res = await api.post<{ semester: { id: string; name: string } }>('/api/semesters', {
        institutionName: institutionName.trim() || undefined,
        academicYear: academicYear.trim(),
        name: name.trim(),
        startDate,
        endDate,
        status: 'active',
      });

      onSemesterCreated(res.semester);
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to create semester');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={open => { if (!open && !isSubmitting) onClose(); }}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Create Academic Semester</DialogTitle>

        </DialogHeader>
        {error && (
          <div role="alert" className="p-3 text-sm bg-red-50 dark:bg-red-950/30 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-900 rounded-lg flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="NewSemester-0" className="text-xs font-medium block mb-1">College / Institution</label>
            <input id="NewSemester-0"
              type="text"
              placeholder="e.g. National Institute of Technology"
              value={institutionName}
              onChange={(e) => setInstitutionName(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-md border bg-background focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>

          <div className="field-grid">
            <div>
              <label htmlFor="NewSemester-1" className="text-xs font-medium block mb-1">Academic Year *</label>
              <input id="NewSemester-1"
                type="text"
                required
                placeholder="2026-2027"
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-md border bg-background focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
            <div>
              <label htmlFor="NewSemester-2" className="text-xs font-medium block mb-1">Semester Name *</label>
              <input id="NewSemester-2"
                type="text"
                required
                placeholder="e.g. Spring 2026 / Semester 4"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-md border bg-background focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
          </div>

          <div className="field-grid">
            <div>
              <label htmlFor="NewSemester-3" className="text-xs font-medium block mb-1">Start Date *</label>
              <input id="NewSemester-3"
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-md border bg-background focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
            <div>
              <label htmlFor="NewSemester-4" className="text-xs font-medium block mb-1">End Date *</label>
              <input id="NewSemester-4"
                type="date"
                required
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-md border bg-background focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
          </div>

          <div className="form-actions">
            <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting} className="gap-2">
              {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
              Create Semester
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
