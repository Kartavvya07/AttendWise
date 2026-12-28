import { format, parseISO } from 'date-fns';
import { certificateTitle } from '@/lib/certificateTitle';
import { useAuth } from '@/src/context/AuthContext';
import { CERTIFICATE_SCAN_LIMIT } from '../lib/certificateLimits';
import { matchingEvent, duplicateMessage } from '../lib/certificateDuplicate';
import { FilePicker } from './ui/file-picker';
import { useState, useEffect } from 'react';
import type React from 'react';
import { useAttendance, type ServerSession } from '@/lib/useAttendance';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { api, ApiError } from '@/src/lib/api';
import { CertificateCard } from './CertificateCard';

export interface CertificateItem {
  id: string;
  userId: string;
  eventName: string;
  activityPoints?: string | null;
  organizer?: string | null;
  recipientName?: string | null;
  issueDate?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  credentialId?: string | null;
  documentPath?: string | null;
  documentOriginalName?: string | null;
  documentMimeType?: string | null;
  documentSizeBytes?: number | null;
  coverageType: 'time_slot' | 'full_day' | 'unspecified';
  notes?: string | null;
  createdAt: string;
}

import type { CertificateSession } from '@/lib/certificateAttendance';

export function CertificationVault() {
  const { user } = useAuth();
  const { activeSemesterId, serverSubjects } = useAttendance();

  const [savedInBatch, setSavedInBatch] = useState<CertificateItem[]>([]);
  const [certificates, setCertificates] = useState<CertificateItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Upload Modal State
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [queue, setQueue] = useState<File[]>([]);
  const [batchSize, setBatchSize] = useState(0);
  const [savedCount, setSavedCount] = useState(0);
  const [linkedInBatch, setLinkedInBatch] = useState<string[]>([]);
  const [points, setPoints] = useState('');
  const [uploadEventName, setUploadEventName] = useState('');
  const [uploadOrganizer, setUploadOrganizer] = useState('');
  const [uploadRecipient, setUploadRecipient] = useState('');
  const [uploadStartDate, setUploadStartDate] = useState('');
  const [uploadEndDate, setUploadEndDate] = useState('');
  const [uploadStartTime, setUploadStartTime] = useState('');
  const [uploadEndTime, setUploadEndTime] = useState('');
  const [uploadNotes, setUploadNotes] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const [fileBase64, setFileBase64] = useState<string | null>(null);
  const [fileMimeType, setFileMimeType] = useState('');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isExtracting, setIsExtracting] = useState(false);

  // Certificate upload and attendance selection
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [selectedCertId, setSelectedCertId] = useState('');
  const [recordedSessions, setRecordedSessions] = useState<ServerSession[] | null>(null);
  const [sessionLoadError, setSessionLoadError] = useState<string | null>(null);
  const [sessionLoadAttempt, setSessionLoadAttempt] = useState(0);
  const [excludedSessions, setExcludedSessions] = useState<string[]>([]);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [items, setItems] = useState<CertificateSession[]>([]);
  const [error, setError] = useState('');
  const [updating, setUpdating] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let current = true;
    setIsLoading(true);
    setError('');
    Promise.all([
      api.get<{certificates: CertificateItem[]}>('/api/vault/certificates'),
      activeSemesterId ? api.get<{items: CertificateSession[]}>('/api/vault/attendance?semesterId=' + activeSemesterId) : {items: []},
    ]).then(([vault, attendance]) => {
      if (!current) return;
      setCertificates(vault.certificates.map(cert => ({ ...cert, eventName: certificateTitle(cert.eventName, user?.displayName) })));
      setItems(attendance.items);
    }).catch(() => {
      if (current) setError('Could not load your certificates. Please retry.');
    }).finally(() => { if (current) setIsLoading(false); });
    return () => { current = false; };
  }, [activeSemesterId, revision]);

  const [management, setManagement] = useState<{ cert: CertificateItem; action: 'dates' | 'delete' } | null>(null);
  const [managementError, setManagementError] = useState('');

  async function manageCertificate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!management || updating) return;
    const { action, cert } = management;
    const path = '/api/vault/certificates/' + cert.id;
    const form = new FormData(event.currentTarget);
    setUpdating(true);
    setManagementError('');
    try {
      if (action === 'delete') {
        await api.delete(path + '?unlink=true');
        setUploadNotice('Certificate deleted.');
      } else {
        await api.patch(path + '/dates', { eventName: certificateTitle(String(form.get('eventName'))), startDate: form.get('startDate'), endDate: form.get('endDate') || null });
        setUploadNotice('Certificate updated.');
      }
      setManagement(null);
      setRevision(n => n + 1);
    } catch (error) {
      setManagementError(error instanceof ApiError ? error.message : 'Could not update the certificate. Please retry.');
    } finally { setUpdating(false); }
  }

  async function savePoints(id: string, activityPoints: number | null) {
    setUpdating(true);
    setError('');
    try {
      const result = await api.patch<{activityPoints: string | null}>('/api/vault/certificates/' + id + '/points', {activityPoints});
      setCertificates(old => old.map(c => c.id === id ? {...c, activityPoints: result.activityPoints} : c));
      return true;
    } catch {
      setError('Could not update activity points. Please retry.');
      return false;
    } finally { setUpdating(false); }
  }

  async function setDay(item: CertificateSession, status: 'pending' | 'granted') {
    const {certificateId: id, subjectId, date} = item;
    setUpdating(true);
    setError('');
    setUploadNotice(null);
    try {
      await api.patch('/api/vault/certificates/' + id + '/attendance', { semesterId: activeSemesterId, subjectId, date, status });
      setItems(old => old.map(i => i.certificateId === id && i.subjectId === subjectId && i.date === date && i.status !== 'institution_verified_approved'
        ? { ...i, status: status === 'granted' ? 'student_reported_approved' : 'pending' } : i));
    } catch {
      setError('Could not update attendance. Please retry.');
    } finally { setUpdating(false); }
  }

  // Handle File Selection
  const readCertificate = (file?: File) => {
    setUploadError(null);
    if (!file) {
      setSelectedFile(null);
      setFileBase64(null);
      return;
    }

    const allowedTypes = ['application/pdf', 'image/jpeg', 'image/png'];
    const allowedExts = ['.pdf', '.jpg', '.jpeg', '.png'];
    const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();

    if (!allowedTypes.includes(file.type) && !allowedExts.includes(ext)) {
      setUploadError('Choose a PDF, PNG, or JPEG file');
      setSelectedFile(null);
      setFileBase64(null);
      return;
    }

    if (file.size > (import.meta.env.VITE_VERCEL_ENV ? 3 : 5) * 1024 * 1024) {
      setUploadError(`File size exceeds the ${import.meta.env.VITE_VERCEL_ENV ? 3 : 5} MB limit`);
      setSelectedFile(null);
      setFileBase64(null);
      return;
    }

    resetUploadForm();
    setSelectedFile(file);
    setUploadEventName(certificateTitle(file.name, user?.displayName));
    setIsExtracting(true);
    const mimeType = allowedTypes.includes(file.type)
      ? file.type
      : ext === '.pdf' ? 'application/pdf' : ext === '.png' ? 'image/png' : 'image/jpeg';
    setFileMimeType(mimeType);
    const reader = new FileReader();
    reader.onload = async () => {
      const encoded = reader.result as string;
      setFileBase64(encoded);
      let tryPdfDates = mimeType === 'application/pdf';
      try {
        const result = await api.post<{ metadata: Record<string, string> }>('/api/vault/certificates/extract', {
          mimeType,
          fileBase64: encoded,
        });
        const metadata = result.metadata;
        setPoints(metadata.activityPoints == null ? '' : String(metadata.activityPoints));
        setUploadEventName(certificateTitle(metadata.eventName || file.name, user?.displayName));
        setUploadOrganizer(metadata.organizer || '');
        setUploadRecipient(metadata.recipientName || '');
        if (metadata.startDate) tryPdfDates = false;
        setUploadStartDate(metadata.startDate || '');
        setUploadEndDate(metadata.endDate !== metadata.startDate ? metadata.endDate || '' : '');
        setUploadStartTime(metadata.startTime || '');
        setUploadEndTime(metadata.endTime || '');
        setUploadNotes(metadata.notes || '');
      } catch (error) {
        if (error instanceof ApiError && [401, 409].includes(error.status)) tryPdfDates = false;
        if (error instanceof ApiError && error.status === 409) setFileBase64('');
        setUploadError(error instanceof ApiError
          ? error.status === 401 ? 'Your session expired. Sign in again to read the certificate.' : error.message
          : 'Could not reach the server. Check your connection or enter the event dates.');
      } finally {
        if (tryPdfDates) {
          try {
            const { readPdfDates } = await import('../lib/pdfCertificate');
            const dates = await readPdfDates(file);
            if (dates) {
              setUploadStartDate(dates.startDate);
              setUploadEndDate(dates.endDate || '');
            }
          } catch {
            // Image-only or unreadable PDFs can still be reviewed manually.
          }
        }
        setIsExtracting(false);
      }
    };
    reader.onerror = () => {
      setIsExtracting(false);
      setUploadError('Failed to read file');
    };
    reader.readAsDataURL(file);
  };

  const uploadCertificate = async () => {
    if (!selectedFile || !fileBase64) throw new Error('Choose a certificate file.');
    return api.post<{ certificate: CertificateItem; claimedDates: string[] }>('/api/vault/certificates/upload', {
      eventName: certificateTitle(uploadEventName, user?.displayName),
      activityPoints: points === '' ? null : Number(points),
      organizer: uploadOrganizer.trim() || null,
      recipientName: uploadRecipient.trim() || null,
      startDate: uploadStartDate || null,
      endDate: uploadEndDate || null,
      startTime: uploadStartTime || null,
      endTime: uploadEndTime || null,
      notes: uploadNotes.trim() || null,
      fileName: selectedFile.name,
      mimeType: fileMimeType,
      fileBase64,
      attendance: activeSemesterId && includedSessions.length ? {
        semesterId: activeSemesterId,
        sessionIds: includedSessions.map((session) => session.id),
      } : undefined,
    });
  };

  const resetUploadForm = () => {
    setUploadEventName('');
    setPoints('');
    setUploadOrganizer('');
    setUploadRecipient('');
    setUploadStartDate('');
    setUploadEndDate('');
    setUploadStartTime('');
    setUploadEndTime('');
    setUploadNotes('');
    setSelectedFile(null);
    setFileBase64(null);
    setFileMimeType('');
    setUploadError(null);
    setIsExtracting(false);
  };

  const openUploadForm = () => {
    resetUploadForm();

    setSelectedCertId('');
    setUploadNotice(null);
    setSaveError(null);
    setExcludedSessions([]);
    setIsUploadOpen(true);
  };

  function beginBatch(files: File[]) {
    if (!files.length || isExtracting || isSaving) return;
    if (files.length > CERTIFICATE_SCAN_LIMIT) {
      setUploadError('You selected ' + files.length + ' files. Choose up to ' + CERTIFICATE_SCAN_LIMIT + ' at a time.');
      return;
    }
    setBatchSize(files.length);
    setSavedCount(0);
    setLinkedInBatch([]);
    setSavedInBatch([]);
    setUploadNotice(null);
    setQueue(files);
    startFile(files[0]);
  }

  function startFile(file: File) {
    resetUploadForm();
    setSelectedCertId('');
    setExcludedSessions([]);
    setSaveError(null);
    readCertificate(file);
  }

  function finishBatch(saved: number) {
    setQueue([]);
    setBatchSize(0);
    setSavedCount(0);
    setLinkedInBatch([]);
    setSavedInBatch([]);
    resetUploadForm();
    setSaveError(null);
    setExcludedSessions([]);
    setIsUploadOpen(false);
    if (saved) {
      setUploadNotice(saved === 1 ? 'Certificate saved.' : saved + ' certificates saved.');
      setIsLoading(true);
      setRevision(n => n + 1);
    }
  }

  function advance(saved: boolean) {
    const count = savedCount + Number(saved);
    if (queue.length <= 1) return finishBatch(count);
    setSavedCount(count);
    setQueue(queue.slice(1));
    startFile(queue[1]);
  }

  const selectCertificate = (id: string) => {
    resetUploadForm();
    setSelectedCertId(id);
    setSaveError(null);
    setExcludedSessions([]);
    const certificate = certificates.find((item) => item.id === id);
    setUploadStartDate(certificate?.startDate || '');
    setUploadEndDate(certificate?.endDate || '');
    setUploadStartTime(certificate?.startTime || '');
    setUploadEndTime(certificate?.endTime || '');
  };

  useEffect(() => {
    if (!isUploadOpen && !selectedFile) return;
    let cancelled = false;
    setRecordedSessions(null);
    setSessionLoadError(null);
    api.get<{ sessions: ServerSession[] }>('/api/sessions').then(({ sessions }) => {
      if (!cancelled) setRecordedSessions(sessions);
    }).catch((error: unknown) => {
      if (cancelled) return;
      setSessionLoadError(error instanceof ApiError && error.status === 401
        ? 'Your session expired. Sign in again to load missed classes.'
        : 'Could not load missed classes.');
    });
    return () => { cancelled = true; };
  }, [isUploadOpen, selectedFile, sessionLoadAttempt]);

  const eventEndDate = uploadEndDate || uploadStartDate;
  const matchingSessions: ServerSession[] = recordedSessions && !isExtracting && uploadStartDate && (fileBase64 || selectedCertId)
    ? recordedSessions.filter((session) =>
        !linkedInBatch.includes(session.id) &&
        !items.some(i => i.sessionId === session.id && (i.certificateId === selectedCertId || i.status !== 'rejected')) &&
        serverSubjects.some((subject) => subject.id === session.subjectId && subject.semesterId === activeSemesterId) &&
        session.status === 'conducted' &&
        session.outcome === 'absent' &&
        session.sessionDate >= uploadStartDate &&
        session.sessionDate <= eventEndDate &&
        (!uploadStartTime || !uploadEndTime || (
          session.startTime && session.endTime &&
          session.startTime < uploadEndTime && session.endTime > uploadStartTime
        ))
      )
    : [];
  const includedSessions = matchingSessions.filter((session) => !excludedSessions.includes(session.id));

  const duplicate = fileBase64 && !isExtracting && matchingEvent([...certificates, ...savedInBatch], {
    eventName: uploadEventName, startDate: uploadStartDate, endDate: uploadEndDate,
  });
  const canSave = !duplicate && (!!selectedCertId || !!uploadEventName.trim()) && !isExtracting && !isSaving
    && (!uploadStartDate || eventEndDate >= uploadStartDate)
    && (!activeSemesterId || !uploadStartDate || recordedSessions !== null || !!sessionLoadError)
    && (!!fileBase64 || (!!selectedCertId && includedSessions.length > 0));

  const handleSaveCertificate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSave) return;

    setIsSaving(true);
    setSaveError(null);
    try {

      const result: { certificate?: CertificateItem; claimedDates: string[] } = selectedCertId && activeSemesterId
        ? await api.post<{claimedDates: string[]}>('/api/vault/certificates/' + selectedCertId + '/attendance', {
            semesterId: activeSemesterId, sessionIds: includedSessions.map(s => s.id),
          })
        : await uploadCertificate();
      if (!selectedCertId) {
        const saved = result.certificate;
        if (saved) setSavedInBatch(old => [...old, saved]);
        if (result.claimedDates.length) setLinkedInBatch(old => [...old, ...includedSessions.map(s => s.id)]);
        advance(true);
        return;
      }
      setUploadNotice(result.claimedDates.length ? 'Absences linked. Mark granted only after college confirmation.'
        : selectedCertId ? 'No new absences to link.' : 'Certificate saved.');
      resetUploadForm();
      setIsUploadOpen(false);
      setIsLoading(true);
      setRevision(n => n + 1);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not save the certificate.');
    } finally {
      setIsSaving(false);
    }
  };

  const inline = !isLoading && !error && certificates.length === 0;
  const previewable = certificates.filter(cert => cert.documentOriginalName || cert.documentPath);
  const uploadForm = (
    <form onSubmit={handleSaveCertificate} key={batchSize - queue.length} className="min-w-0 space-y-4">
      {!selectedCertId && <div className="space-y-3">
        {batchSize > 1 && <div className="space-y-2" role="status">
          <div className="flex justify-between gap-2 text-sm font-medium">
            <span>Certificate {batchSize - queue.length + 1} of {batchSize}</span><span>{savedCount} saved</span>
          </div>
          <progress className="block h-1.5 w-full accent-teal-800" aria-label="Certificates reviewed" max={batchSize} value={batchSize - queue.length} />
          <p className="wrap-anywhere text-sm">{queue[0]?.name}</p>
        </div>}
        {batchSize <= 1 && <FilePicker label={selectedFile ? 'Replace certificate' : 'Choose certificate files'}
          multiple accept="application/pdf,image/png,image/jpeg" disabled={isExtracting || isSaving}
          files={selectedFile ? [selectedFile] : []} onFiles={beginBatch}
          hint={`Up to ${CERTIFICATE_SCAN_LIMIT} files · PDF, PNG or JPEG · Up to ${import.meta.env.VITE_VERCEL_ENV ? 3 : 5} MB each`} />}
      </div>}
      {isExtracting && <p role="status" className="text-sm text-muted-foreground">Reading certificate...</p>}
      {uploadError && <p role="alert" className="text-sm text-destructive">{uploadError}</p>}

      {!isExtracting && (fileBase64 || selectedCertId) && (
        <div className="space-y-3">
          {fileBase64 && <label className="block space-y-1 text-sm font-medium">
            <span>Event name</span>
            <Input required value={uploadEventName} disabled={isSaving} maxLength={200}
              onChange={event => setUploadEventName(event.target.value)} />
          </label>}
          {duplicate && <p role="alert" className="text-sm text-destructive">
            {duplicateMessage(duplicate)} Check the event name and dates or {batchSize > 1 ? 'skip this file' : 'choose another file'}.
          </p>}
          {fileBase64 && <label className="block space-y-1 text-sm font-medium">
            <span>Activity points (optional)</span>
            <Input type="number" min="0" max="99999999.99" step="0.01" placeholder="Enter points if awarded"
              value={points} disabled={isSaving} onChange={event => setPoints(event.target.value)} />
          </label>}
          {fileBase64 && (
            <details>
              <summary className="cursor-pointer text-sm font-medium">Certificate details</summary>
              <fieldset className="mt-2 grid grid-cols-2 gap-3 text-sm" disabled={isSaving}>
                <label className="space-y-1">
                  <span>Organizer</span>
                  <Input value={uploadOrganizer} maxLength={200} onChange={(event) => setUploadOrganizer(event.target.value)} />
                </label>
                <label className="space-y-1">
                  <span>Recipient</span>
                  <Input value={uploadRecipient} maxLength={100} onChange={(event) => setUploadRecipient(event.target.value)} />
                </label>
                <label className="col-span-2 space-y-1">
                  <span>Notes</span>
                  <Input value={uploadNotes} maxLength={1000} onChange={(event) => setUploadNotes(event.target.value)} />
                </label>
              </fieldset>
            </details>
          )}
          {!selectedCertId && <>
          <details open={!uploadStartDate || (recordedSessions !== null && !matchingSessions.length)}>
            <summary className="cursor-pointer text-sm text-muted-foreground">
              {uploadStartDate
                ? `Event date: ${uploadStartDate}${eventEndDate !== uploadStartDate ? ` to ${eventEndDate}` : ''}`
                : 'Event dates'}
            </summary>
            <div className="mt-2 grid grid-cols-2 gap-3">
              <label className="space-y-1 text-sm">
                <span>Event date</span>
                <Input type="date" value={uploadStartDate} disabled={isSaving}
                  onChange={(event) => {
                    setUploadStartDate(event.target.value);
                    setExcludedSessions([]);
                  }} />
              </label>
              <label className="space-y-1 text-sm">
                <span>End date (optional)</span>
                <Input type="date" value={uploadEndDate} min={uploadStartDate} disabled={isSaving}
                  onChange={(event) => {
                    setUploadEndDate(event.target.value);
                    setExcludedSessions([]);
                  }} />
              </label>
              <label className="space-y-1 text-sm">
                <span>Start time (optional)</span>
                <Input type="time" value={uploadStartTime} disabled={isSaving}
                  onChange={(event) => {
                    setUploadStartTime(event.target.value);
                    setExcludedSessions([]);
                  }} />
              </label>
              <label className="space-y-1 text-sm">
                <span>End time (optional)</span>
                <Input type="time" value={uploadEndTime} disabled={isSaving}
                  onChange={(event) => {
                    setUploadEndTime(event.target.value);
                    setExcludedSessions([]);
                  }} />
              </label>
            </div>
          </details>
          </>}
          {matchingSessions.length > 0 && (
            <fieldset className="space-y-2" disabled={isSaving}>
              <legend className="text-sm font-medium">Select missed classes</legend>
              {matchingSessions.map((session) => (
                <label key={session.id} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={!excludedSessions.includes(session.id)}
                    onChange={(event) => setExcludedSessions(event.target.checked
                      ? excludedSessions.filter((id) => id !== session.id)
                      : [...excludedSessions, session.id])} />
                  <span>{session.subjectName} / {format(parseISO(session.sessionDate), 'd MMM yyyy')} / Period {session.periodNumber}</span>
                </label>
              ))}
            </fieldset>
          )}
          {activeSemesterId && uploadStartDate && sessionLoadError && (
            <div className="flex flex-wrap items-center gap-2">
              <p role="alert" className="text-sm text-destructive">{sessionLoadError}</p>
              <Button type="button" size="sm" variant="outline" onClick={() => setSessionLoadAttempt((attempt) => attempt + 1)}>
                Retry class lookup
              </Button>
            </div>
          )}
          {activeSemesterId && uploadStartDate && !sessionLoadError && !recordedSessions && <p role="status" className="text-sm text-muted-foreground">Finding missed classes...</p>}
          {recordedSessions && uploadStartDate && !matchingSessions.length && (
            <p role="status" className="text-sm text-muted-foreground">
              {eventEndDate < uploadStartDate
                ? 'The end date must be on or after the event date.'
                : 'No matching absences.'}
            </p>
          )}
        </div>
      )}

      {saveError && <p role="alert" className="text-sm text-destructive">{saveError}</p>}
      <div className="form-actions">
        <Button type="button" variant="outline" onClick={() => finishBatch(savedCount)}
          disabled={isExtracting || isSaving || (inline && !queue.length && !uploadError)}>
          {batchSize > 1 ? 'Stop batch' : 'Cancel'}
        </Button>
        {batchSize > 1 && <Button type="button" variant="ghost" disabled={isSaving || isExtracting} onClick={() => advance(false)}>Skip file</Button>}
        <Button type="submit" disabled={!canSave}>
          {isSaving ? 'Saving…' : selectedCertId ? 'Link absences' : queue.length > 1 ? 'Save and continue' : 'Save certificate'}
        </Button>
      </div>
    </form>
  );

  return (
    <div className="space-y-5">
      <div className="page-header">
        <h2 className="page-heading flex items-center gap-2">Certificates
          {!isLoading && (!error || certificates.length > 0) && (
            <span className="rounded-full bg-secondary px-2.5 py-1 text-sm font-semibold tracking-normal text-teal-950 tabular-nums">{certificates.length}</span>
          )}
        </h2>
        {certificates.length > 0 && <Button className="max-sm:px-2" onClick={openUploadForm}>Upload certificates</Button>}
      </div>
      {uploadNotice && <p role="status" className="text-sm font-medium text-teal-900">{uploadNotice}</p>}
      {error && <div role="alert">{error} <Button variant="link" onClick={() => setRevision(n => n + 1)}>Retry</Button></div>}
      {isLoading ? <p role="status">Loading certificates…</p> : inline ?
        <section aria-label="Upload certificate" className="panel mx-auto max-w-xl sm:p-6">{uploadForm}</section> :
        <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {certificates.map(cert => <div key={cert.id} className="min-w-0">
            <CertificateCard cert={cert} previewable={previewable} linked={items.filter(i => i.certificateId === cert.id)}
              onManage={action => { setManagementError(''); setManagement({ cert, action }); }}
              updating={updating} onAttendance={setDay} onPoints={value => savePoints(cert.id, value)}
              onLink={activeSemesterId && cert.startDate ? () => { openUploadForm(); selectCertificate(cert.id); } : undefined} />
          </div>)}
        </div>}

      <Dialog open={!!management} onOpenChange={open => { if (!open && !updating) setManagement(null); }}>
        {management && <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-md">
          <DialogHeader className="pr-6">
            <DialogTitle>{management.action === 'delete' ? 'Delete certificate?' : 'Edit certificate'}</DialogTitle>
            <DialogDescription className="wrap-anywhere">{management.cert.eventName}</DialogDescription>
          </DialogHeader>
          <form onSubmit={manageCertificate} className="space-y-4">
            {management.action === 'dates' ? <>
              <label className="block space-y-1 text-sm font-medium">Title
                <Input name="eventName" required maxLength={200} defaultValue={management.cert.eventName} />
              </label>
              <label className="block space-y-1 text-sm font-medium">Event date
                <Input name="startDate" type="date" required defaultValue={management.cert.startDate || ''} />
              </label>
              <label className="block space-y-1 text-sm font-medium">End date (optional)
                <Input name="endDate" type="date" defaultValue={management.cert.endDate !== management.cert.startDate ? management.cert.endDate || '' : ''} />
              </label>
              <p className="text-sm text-muted-foreground">Leave the end date blank for a one-day event. Saving removes attendance links outside the new dates.</p>
            </> : <p className="text-sm">This permanently removes the certificate, its activity points and linked attendance. Your original class records stay unchanged.</p>}
            {managementError && <p className="text-sm text-destructive" role="alert">{managementError}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" disabled={updating} onClick={() => setManagement(null)}>Cancel</Button>
              <Button type="submit" variant={management.action === 'delete' ? 'destructive' : 'default'} disabled={updating}>
                {management.action === 'delete' ? 'Delete certificate' : 'Save changes'}
              </Button>
            </div>
          </form>
        </DialogContent>}
      </Dialog>

      <Dialog open={isUploadOpen} onOpenChange={(open) => {
        if (!open && !isExtracting && !isSaving) finishBatch(savedCount);
      }}>
        <DialogContent className="max-h-[85dvh] gap-5 overflow-y-auto p-5 sm:max-w-xl sm:p-6 [&>[data-slot=dialog-close]]:top-3 [&>[data-slot=dialog-close]]:right-3">
          <DialogHeader className="pr-8">
            <DialogTitle className="text-lg leading-tight font-semibold sm:text-xl">{selectedCertId ? 'Link absences' : 'Upload certificates'}</DialogTitle>
            <DialogDescription className="sr-only">Review event dates and link missed classes.</DialogDescription>
          </DialogHeader>

          {uploadForm}
        </DialogContent>
      </Dialog>
    </div>
  );
}
