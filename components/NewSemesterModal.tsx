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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="bg-background border rounded-xl shadow-2xl w-full max-w-lg p-6 space-y-5">
        <div className="flex items-center justify-between border-b pb-4">
          <div className="flex items-center gap-2.5">
            <Calendar className="w-5 h-5 text-primary" />
            <h2 className="text-lg font-bold tracking-tight">Create Academic Semester</h2>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} className="rounded-full w-8 h-8">
            <X className="w-4 h-4" />
          </Button>
        </div>

        {error && (
          <div className="p-3 text-xs bg-red-50 dark:bg-red-950/30 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-900 rounded-lg flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="text-xs font-medium block mb-1">College / Institution</label>
            <input
              type="text"
              placeholder="e.g. National Institute of Technology"
              value={institutionName}
              onChange={(e) => setInstitutionName(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-md border bg-background focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium block mb-1">Academic Year *</label>
              <input
                type="text"
                required
                placeholder="2026-2027"
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-md border bg-background focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
            <div>
              <label className="text-xs font-medium block mb-1">Semester Name *</label>
              <input
                type="text"
                required
                placeholder="e.g. Spring 2026 / Semester 4"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-md border bg-background focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium block mb-1">Start Date *</label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-md border bg-background focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
            <div>
              <label className="text-xs font-medium block mb-1">End Date *</label>
              <input
                type="date"
                required
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-md border bg-background focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-4 border-t">
            <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting} className="gap-2">
              {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
              Create Semester
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
