import { subjectColors as COLORS } from './ui/attendance';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';
import { useState } from 'react';
import type React from 'react';
import { BookOpen, X, Loader2, AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { api } from '@/src/lib/api';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSubjectCreated: () => void;
  semesterId: string;
}

export function NewSubjectModal({
  isOpen,
  onClose,
  onSubjectCreated,
  semesterId,
}: Props) {
  const [name, setName] = useState('');
  const [type, setType] = useState<'Theory' | 'Lab' | 'Seminar' | 'Tutorial'>('Theory');
  const [threshold, setThreshold] = useState('75');
  const [unitWeight, setUnitWeight] = useState(1);
  const [selectedColor, setSelectedColor] = useState(COLORS[0]);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const reqThreshold = Number(threshold);
    setIsSubmitting(true);
    setError(null);

    try {
      const result = await api.post<{subject: {id: string}}>('/api/subjects', {
        semesterId,
        name: name.trim(),
        type,
        requiredThreshold: reqThreshold,
        unitWeight,
      });

      try {
        localStorage.setItem('subject-accent:' + result.subject.id, selectedColor);
      } catch { /* The subject was saved even if local preferences are unavailable. */ }
      onSubjectCreated();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to create subject');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={open => { if (!open && !isSubmitting) onClose(); }}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Add New Subject</DialogTitle>

        </DialogHeader>
        {error && (
          <div role="alert" className="p-3 text-sm bg-red-50 dark:bg-red-950/30 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-900 rounded-lg flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="NewSubject-0" className="text-xs font-medium block mb-1">Subject Name *</label>
            <input id="NewSubject-0"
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
                    setUnitWeight(1);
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
                    setUnitWeight(2);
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
              <label htmlFor="NewSubject-2" className="text-xs font-medium block mb-1">Required % *</label>
              <input id="NewSubject-2"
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

          <fieldset>
            <legend className="text-sm font-medium">Subject color on this device</legend>
            <div className="flex flex-wrap gap-1">
              {COLORS.map((color,index) => (
                <label key={color} className="relative grid size-11 cursor-pointer place-items-center">
                  <input className="peer sr-only" type="radio" name="subjectColor" aria-label={['Blue','Sky','Green','Teal','Purple','Amber','Red','Pink'][index]}
                    checked={selectedColor === color} onChange={() => setSelectedColor(color)} />
                  <span className="grid size-7 place-items-center rounded-full peer-checked:ring-2 peer-checked:ring-foreground peer-checked:ring-offset-2 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4" style={{backgroundColor:color}}>
                    {selectedColor === color && <span aria-hidden="true" className="rounded-full bg-white px-1 text-xs font-bold">✓</span>}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="form-actions">
            <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting} className="gap-2">
              {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
              Create Subject
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
