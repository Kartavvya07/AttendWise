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

const COLORS = [
  '#3b82f6', '#0ea5e9', '#10b981', '#14b8a6',
  '#8b5cf6', '#f59e0b', '#ef4444', '#ec4899',
];

export function NewSubjectModal({
  isOpen,
  onClose,
  onSubjectCreated,
  semesterId,
}: Props) {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [type, setType] = useState<'Theory' | 'Lab' | 'Seminar' | 'Tutorial'>('Theory');
  const [threshold, setThreshold] = useState('75');
  const [safetyTarget, setSafetyTarget] = useState('');
  const [unitWeight, setUnitWeight] = useState(1);
  const [instructor, setInstructor] = useState('');
  const [room, setRoom] = useState('');
  const [selectedColor, setSelectedColor] = useState(COLORS[0]);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      await api.post('/api/subjects', {
        semesterId,
        name: name.trim(),
        code: code.trim() || undefined,
        type,
        requiredThreshold: reqThreshold,
        personalTarget: pTarget,
        unitWeight,
        instructor: instructor.trim() || undefined,
        room: room.trim() || undefined,
      });

      onSubjectCreated();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to create subject');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="bg-background border rounded-xl shadow-2xl w-full max-w-lg p-6 space-y-5">
        <div className="flex items-center justify-between border-b pb-4">
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-5 h-5 text-primary" />
            <h2 className="text-lg font-bold tracking-tight">Add New Subject</h2>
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
                    setUnitWeight(1);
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
                    setUnitWeight(2);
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

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium block mb-1">Required Threshold % *</label>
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
            </div>
            <div>
              <label className="text-xs font-medium block mb-1">Personal Target % (Optional)</label>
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
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium block mb-1">Instructor</label>
              <input
                type="text"
                placeholder="e.g. Dr. Ramesh"
                value={instructor}
                onChange={(e) => setInstructor(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-md border bg-background focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
            <div>
              <label className="text-xs font-medium block mb-1">Room / Hall</label>
              <input
                type="text"
                placeholder="e.g. Room 402"
                value={room}
                onChange={(e) => setRoom(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-md border bg-background focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
          </div>

          {/* Color Palette */}
          <div>
            <label className="text-xs font-medium block mb-2">Subject Color Accent</label>
            <div className="flex items-center gap-2">
              {COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setSelectedColor(c)}
                  className={`w-6 h-6 rounded-full transition-all ${
                    selectedColor === c ? 'ring-2 ring-primary ring-offset-2 scale-110' : 'opacity-80 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-4 border-t">
            <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting} className="gap-2">
              {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
              Create Subject
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
