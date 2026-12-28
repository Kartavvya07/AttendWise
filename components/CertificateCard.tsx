import { useEffect, useRef, useState } from 'react';
import { FileText } from 'lucide-react';
import { Dialog, DialogTrigger } from './ui/dialog';
import { CertificateViewer } from './CertificateViewer';
import { format, parseISO } from 'date-fns';
import type { CertificateItem } from './CertificationVault';
import type { CertificateSession } from '@/lib/certificateAttendance';
import { subjectInitials } from '@/lib/subjectInitials';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';
import { Button } from './ui/button';
import { Input } from './ui/input';

type AttendanceChoice = 'granted' | 'pending';
interface Props {
  cert: CertificateItem;
  linked: CertificateSession[];
  updating: boolean;
  onManage: (action: 'dates' | 'delete') => void;
  onLink?: () => void;
  onAttendance: (item: CertificateSession, status: AttendanceChoice) => void;
  onPoints: (value: number | null) => Promise<boolean>;
}

function dateLabel(date: string) {
  return format(parseISO(date), 'd MMM yyyy');
}

function CertificatePreview({ url, pdf }: { url: string; pdf: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');

  useEffect(() => {
    const page = canvas.current;
    if (!page) return;
    const controller = new AbortController();
    const { signal } = controller;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      import('../lib/pdfCertificate')
        .then(({ renderCertificatePreview }) => renderCertificatePreview(url, page, signal))
        .then(() => { if (!signal.aborted) setState('ready'); })
        .catch(() => { if (!signal.aborted) setState('failed'); });
    }, { rootMargin: '200px' });
    observer.observe(page);
    return () => {
      observer.disconnect();
      controller.abort();
    };
  }, [url, pdf]);

  const paper = 'max-h-full max-w-full rounded-sm shadow-sm motion-safe:transition-opacity ' +
    (state === 'ready' ? 'opacity-100' : 'opacity-0');
  return (
    <div aria-hidden="true" className="relative flex aspect-[8/5] items-center justify-center rounded-t-xl border-b bg-muted p-3">
      {state !== 'ready' && <FileText className="absolute size-9 text-muted-foreground" />}
      {pdf ? <canvas ref={canvas} className={paper} /> :
        <img src={url} alt="" loading="lazy" decoding="async" className={paper}
          onLoad={() => setState('ready')} onError={() => setState('failed')} />}
    </div>
  );
}

export function CertificateCard({cert, linked, updating, onManage, onLink, onAttendance, onPoints}: Props) {
  const [open, setOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [points, setPoints] = useState('');
  function changeOpen(next: boolean) {
    setOpen(next);
    if (!next) setEditing(false);
  }
  const file = cert.documentOriginalName || cert.documentPath;
  const url = '/api/vault/certificates/' + cert.id + '/document';
  const pdf = cert.documentMimeType === 'application/pdf' || /\.pdf$/i.test(file || '');
  const date = cert.startDate;
  const labels = [...new Set(linked.map(item => subjectInitials(item.subjectName)))];
  const groups = linked.filter((item, i) => linked.findIndex(other =>
    other.subjectId === item.subjectId && other.date === item.date) === i);
  const title = <span className="wrap-anywhere text-lg font-semibold leading-snug">{cert.eventName}</span>;
  return (
    <article className="relative grid min-w-0 grid-cols-1 rounded-xl border bg-card interactive-card focus-within:border-teal-700">
      {file && <CertificatePreview url={url} pdf={pdf} />}
      <div className="col-start-1 row-start-2 flex min-h-24 flex-col gap-3 p-4">
        <h3 className="pe-9 text-start">
          {file ? <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
            <DialogTrigger aria-label={'Open certificate for ' + cert.eventName}
              className="text-start after:absolute after:inset-0 after:rounded-xl focus-visible:after:outline-2 focus-visible:after:outline-teal-700">
              {title}
            </DialogTrigger>
            <CertificateViewer url={url} pdf={pdf} title={cert.eventName} filename={cert.documentOriginalName}
              onDismiss={() => setPreviewOpen(false)} />
          </Dialog> : title}
        </h3>
        <div className="mt-auto flex flex-wrap items-end justify-between gap-3 text-sm tabular-nums">
          <span className="text-muted-foreground">{date ? dateLabel(date) : 'Date unavailable'}
            {cert.endDate && cert.endDate !== date && ' – ' + dateLabel(cert.endDate)}
            {labels.length > 0 && ' \u00b7 ' + labels.join(', ')}</span>
          {cert.activityPoints != null && <strong className="shrink-0 text-teal-900">{Number(cert.activityPoints).toLocaleString()} pts</strong>}
        </div>
      </div>
      <Popover open={open} onOpenChange={changeOpen}>
        <PopoverTrigger className="z-10 col-start-1 row-start-2 me-1 mt-1.5 grid size-11 place-items-center self-start justify-self-end rounded-full hover:bg-secondary aria-expanded:bg-secondary"
          aria-label={'Manage ' + cert.eventName}>
          <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
            <circle cx="4" cy="10" r="1.7"/><circle cx="10" cy="10" r="1.7"/><circle cx="16" cy="10" r="1.7"/>
          </svg>
        </PopoverTrigger>
        <PopoverContent align="end" aria-label={'Manage ' + cert.eventName}
          className="max-h-[var(--available-height)] w-80 max-w-[var(--available-width)] overflow-y-auto overscroll-contain rounded-xl border bg-card p-3">
          <div className="flex items-center justify-between gap-1 border-b pb-2">
            <button type="button" disabled={updating} onClick={() => { changeOpen(false); onManage('dates'); }}
              className="flex h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-teal-900 hover:bg-secondary">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
                <path d="M4 16 16.5 3.5a2.8 2.8 0 0 1 4 4L8 20l-5 1 1-5ZM14 6l4 4"/>
              </svg>
              Edit certificate
            </button>
            <button type="button" disabled={updating} onClick={() => { changeOpen(false); onManage('delete'); }}
              aria-label={'Delete certificate for ' + cert.eventName} title="Delete certificate"
              className="grid size-11 place-items-center rounded-full text-destructive hover:bg-destructive/10">
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M3 6h18M9 6V3h6v3M5 6l1 14a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1l1-14M10 10v7m4-7v7"/>
              </svg>
            </button>
          </div>
          {groups.map(item => {
            const same = linked.filter(i => i.subjectId === item.subjectId && i.date === item.date);
            const editable = same.find(i => i.status !== 'institution_verified_approved');
            const granted = !editable || editable.status === 'student_reported_approved';
            const label = item.subjectName + ' on ' + dateLabel(item.date);
            return <div key={item.subjectId + item.date} className="border-b py-2">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="wrap-anywhere font-medium">{item.subjectName}</p>
                  <p className="text-xs text-muted-foreground">{dateLabel(item.date)}{same.length > 1 && ' · ' + same.length + ' classes'}</p>
                </div>
                <button type="button" role="switch" aria-checked={granted} aria-label={'Attendance granted for ' + label}
                  disabled={updating || !editable} onClick={() => onAttendance(item, granted ? 'pending' : 'granted')}
                  className="flex min-h-11 shrink-0 items-center gap-2 text-xs font-medium">
                  {!editable ? 'Verified' : granted ? 'Granted' : editable.status === 'pending' ? 'Pending' : 'Not granted'}
                  <span className={'flex h-6 w-10 rounded-full p-1 ' + (granted ? 'justify-end bg-teal-800' : 'bg-slate-500')}>
                    <span className="size-4 rounded-full bg-white" />
                  </span>
                </button>
              </div>
              {same.some(i => !i.eligible) && <p className="text-xs text-muted-foreground">Covered by baseline</p>}
            </div>;
          })}
          {editing ? <form className="space-y-2 pt-3" onSubmit={async e => {
            e.preventDefault();
            if (await onPoints(points === '' ? null : Number(points))) setEditing(false);
          }}>
            <label>Activity points<Input type="number" min="0" max="99999999.99" step="0.01" value={points}
              onChange={e => setPoints(e.target.value)} disabled={updating} /></label>
            <div className="flex gap-2"><Button size="sm" disabled={updating} type="submit">Save points</Button>
              <Button size="sm" type="button" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button></div>
          </form> : <div className="flex flex-wrap justify-between gap-x-2 pt-1">
            {onLink && <Button variant="link" className="px-0" onClick={() => { changeOpen(false); onLink(); }}>Link absences</Button>}
            <Button variant="link" className="px-0" onClick={() => {
              setPoints(cert.activityPoints == null ? '' : String(Number(cert.activityPoints))); setEditing(true);
            }}>{cert.activityPoints == null ? 'Add points' : 'Edit points'}</Button>
          </div>}
          {cert.notes && <p className="wrap-anywhere pb-1 text-xs text-muted-foreground">{cert.notes}</p>}
        </PopoverContent>
      </Popover>
    </article>
  );
}
