import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';
import { useState, useEffect } from 'react';
import type React from 'react';
import { Edit2, X, Loader2, AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { api } from '@/src/lib/api';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSubjectUpdated: () => void;
  subject: {
    id: string;
    name: string;
    code?: string;
    type: string;
    requiredThreshold: string | number;
    unitWeight: number;
    instructor?: string;
    room?: string;
  };
}

export function EditSubjectModal({
  isOpen,
  onClose,
  onSubjectUpdated,
  subject,
}: Props) {
  const [name, setName] = useState(subject.name);
  const [type, setType] = useState<'Theory' | 'Lab' | 'Seminar' | 'Tutorial'>(
    (subject.type as any) || 'Theory'
  );
  const [threshold, setThreshold] = useState(String(subject.requiredThreshold || 75));
  const [unitWeight, setUnitWeight] = useState(subject.unitWeight || 1);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Sync state when subject prop changes
  useEffect(() => {
    setName(subject.name);
    setType((subject.type as any) || 'Theory');
    setThreshold(String(subject.requiredThreshold || 75));
    setUnitWeight(subject.unitWeight || 1);
    setError(null);
  }, [subject]);

  if (!isOpen) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const reqThreshold = Number(threshold);
    setIsSubmitting(true);
    setError(null);

    try {
      await api.put(`/api/subjects/${subject.id}`, {
        name: name.trim(),
        type,
        requiredThreshold: reqThreshold,
        personalTarget: null,
        unitWeight,
      });

      onSubjectUpdated();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to update subject');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={open => { if (!open && !isSubmitting) onClose(); }}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Edit Subject</DialogTitle>

        </DialogHeader>
        {error && (
          <div role="alert" className="p-3 text-sm bg-red-50 dark:bg-red-950/30 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-900 rounded-lg flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="EditSubject-0" className="text-xs font-medium block mb-1">Subject Name *</label>
            <input id="EditSubject-0"
              type="text"
              required
              placeholder="e.g. Operating Systems"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-md border bg-background focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>

          <div>
            <div>
              <span className="text-sm font-medium block mb-1">Class type</span>
              <div role="group" aria-label="Class type" className="grid grid-cols-2 gap-1 rounded-lg bg-muted">
                <button
                  type="button"
                  aria-pressed={type !== 'Lab'}
                  onClick={() => {
                    setType('Theory');
                    if (unitWeight === 2) setUnitWeight(1);
                  }}
                  className="filter px-1"
                >
                  Theory
                </button>
                <button
                  type="button"
                  aria-pressed={type === 'Lab'}
                  onClick={() => {
                    setType('Lab');
                    if (unitWeight === 1) setUnitWeight(2);
                  }}
                  className="filter px-1"
                >
                  Lab
                </button>
              </div>
            </div>
          </div>

          <div className="field-grid">
            <div>
              <label htmlFor="EditSubject-2" className="text-xs font-medium block mb-1">Required % *</label>
              <input id="EditSubject-2"
                type="number"
                min="1"
                max="100"
                step="0.01"
                required
                value={threshold}
                onChange={(e) => setThreshold(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-md border bg-background focus:outline-none focus:ring-2 focus:ring-primary"
              />

            </div>

            <div>
              <label htmlFor="subject-weight" className="text-xs font-medium block mb-1">Unit weight</label>
              <input id="subject-weight" type="number" min="1" max="5" required value={unitWeight}
                onChange={e => setUnitWeight(Number(e.target.value))}
                className="w-full rounded-md border bg-background px-3 py-2 text-sm" />
            </div>
          </div>
          <p className="text-sm text-muted-foreground">Unit weight counts each new class as 1 attendance unit, or 2 if your college counts a double period twice.</p>

          <div className="form-actions">
            <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={isSubmitting} className="gap-1.5">
              {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Save Changes
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

