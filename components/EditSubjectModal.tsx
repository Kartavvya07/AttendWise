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
    personalTarget?: string | number;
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
  const [code, setCode] = useState(subject.code || '');
  const [type, setType] = useState<'Theory' | 'Lab' | 'Seminar' | 'Tutorial'>(
    (subject.type as any) || 'Theory'
  );
  const [threshold, setThreshold] = useState(String(subject.requiredThreshold || 75));
  const [safetyTarget, setSafetyTarget] = useState(
    subject.personalTarget ? String(subject.personalTarget) : ''
  );
  const [unitWeight, setUnitWeight] = useState(subject.unitWeight || 1);
  const [instructor, setInstructor] = useState(subject.instructor || '');
  const [room, setRoom] = useState(subject.room || '');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Sync state when subject prop changes
  useEffect(() => {
    setName(subject.name);
    setCode(subject.code || '');
    setType((subject.type as any) || 'Theory');
    setThreshold(String(subject.requiredThreshold || 75));
    setSafetyTarget(subject.personalTarget ? String(subject.personalTarget) : '');
    setUnitWeight(subject.unitWeight || 1);
    setInstructor(subject.instructor || '');
    setRoom(subject.room || '');
    setError(null);
  }, [subject]);

  if (!isOpen) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const reqThreshold = Number(threshold);
    const pTarget = safetyTarget ? Number(safetyTarget) : undefined;

    if (pTarget !== undefined && pTarget < reqThreshold) {
      setError('Personal safety target cannot be lower than the required threshold.');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      await api.put(`/api/subjects/${subject.id}`, {
        name: name.trim(),
        code: code.trim() || null,
        type,
        requiredThreshold: reqThreshold,
        personalTarget: pTarget !== undefined ? pTarget : null,
        unitWeight,
        instructor: instructor.trim() || null,
        room: room.trim() || null,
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="bg-background border rounded-xl shadow-2xl w-full max-w-lg p-6 space-y-5">
        <div className="flex items-center justify-between border-b pb-4">
          <div className="flex items-center gap-2.5">
            <Edit2 className="w-5 h-5 text-primary" />
            <h2 className="text-lg font-bold tracking-tight">Edit Subject</h2>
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
            <label className="text-xs font-medium block mb-1">Subject Name *</label>
            <input
              type="text"
              required
              placeholder="e.g. Operating Systems"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-md border bg-background focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium block mb-1">Subject Code</label>
              <input
                type="text"
                placeholder="e.g. CS302"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-md border bg-background focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
            <div>
              <label className="text-xs font-medium block mb-1">Is this a Lab class?</label>
              <div className="grid grid-cols-2 gap-1.5 p-0.5 border rounded-md bg-muted/40 h-[38px] items-center">
                <button
                  type="button"
                  onClick={() => {
                    setType('Theory');
                    if (unitWeight === 2) setUnitWeight(1);
                  }}
                  className={`h-[30px] px-2 text-xs font-medium rounded transition-all flex items-center justify-center ${
                    type !== 'Lab'
                      ? 'bg-background text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  No (Theory)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setType('Lab');
                    if (unitWeight === 1) setUnitWeight(2);
                  }}
                  className={`h-[30px] px-2 text-xs font-medium rounded transition-all flex items-center justify-center ${
                    type === 'Lab'
                      ? 'bg-primary text-primary-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  Yes (Lab)
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-medium block mb-1">Threshold (%) *</label>
              <input
                type="number"
                min="1"
                max="100"
                step="0.5"
                required
                value={threshold}
                onChange={(e) => setThreshold(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-md border bg-background focus:outline-none focus:ring-2 focus:ring-primary"
              />
              <span className="text-[10px] text-muted-foreground">College requirement</span>
            </div>

            <div>
              <label className="text-xs font-medium block mb-1">Safety Target (%)</label>
              <input
                type="number"
                min="1"
                max="100"
                step="0.5"
                placeholder="e.g. 80"
                value={safetyTarget}
                onChange={(e) => setSafetyTarget(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-md border bg-background focus:outline-none focus:ring-2 focus:ring-primary"
              />
              <span className="text-[10px] text-muted-foreground">Personal buffer</span>
            </div>

            <div>
              <label className="text-xs font-medium block mb-1">Unit Weight</label>
              <input
                type="number"
                min="1"
                max="5"
                value={unitWeight}
                onChange={(e) => setUnitWeight(Math.max(1, parseInt(e.target.value, 10) || 1))}
                className="w-full px-3 py-2 text-sm rounded-md border bg-background focus:outline-none focus:ring-2 focus:ring-primary"
              />
              <span className="text-[10px] text-muted-foreground">1 for standard, 2 for lab</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium block mb-1">Instructor (Optional)</label>
              <input
                type="text"
                placeholder="e.g. Prof. Alan Turing"
                value={instructor}
                onChange={(e) => setInstructor(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-md border bg-background focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
            <div>
              <label className="text-xs font-medium block mb-1">Room / Hall (Optional)</label>
              <input
                type="text"
                placeholder="e.g. Room 402, Block C"
                value={room}
                onChange={(e) => setRoom(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-md border bg-background focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t">
            <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={isSubmitting} className="gap-1.5">
              {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Save Changes
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

