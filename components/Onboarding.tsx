import { FilePicker } from './ui/file-picker';
import { useState, type FormEvent } from 'react';
import { addMonths, format, parseISO } from 'date-fns';
import { ArrowLeft, ArrowRight, FileUp, PencilLine, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { onboardingIssue, onboardingSchema, type ImportedAttendance } from '@/lib/onboarding';
import { api, ApiError } from '@/src/lib/api';

type Method = 'manual' | 'file';
type SemesterFields = { name: string; institutionName?: string | null; academicYear: string; startDate: string; endDate: string };
type Subject = ImportedAttendance['subjects'][number];
type Draft = { id: string; name: string; code: string; type: NonNullable<Subject['type']>; requiredThreshold: string; attended: string; total: string; percentage: string };

const methods = [
  { id: 'manual', icon: PencilLine, title: 'Enter manually' },
  { id: 'file', icon: FileUp, title: 'Import a file' },
] as const;

function subjectDraft(subject?: Subject): Draft {
  return {
    id: crypto.randomUUID(),
    name: subject?.name ?? '',
    code: subject?.code ?? '',
    type: subject?.type ?? 'Theory',
    requiredThreshold: String(subject?.requiredThreshold ?? 75),
    attended: String(subject?.attended ?? ''),
    total: String(subject?.total ?? ''),
    percentage: String(subject?.percentage ?? ''),
  };
}

export function Onboarding({ semester: initialSemester, onDone }: {
  semester: SemesterFields | null;
  onDone: (semesterId?: string) => Promise<void>;
}) {
  const today = format(new Date(), 'yyyy-MM-dd');
  const [semester, setSemester] = useState({
    name: initialSemester?.name ?? 'Current Semester',
    institutionName: initialSemester?.institutionName ?? '',
    academicYear: initialSemester?.academicYear ?? format(new Date(), 'yyyy') + '-' + (new Date().getFullYear() + 1),
    startDate: initialSemester?.startDate ?? today,
    endDate: initialSemester?.endDate ?? format(addMonths(new Date(), 4), 'yyyy-MM-dd'),
  });
  const [asOf, setAsOf] = useState(today);
  const [rows, setRows] = useState<Draft[]>(() => [subjectDraft()]);
  const [source, setSource] = useState<Method>('manual');
  const [step, setStep] = useState<'choose' | 'upload' | 'review'>('choose');
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function selectMethod(method: Method) {
    setSource(method);
    setError('');
    setFiles([]);
    setStep(method === 'manual' ? 'review' : 'upload');
  }

  async function importFiles(event: FormEvent) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const file = files[0];
      if (!file || file.size > 6_000_000) throw new Error('Choose a file up to 6 MB.');
      const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
      if (!['xlsx', 'csv', 'tsv', 'json'].includes(extension)) {
        throw new Error('Choose an Excel, CSV, TSV, or JSON file.');
      }
      const { parseAttendanceFile, parseAttendanceWorkbook } = await import('@/lib/onboarding-file');
      const imported = extension === 'xlsx'
        ? await parseAttendanceWorkbook(await file.arrayBuffer())
        : parseAttendanceFile(await file.text(), extension);
      setSemester((current) => ({ ...current, ...imported.semester }));
      setAsOf(imported.asOf ?? today);
      setRows(imported.subjects.map(subjectDraft));
      setStep('review');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Import failed. Choose your files and try again.');
    } finally {
      setBusy(false);
    }
  }

  async function finish(event?: FormEvent) {
    event?.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (!event) {
        await api.post('/api/onboarding/skip');
        await onDone();
        return;
      }
      const number = (value: string) => value === '' ? undefined : Number(value);
      const result = onboardingSchema.safeParse({
        semester,
        asOf,
        source,
        subjects: rows.map(({ requiredThreshold, attended, total, percentage, ...row }) => ({
          ...row,
          requiredThreshold: number(requiredThreshold),
          attended: number(attended),
          total: number(total),
          percentage: number(percentage),
        })),
      });
      if (!result.success) throw new Error(onboardingIssue(result.error));

      const { semesterId } = await api.post<{ semesterId: string }>('/api/onboarding', result.data);
      await onDone(semesterId);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) {
        const status = await api.get<{ pending: boolean }>('/api/onboarding').catch(() => null);
        if (status?.pending === false) {
          await onDone();
          return;
        }
      }
      setError(cause instanceof Error ? cause.message : 'Setup could not be saved. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  function updateRow(id: string, changes: Partial<Draft>) {
    setRows((current) => current.map((row) => row.id === id ? { ...row, ...changes } : row));
  }

  return (
    <section aria-labelledby="onboarding-title" className="mx-auto max-w-2xl rounded-xl border bg-card">
      <header className="border-b p-4 sm:p-7">
        {step !== 'choose' && (
          <Button variant="outline" size="sm" disabled={busy} className="mb-4" onClick={() => { setStep('choose'); setError(''); }}>
            <ArrowLeft aria-hidden="true" /> Setup options
          </Button>
        )}
        <p className="mb-1 text-xs font-semibold text-teal-800">{step === 'choose' ? 'Get started' : step === 'upload' ? 'Step 1 of 2 · Import' : source === 'manual' ? 'Manual setup' : 'Step 2 of 2 · Review'}</p>
        <h2 id="onboarding-title" className="page-heading">
          {step === 'choose' ? 'Set up your semester' : step === 'upload' ? methods.find((method) => method.id === source)?.title : 'Review your semester'}
        </h2>
      </header>

      <div className="space-y-6 p-4 sm:p-7">
        {step === 'choose' && (
          <div className="divide-y divide-border/30 border-y border-border/30">
            {methods.map(({ id, icon: Icon, title }) => (
              <button key={id} type="button" disabled={busy} onClick={() => selectMethod(id)}
                className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-2 py-4 text-start hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:gap-4 sm:px-4">
                <span className="grid size-10 place-items-center rounded-lg bg-secondary text-teal-900"><Icon className="size-5" aria-hidden="true" /></span>
                <span className="font-semibold">{title}
                  {id === 'file' && <span className="block text-sm font-normal text-muted-foreground">Excel, CSV, TSV, JSON</span>}
                </span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </button>
            ))}
          </div>
        )}

        {step === 'upload' && (
          <form id="setup-data" onSubmit={importFiles} className="space-y-4">
            <FilePicker label="Attendance export" files={files} onFiles={next => { setError(''); setFiles(next); }}
              accept=".xlsx,.csv,.tsv,.json" hint="Excel, CSV, TSV, JSON" disabled={busy} />
            <p className="text-sm text-muted-foreground">Needs a subject column</p>
          </form>
        )}

        {step === 'review' && (
          <form id="setup-data" onSubmit={finish} className="space-y-7" onInvalid={(event) => {
            const details = (event.target as HTMLElement).closest('details');
            if (details) details.open = true;
          }}>
            <fieldset disabled={busy} className="min-w-0 space-y-6 [&_input]:max-sm:h-11">
              <details open={source !== 'manual' ? true : undefined}>
                <summary className="cursor-pointer py-2 text-sm font-semibold">Semester dates and details</summary>
                <p className="mb-3 text-sm text-muted-foreground">
                  {semester.name} ({format(parseISO(semester.startDate), 'd MMM yyyy')} to {format(parseISO(semester.endDate), 'd MMM yyyy')})
                </p>
                <div className="grid gap-4 sm:grid-cols-2">
                  {([
                    ['name', 'Semester name', 'text', 100],
                    ['institutionName', 'College (optional)', 'text', 200],
                    ['academicYear', 'Academic year', 'text', 50],
                    ['startDate', 'Semester starts', 'date'],
                    ['endDate', 'Semester ends', 'date'],
                  ] as const).map(([key, label, type, maxLength]) => (
                    <label key={key} className="space-y-1.5 text-sm font-medium">
                      <span>{label}</span>
                      <Input type={type} value={semester[key]} required={key !== 'institutionName'} maxLength={maxLength}
                        onChange={(event) => setSemester({ ...semester, [key]: event.target.value })} />
                    </label>
                  ))}
                  <label className="space-y-1.5 text-sm font-medium">
                    <span>Attendance as of</span>
                    <Input type="date" required max={today} value={asOf} onChange={(event) => setAsOf(event.target.value)} />
                  </label>
                </div>
              </details>

              <div className="space-y-3 border-t pt-5">
                <h3 className="text-lg font-bold">Subjects</h3>
                <p className="text-sm text-muted-foreground">At least one subject required.</p>
                {rows.map((row, index) => (
                  <fieldset key={row.id} className="min-w-0 space-y-2 rounded-md border border-border/30 px-3 pb-3">
                    <legend className="px-1 text-sm font-semibold">Subject {index + 1}</legend>
                    <div className="flex justify-end">
                      {rows.length > 1 && <Button variant="ghost" size="icon-sm" type="button" aria-label={'Remove subject ' + (index + 1)} disabled={rows.length === 1}
                        onClick={() => setRows((current) => current.filter(({ id }) => id !== row.id))}><Trash2 aria-hidden="true" /></Button>}
                    </div>
                    <div className="field-grid">
                      <label className="col-span-full space-y-1 text-sm"><span>Subject name</span>
                        <Input required maxLength={100} value={row.name} onChange={(event) => updateRow(row.id, { name: event.target.value })} />
                      </label>
                      <label className="space-y-1 text-sm"><span>Class type</span>
                        <select className="h-11 w-full min-w-0 rounded-md border border-input bg-transparent px-2 text-base focus-visible:outline-2 focus-visible:outline-ring sm:h-8 sm:text-sm"
                          value={row.type} onChange={(event) => updateRow(row.id, { type: event.target.value as Draft['type'] })}>
                          {['Theory', 'Lab', 'Tutorial', 'Seminar'].map((type) => <option key={type}>{type}</option>)}
                        </select>
                      </label>
                      {([
                        ['attended', 'Attended', 1_000_000, 1],
                        ['total', 'Total classes', 1_000_000, 1],
                        ['percentage', 'Attendance %', 100, 0.01],
                        ['requiredThreshold', 'Required %', 100, 0.01],
                      ] as const).map(([key, label, max, stepSize]) => (
                        <label key={key} className="space-y-1 text-sm"><span>{label}</span>
                          <Input type="number" min={0} max={max} step={stepSize} value={row[key]}
                            readOnly={key === 'percentage' && row.attended !== '' && row.total !== ''}
                            onChange={(event) => updateRow(row.id, { [key]: event.target.value })} />
                        </label>
                      ))}
                    </div>
                  </fieldset>
                ))}
                <Button type="button" variant="outline" disabled={rows.length >= 100} onClick={() => setRows((current) => [...current, subjectDraft()])}>
                  <Plus aria-hidden="true" /> Add subject
                </Button>
              </div>
            </fieldset>
          </form>
        )}

        {error && <p role="alert" className="text-sm font-medium text-destructive">{error}</p>}
        <div className="form-actions">
          <Button variant="ghost" disabled={busy} onClick={() => finish()}>Set up later</Button>
          {step !== 'choose' && <Button type="submit" form="setup-data" disabled={busy || (step === 'upload' && !files.length)}>
            {step === 'upload' ? (busy ? 'Reading attendance…' : 'Review imported data') : (busy ? 'Saving setup…' : 'Create dashboard')} <ArrowRight />
          </Button>}
        </div>
      </div>
    </section>
  );
}
