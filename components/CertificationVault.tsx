import { useState, useEffect, useCallback } from 'react';
import type React from 'react';
import { useAttendance } from '@/lib/useAttendance';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Award,
  Upload,
  FileText,
  FileCheck2,
  FileClock,
  Clock,
  CheckCircle2,
  AlertCircle,
  XCircle,
  Eye,
  Trash2,
  Plus,
  ShieldCheck,
  ShieldAlert,
  Loader2,
  Info,
  Calendar,
  Layers,
  TrendingUp,
  FileWarning,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { api } from '@/src/lib/api';
import { format } from 'date-fns';

export interface CertificateItem {
  id: string;
  userId: string;
  eventName: string;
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

export interface ClaimItemSession {
  id: string;
  claimId: string;
  subjectId: string;
  subjectName?: string;
  sessionDate: string;
  periodNumber: number;
  units: number;
  status: string;
}

export interface ClaimAuditItem {
  id: string;
  claimId: string;
  previousStatus?: string | null;
  newStatus: string;
  changedByRole: string;
  reason?: string | null;
  createdAt: string;
}

export interface ClaimItem {
  id: string;
  userId: string;
  certificateId: string;
  semesterId: string;
  status: 'pending' | 'student_reported_approved' | 'institution_verified_approved' | 'rejected';
  claimNotes?: string | null;
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  rejectionReason?: string | null;
  createdAt: string;
  items?: ClaimItemSession[];
  auditTrail?: ClaimAuditItem[];
}

export interface ProvisionalAttendanceSummary {
  subjectId: string;
  subjectName: string;
  requiredThreshold: number;
  official: {
    attendedUnits: number;
    conductedUnits: number;
    percentage: number;
  };
  provisionalWithStudentReportedClaims: {
    studentReportedUnits: number;
    provisionalAttendedUnits: number;
    conductedUnits: number;
    projectedPercentage: number;
    percentageGain: number;
    isProvisional: boolean;
    notice: string;
  };
  pendingClaimsUnits: number;
}

export function CertificationVault() {
  const { activeSemesterId, activeSemester, serverSubjects } = useAttendance();

  const [activeTab, setActiveTab] = useState<'certificates' | 'claims' | 'provisional'>('claims');
  const [certificates, setCertificates] = useState<CertificateItem[]>([]);
  const [claims, setClaims] = useState<ClaimItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  // Upload Modal State
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [uploadEventName, setUploadEventName] = useState('');
  const [uploadOrganizer, setUploadOrganizer] = useState('');
  const [uploadRecipient, setUploadRecipient] = useState('');
  const [uploadStartDate, setUploadStartDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [uploadEndDate, setUploadEndDate] = useState('');
  const [uploadStartTime, setUploadStartTime] = useState('');
  const [uploadEndTime, setUploadEndTime] = useState('');
  const [uploadNotes, setUploadNotes] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileBase64, setFileBase64] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  // Submit Claim Modal State
  const [isClaimModalOpen, setIsClaimModalOpen] = useState(false);
  const [selectedCertId, setSelectedCertId] = useState('');
  const [claimNotes, setClaimNotes] = useState('');
  const [claimSessions, setClaimSessions] = useState<
    Array<{ subjectId: string; sessionDate: string; periodNumber: number; units: number }>
  >([{ subjectId: '', sessionDate: format(new Date(), 'yyyy-MM-dd'), periodNumber: 1, units: 1 }]);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [isSubmittingClaim, setIsSubmittingClaim] = useState(false);

  // Selected Claim Details State
  const [selectedClaimDetail, setSelectedClaimDetail] = useState<ClaimItem | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);

  // Update Status Modal State
  const [isStatusModalOpen, setIsStatusModalOpen] = useState(false);
  const [claimToUpdate, setClaimToUpdate] = useState<ClaimItem | null>(null);
  const [newStatus, setNewStatus] = useState<'student_reported_approved' | 'rejected'>('student_reported_approved');
  const [statusReason, setStatusReason] = useState('');
  const [statusError, setStatusError] = useState<string | null>(null);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);

  // Provisional Simulation State
  const [simSubjectId, setSimSubjectId] = useState('');
  const [simSummary, setSimSummary] = useState<ProvisionalAttendanceSummary | null>(null);
  const [isSimLoading, setIsSimLoading] = useState(false);

  const activeSubjects = serverSubjects.filter((s) => !s.isArchived);

  // Fetch Certificates
  const fetchCertificates = useCallback(async () => {
    try {
      const res = await api.get<{ certificates: CertificateItem[] }>('/api/vault/certificates');
      setCertificates(res.certificates || []);
    } catch (err) {
      console.error('Error fetching certificates:', err);
    }
  }, []);

  // Fetch Claims
  const fetchClaims = useCallback(async () => {
    if (!activeSemesterId) return;
    setIsLoading(true);
    try {
      const res = await api.get<{ claims: ClaimItem[] }>(
        `/api/vault/claims?semesterId=${activeSemesterId}`
      );
      setClaims(res.claims || []);
    } catch (err) {
      console.error('Error fetching claims:', err);
    } finally {
      setIsLoading(false);
    }
  }, [activeSemesterId]);

  useEffect(() => {
    fetchCertificates();
    fetchClaims();
  }, [fetchCertificates, fetchClaims]);

  // Handle File Selection
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setUploadError(null);
    if (!file) {
      setSelectedFile(null);
      setFileBase64(null);
      return;
    }

    const allowedTypes = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
    const allowedExts = ['.pdf', '.jpg', '.jpeg', '.png', '.webp'];
    const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();

    if (!allowedTypes.includes(file.type) && !allowedExts.includes(ext)) {
      setUploadError('Invalid file format. Allowed formats: PDF, PNG, JPEG, WebP');
      setSelectedFile(null);
      setFileBase64(null);
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setUploadError('File size exceeds the 5 MB limit');
      setSelectedFile(null);
      setFileBase64(null);
      return;
    }

    setSelectedFile(file);
    const reader = new FileReader();
    reader.onload = () => {
      setFileBase64(reader.result as string);
    };
    reader.onerror = () => {
      setUploadError('Failed to read file');
    };
    reader.readAsDataURL(file);
  };

  // Handle Certificate Upload
  const handleUploadCertificate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile || !fileBase64) {
      setUploadError('Please select a valid certificate document file');
      return;
    }

    setIsUploading(true);
    setUploadError(null);

    try {
      await api.post('/api/vault/certificates/upload', {
        eventName: uploadEventName.trim(),
        organizer: uploadOrganizer.trim() || null,
        recipientName: uploadRecipient.trim() || null,
        startDate: uploadStartDate || null,
        endDate: uploadEndDate || null,
        startTime: uploadStartTime || null,
        endTime: uploadEndTime || null,
        notes: uploadNotes.trim() || null,
        fileName: selectedFile.name,
        mimeType: selectedFile.type,
        fileBase64,
      });

      setIsUploadOpen(false);
      resetUploadForm();
      await fetchCertificates();
    } catch (err: any) {
      setUploadError(err.message || 'Failed to upload certificate');
    } finally {
      setIsUploading(false);
    }
  };

  const resetUploadForm = () => {
    setUploadEventName('');
    setUploadOrganizer('');
    setUploadRecipient('');
    setUploadStartDate(format(new Date(), 'yyyy-MM-dd'));
    setUploadEndDate('');
    setUploadStartTime('');
    setUploadEndTime('');
    setUploadNotes('');
    setSelectedFile(null);
    setFileBase64(null);
    setUploadError(null);
  };

  // Handle Delete Certificate
  const handleDeleteCertificate = async (certId: string) => {
    try {
      await api.delete(`/api/vault/certificates/${certId}`);
      await fetchCertificates();
    } catch (err: any) {
      alert(err.message || 'Failed to delete certificate');
    }
  };

  // Add Item Row to Claim Form
  const addClaimItemRow = () => {
    setClaimSessions([
      ...claimSessions,
      { subjectId: '', sessionDate: format(new Date(), 'yyyy-MM-dd'), periodNumber: 1, units: 1 },
    ]);
  };

  const removeClaimItemRow = (index: number) => {
    setClaimSessions(claimSessions.filter((_, i) => i !== index));
  };

  const updateClaimItemRow = (index: number, field: string, value: any) => {
    const updated = [...claimSessions];
    updated[index] = { ...updated[index], [field]: value };
    setClaimSessions(updated);
  };

  // Submit Claim
  const handleSubmitClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSemesterId) return;
    if (!selectedCertId) {
      setClaimError('Please select a supporting certificate from your vault');
      return;
    }

    const invalid = claimSessions.some((item) => !item.subjectId || !item.sessionDate);
    if (invalid) {
      setClaimError('All claim items must specify a subject and session date');
      return;
    }

    setIsSubmittingClaim(true);
    setClaimError(null);

    try {
      await api.post('/api/vault/claims', {
        certificateId: selectedCertId,
        semesterId: activeSemesterId,
        claimNotes: claimNotes.trim() || null,
        items: claimSessions.map((s) => ({
          subjectId: s.subjectId,
          sessionDate: s.sessionDate,
          periodNumber: s.periodNumber,
          units: s.units,
        })),
      });

      setIsClaimModalOpen(false);
      resetClaimForm();
      await fetchClaims();
    } catch (err: any) {
      setClaimError(err.message || 'Failed to submit claim');
    } finally {
      setIsSubmittingClaim(false);
    }
  };

  const resetClaimForm = () => {
    setSelectedCertId('');
    setClaimNotes('');
    setClaimSessions([
      { subjectId: '', sessionDate: format(new Date(), 'yyyy-MM-dd'), periodNumber: 1, units: 1 },
    ]);
    setClaimError(null);
  };

  // Open Claim Details Modal
  const handleOpenClaimDetail = async (claimId: string) => {
    try {
      const res = await api.get<{
        claim: ClaimItem;
        items: ClaimItemSession[];
        auditTrail: ClaimAuditItem[];
      }>(`/api/vault/claims/${claimId}`);

      setSelectedClaimDetail({
        ...res.claim,
        items: res.items,
        auditTrail: res.auditTrail,
      });
      setIsDetailOpen(true);
    } catch (err: any) {
      alert(err.message || 'Failed to load claim details');
    }
  };

  // Update Status
  const handleUpdateStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!claimToUpdate) return;
    setIsUpdatingStatus(true);
    setStatusError(null);

    try {
      await api.patch(`/api/vault/claims/${claimToUpdate.id}/status`, {
        status: newStatus,
        reason: statusReason.trim() || undefined,
      });

      setIsStatusModalOpen(false);
      setClaimToUpdate(null);
      setStatusReason('');
      await fetchClaims();
      if (simSubjectId) {
        await fetchProvisionalSimulation(simSubjectId);
      }
    } catch (err: any) {
      setStatusError(err.message || 'Failed to update claim status');
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  // Fetch Provisional Simulation for Subject
  const fetchProvisionalSimulation = async (subjectId: string) => {
    if (!subjectId) {
      setSimSummary(null);
      return;
    }
    setIsSimLoading(true);
    try {
      const res = await api.get<ProvisionalAttendanceSummary>(
        `/api/vault/provisional-attendance/${subjectId}`
      );
      setSimSummary(res);
    } catch (err) {
      console.error('Error fetching provisional attendance:', err);
    } finally {
      setIsSimLoading(false);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'institution_verified_approved':
        return (
          <Badge className="bg-emerald-600 hover:bg-emerald-600 gap-1 text-[11px]">
            <ShieldCheck className="w-3 h-3" /> Institution Verified
          </Badge>
        );
      case 'student_reported_approved':
        return (
          <Badge className="bg-blue-600 hover:bg-blue-600 gap-1 text-[11px]">
            <CheckCircle2 className="w-3 h-3" /> Student-Reported Approval
          </Badge>
        );
      case 'rejected':
        return (
          <Badge variant="destructive" className="gap-1 text-[11px]">
            <XCircle className="w-3 h-3" /> Rejected
          </Badge>
        );
      default:
        return (
          <Badge variant="outline" className="border-amber-400 text-amber-700 dark:text-amber-300 gap-1 text-[11px]">
            <FileClock className="w-3 h-3" /> Pending Review
          </Badge>
        );
    }
  };

  return (
    <div className="space-y-6">
      {/* Vault Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b pb-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-2xl font-bold tracking-tight">Certification Vault & Claims</h2>
            <Badge variant="outline" className="text-xs font-mono">
              {activeSemester?.name || 'Current Term'}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            Store verified event certificates, submit multi-session attendance recovery claims, and simulate provisional
            credits.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex rounded-lg border bg-muted/40 p-0.5 text-xs">
            <button
              onClick={() => setActiveTab('claims')}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
                activeTab === 'claims'
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Claims Ledger ({claims.length})
            </button>
            <button
              onClick={() => setActiveTab('certificates')}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
                activeTab === 'certificates'
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Certificates ({certificates.length})
            </button>
            <button
              onClick={() => setActiveTab('provisional')}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
                activeTab === 'provisional'
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Provisional Simulator
            </button>
          </div>

          <Button
            size="sm"
            onClick={() => {
              resetUploadForm();
              setIsUploadOpen(true);
            }}
            className="gap-1.5 text-xs"
          >
            <Upload className="w-3.5 h-3.5" />
            Upload Certificate
          </Button>
        </div>
      </div>

      {/* TAB 1: CLAIMS LEDGER */}
      {activeTab === 'claims' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-muted-foreground">
              Official attendance is only modified by institution-verified approval. Student-reported approvals provide
              provisional simulations.
            </p>

            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                resetClaimForm();
                setIsClaimModalOpen(true);
              }}
              className="gap-1.5 text-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              New Attendance Claim
            </Button>
          </div>

          {isLoading ? (
            <div className="flex flex-col items-center justify-center py-16 space-y-2">
              <Loader2 className="w-6 h-6 animate-spin text-primary" />
              <p className="text-xs text-muted-foreground">Loading attendance claims...</p>
            </div>
          ) : claims.length === 0 ? (
            <Card className="text-center py-12">
              <CardContent className="space-y-3">
                <FileCheck2 className="w-10 h-10 text-muted-foreground mx-auto" />
                <h3 className="font-semibold text-base">No attendance claims submitted</h3>
                <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                  Upload an event certificate and submit an attendance recovery claim for classes missed due to
                  competitions, medical leave, or college duties.
                </p>
                <Button size="sm" onClick={() => setIsClaimModalOpen(true)} className="gap-1.5 text-xs">
                  <Plus className="w-3.5 h-3.5" /> Submit First Claim
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {claims.map((claim) => {
                const cert = certificates.find((c) => c.id === claim.certificateId);
                const isStudentReported = claim.status === 'student_reported_approved';
                const isPending = claim.status === 'pending';

                return (
                  <Card key={claim.id} className="border transition-shadow hover:shadow-xs">
                    <CardHeader className="pb-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <CardTitle className="text-base font-semibold">
                            {cert ? cert.eventName : 'Attendance Recovery Claim'}
                          </CardTitle>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            Submitted on {format(new Date(claim.createdAt), 'PPP')}
                          </p>
                        </div>
                        {getStatusBadge(claim.status)}
                      </div>
                    </CardHeader>

                    <CardContent className="space-y-3 text-xs">
                      {claim.claimNotes && (
                        <p className="text-muted-foreground bg-muted/30 p-2 rounded border">{claim.claimNotes}</p>
                      )}

                      {/* Status Governance Message */}
                      {isStudentReported && (
                        <div className="p-2 rounded bg-blue-50/50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-900 text-blue-900 dark:text-blue-200 text-[11px] flex items-start gap-1.5">
                          <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-blue-600" />
                          <span>
                            <strong>Provisional Credit:</strong> Approved for planning projections. Official institution
                            verification pending.
                          </span>
                        </div>
                      )}

                      <div className="flex items-center justify-between pt-2 border-t">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleOpenClaimDetail(claim.id)}
                          className="gap-1.5 text-xs"
                        >
                          <Eye className="w-3.5 h-3.5" /> View Sessions & Audit Trail
                        </Button>

                        {isPending && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setClaimToUpdate(claim);
                              setNewStatus('student_reported_approved');
                              setStatusReason('');
                              setStatusError(null);
                              setIsStatusModalOpen(true);
                            }}
                            className="text-xs"
                          >
                            Update Status
                          </Button>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: CERTIFICATES REPOSITORY */}
      {activeTab === 'certificates' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-muted-foreground">
              Uploaded document files are validated for signature/magic bytes and stored securely with tamper-resistant
              access controls.
            </p>
            <Button
              size="sm"
              onClick={() => {
                resetUploadForm();
                setIsUploadOpen(true);
              }}
              className="gap-1.5 text-xs"
            >
              <Upload className="w-3.5 h-3.5" /> Upload Certificate
            </Button>
          </div>

          {certificates.length === 0 ? (
            <Card className="text-center py-12">
              <CardContent className="space-y-3">
                <FileText className="w-10 h-10 text-muted-foreground mx-auto" />
                <h3 className="font-semibold text-base">No certificates in vault</h3>
                <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                  Upload event participation certificates, seminar passes, or doctor notes (PDF, PNG, JPEG up to 5 MB).
                </p>
                <Button size="sm" onClick={() => setIsUploadOpen(true)} className="gap-1.5 text-xs">
                  <Upload className="w-3.5 h-3.5" /> Upload First Document
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {certificates.map((cert) => (
                <Card key={cert.id} className="border flex flex-col justify-between">
                  <CardHeader className="pb-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1">
                        <CardTitle className="text-sm font-semibold leading-tight line-clamp-1">
                          {cert.eventName}
                        </CardTitle>
                        {cert.organizer && (
                          <p className="text-[11px] text-muted-foreground line-clamp-1">{cert.organizer}</p>
                        )}
                      </div>
                      <Badge variant="outline" className="text-[10px] capitalize shrink-0 font-mono">
                        {cert.coverageType.replace('_', ' ')}
                      </Badge>
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-3 text-xs pt-0">
                    <div className="bg-muted/30 p-2 rounded border space-y-1 text-[11px]">
                      <div className="flex items-center justify-between text-muted-foreground">
                        <span>Event Date:</span>
                        <span className="font-mono text-foreground font-medium">
                          {cert.startDate || 'Date not specified'}
                        </span>
                      </div>
                      {cert.startTime && cert.endTime && (
                        <div className="flex items-center justify-between text-muted-foreground">
                          <span>Timing:</span>
                          <span className="font-mono text-foreground font-medium">
                            {cert.startTime} - {cert.endTime}
                          </span>
                        </div>
                      )}
                      <div className="flex items-center justify-between text-muted-foreground">
                        <span>Document:</span>
                        <span className="font-mono text-foreground truncate max-w-[140px]">
                          {cert.documentOriginalName || 'document.pdf'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => window.open(`/api/vault/certificates/${cert.id}/document`, '_blank')}
                        className="gap-1.5 text-xs"
                      >
                        <Eye className="w-3.5 h-3.5" /> View File
                      </Button>

                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleDeleteCertificate(cert.id)}
                        className="h-8 w-8 text-muted-foreground hover:text-rose-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: PROVISIONAL ATTENDANCE SIMULATOR */}
      {activeTab === 'provisional' && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Provisional Attendance Credit Simulator</CardTitle>
              <CardDescription>
                Compare your official recorded attendance against provisional trajectories that incorporate your
                student-reported certification claims.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="max-w-xs space-y-1.5">
                <label className="text-xs font-medium">Select Subject to Simulate</label>
                <select
                  value={simSubjectId}
                  onChange={(e) => {
                    setSimSubjectId(e.target.value);
                    fetchProvisionalSimulation(e.target.value);
                  }}
                  className="w-full h-9 rounded-md border border-input bg-background px-3 py-1 text-xs"
                >
                  <option value="">-- Choose a Subject --</option>
                  {activeSubjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.code || s.type})
                    </option>
                  ))}
                </select>
              </div>

              {isSimLoading ? (
                <div className="py-8 flex items-center justify-center space-y-2">
                  <Loader2 className="w-6 h-6 animate-spin text-primary" />
                </div>
              ) : simSummary ? (
                <div className="space-y-4 pt-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {/* Official Attendance */}
                    <Card className="border">
                      <CardHeader className="pb-2">
                        <CardTitle className="text-sm font-semibold flex items-center gap-1.5">
                          <CheckCircle2 className="w-4 h-4 text-muted-foreground" /> Official Academic Attendance
                        </CardTitle>
                        <CardDescription className="text-xs">
                          Actual conducted classes recorded in your database ledger.
                        </CardDescription>
                      </CardHeader>
                      <CardContent className="space-y-2 text-xs">
                        <div className="flex items-baseline justify-between border-b pb-2">
                          <span className="text-muted-foreground">Official Percentage:</span>
                          <span className="text-2xl font-bold font-mono text-foreground">
                            {simSummary.official.percentage.toFixed(1)}%
                          </span>
                        </div>
                        <p className="text-muted-foreground">
                          Units: {simSummary.official.attendedUnits} attended / {simSummary.official.conductedUnits}{' '}
                          conducted
                        </p>
                      </CardContent>
                    </Card>

                    {/* Provisional Attendance with Claims */}
                    <Card className="border border-blue-200 dark:border-blue-900 bg-blue-50/20 dark:bg-blue-950/10">
                      <CardHeader className="pb-2">
                        <CardTitle className="text-sm font-semibold flex items-center gap-1.5 text-blue-800 dark:text-blue-300">
                          <TrendingUp className="w-4 h-4 text-blue-600" /> Provisional With Approved Claims
                        </CardTitle>
                        <CardDescription className="text-xs">
                          What-if projection assuming student-reported claims receive official institutional credit.
                        </CardDescription>
                      </CardHeader>
                      <CardContent className="space-y-2 text-xs">
                        <div className="flex items-baseline justify-between border-b pb-2">
                          <span className="text-muted-foreground">Projected Percentage:</span>
                          <span className="text-2xl font-bold font-mono text-blue-600 dark:text-blue-400">
                            {simSummary.provisionalWithStudentReportedClaims.projectedPercentage.toFixed(1)}%
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-muted-foreground">
                          <span>Claimed Credits:</span>
                          <span className="font-mono text-foreground font-semibold">
                            +{simSummary.provisionalWithStudentReportedClaims.studentReportedUnits} units (
                            +{simSummary.provisionalWithStudentReportedClaims.percentageGain.toFixed(1)}%)
                          </span>
                        </div>
                      </CardContent>
                    </Card>
                  </div>

                  <div className="p-3 bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 rounded-lg text-xs text-blue-900 dark:text-blue-200 flex items-start gap-2">
                    <Info className="w-4 h-4 shrink-0 mt-0.5 text-blue-600" />
                    <span>{simSummary.provisionalWithStudentReportedClaims.notice}</span>
                  </div>
                </div>
              ) : (
                <div className="text-center py-8 text-xs text-muted-foreground">
                  Select a subject to calculate official vs. provisional recovery projections.
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* MODAL: UPLOAD CERTIFICATE */}
      <Dialog open={isUploadOpen} onOpenChange={setIsUploadOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Upload Certificate Document</DialogTitle>
            <DialogDescription>
              Upload your event certificate, doctor note, or symposium pass (PDF, PNG, JPEG up to 5 MB).
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleUploadCertificate} className="space-y-4 py-2">
            <div className="space-y-1.5">
              <label className="text-xs font-medium">Event or Activity Name *</label>
              <Input
                placeholder="e.g. ACM ICPC Regional Contest, Sports Meet"
                value={uploadEventName}
                onChange={(e) => setUploadEventName(e.target.value)}
                required
                className="text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium">Organizer</label>
                <Input
                  placeholder="e.g. IEEE, State Sports Board"
                  value={uploadOrganizer}
                  onChange={(e) => setUploadOrganizer(e.target.value)}
                  className="text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium">Recipient Name</label>
                <Input
                  placeholder="Student name on certificate"
                  value={uploadRecipient}
                  onChange={(e) => setUploadRecipient(e.target.value)}
                  className="text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium">Event Start Date</label>
                <Input
                  type="date"
                  value={uploadStartDate}
                  onChange={(e) => setUploadStartDate(e.target.value)}
                  className="text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium">Event End Date</label>
                <Input
                  type="date"
                  value={uploadEndDate}
                  onChange={(e) => setUploadEndDate(e.target.value)}
                  min={uploadStartDate}
                  className="text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium">Start Time (If slot specific)</label>
                <Input
                  type="time"
                  value={uploadStartTime}
                  onChange={(e) => setUploadStartTime(e.target.value)}
                  className="text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium">End Time</label>
                <Input
                  type="time"
                  value={uploadEndTime}
                  onChange={(e) => setUploadEndTime(e.target.value)}
                  className="text-xs"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium">Certificate Document File * (PDF, PNG, JPEG, WebP &le; 5MB)</label>
              <Input
                type="file"
                accept="application/pdf,image/png,image/jpeg,image/webp"
                onChange={handleFileChange}
                required
                className="text-xs cursor-pointer"
              />
              {selectedFile && (
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Selected: {selectedFile.name} ({(selectedFile.size / 1024).toFixed(1)} KB)
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium">Notes / Wording Context</label>
              <Input
                placeholder="e.g. Full day seminar participation"
                value={uploadNotes}
                onChange={(e) => setUploadNotes(e.target.value)}
                className="text-xs"
              />
            </div>

            {uploadError && (
              <p className="text-xs text-rose-600 bg-rose-50 p-2.5 rounded border border-rose-200">
                {uploadError}
              </p>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" size="sm" onClick={() => setIsUploadOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={isUploading} className="gap-1.5">
                {isUploading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Upload to Vault
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL: SUBMIT CLAIM */}
      <Dialog open={isClaimModalOpen} onOpenChange={setIsClaimModalOpen}>
        <DialogContent className="sm:max-w-xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Submit Attendance Recovery Claim</DialogTitle>
            <DialogDescription>
              Link an uploaded certificate to the specific missed class sessions you are seeking recovery credit for.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmitClaim} className="space-y-4 py-2">
            <div className="space-y-1.5">
              <label className="text-xs font-medium">Supporting Certificate *</label>
              <select
                value={selectedCertId}
                onChange={(e) => setSelectedCertId(e.target.value)}
                required
                className="w-full h-9 rounded-md border border-input bg-background px-3 py-1 text-xs"
              >
                <option value="">-- Select Certificate from Vault --</option>
                {certificates.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.eventName} ({c.startDate || 'Date unspecified'})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium">Reason / Description</label>
              <Input
                placeholder="e.g. Represented university in zonal badminton championship"
                value={claimNotes}
                onChange={(e) => setClaimNotes(e.target.value)}
                className="text-xs"
              />
            </div>

            {/* Dynamic Claim Items Sessions Table */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium">Covered Class Sessions ({claimSessions.length})</label>
                <Button type="button" variant="outline" size="sm" onClick={addClaimItemRow} className="h-7 text-xs gap-1">
                  <Plus className="w-3 h-3" /> Add Session Slot
                </Button>
              </div>

              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {claimSessions.map((row, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-muted/40 p-2 rounded-lg border text-xs">
                    <div className="col-span-5">
                      <select
                        value={row.subjectId}
                        onChange={(e) => updateClaimItemRow(idx, 'subjectId', e.target.value)}
                        required
                        className="w-full h-8 rounded border border-input bg-background px-2 text-xs"
                      >
                        <option value="">-- Subject --</option>
                        {activeSubjects.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="col-span-4">
                      <Input
                        type="date"
                        value={row.sessionDate}
                        onChange={(e) => updateClaimItemRow(idx, 'sessionDate', e.target.value)}
                        required
                        className="h-8 text-xs"
                      />
                    </div>

                    <div className="col-span-2">
                      <Input
                        type="number"
                        min={1}
                        max={12}
                        value={row.periodNumber}
                        onChange={(e) => updateClaimItemRow(idx, 'periodNumber', Number(e.target.value))}
                        placeholder="P#"
                        className="h-8 text-xs font-mono"
                        title="Period Slot Number"
                      />
                    </div>

                    <div className="col-span-1 flex justify-end">
                      {claimSessions.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeClaimItemRow(idx)}
                          className="text-muted-foreground hover:text-rose-600 p-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {claimError && (
              <p className="text-xs text-rose-600 bg-rose-50 p-2.5 rounded border border-rose-200">
                {claimError}
              </p>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" size="sm" onClick={() => setIsClaimModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={isSubmittingClaim} className="gap-1.5">
                {isSubmittingClaim && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Submit Claim
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL: CLAIM DETAILS & AUDIT TRAIL */}
      <Dialog open={isDetailOpen} onOpenChange={setIsDetailOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Claim Details & Audit Trail</DialogTitle>
            <DialogDescription>
              Review all class sessions covered under this claim and the immutable status transition history.
            </DialogDescription>
          </DialogHeader>

          {selectedClaimDetail && (
            <div className="space-y-4 py-2 text-xs">
              <div className="flex items-center justify-between border-b pb-2">
                <span className="text-muted-foreground">Current Status:</span>
                {getStatusBadge(selectedClaimDetail.status)}
              </div>

              {/* Covered Sessions */}
              <div className="space-y-1.5">
                <span className="font-semibold text-foreground">Covered Class Sessions:</span>
                <div className="divide-y border rounded-lg max-h-40 overflow-y-auto">
                  {selectedClaimDetail.items?.map((item) => {
                    const sub = serverSubjects.find((s) => s.id === item.subjectId);
                    return (
                      <div key={item.id} className="p-2 flex items-center justify-between">
                        <span className="font-medium">{sub?.name || 'Academic Subject'}</span>
                        <span className="text-muted-foreground font-mono">
                          {item.sessionDate} (Period #{item.periodNumber}) - {item.units} unit
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Immutable Audit Trail */}
              <div className="space-y-1.5">
                <span className="font-semibold text-foreground">Status Audit Trail:</span>
                <div className="divide-y border rounded-lg max-h-40 overflow-y-auto">
                  {selectedClaimDetail.auditTrail?.map((audit) => (
                    <div key={audit.id} className="p-2 space-y-0.5">
                      <div className="flex items-center justify-between font-mono text-[11px]">
                        <span className="font-semibold capitalize text-foreground">{audit.newStatus}</span>
                        <span className="text-muted-foreground">
                          {format(new Date(audit.createdAt), 'yyyy-MM-dd HH:mm')}
                        </span>
                      </div>
                      <p className="text-muted-foreground text-[11px]">
                        By: <span className="capitalize">{audit.changedByRole}</span>
                        {audit.reason && ` - ${audit.reason}`}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-2.5 rounded bg-muted/40 border text-[11px] text-muted-foreground flex items-start gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0 mt-0.5 text-primary" />
                <span>
                  Official attendance modification is strictly restricted to institution-verified credentials.
                  Students can self-report approvals for planning projections only.
                </span>
              </div>
            </div>
          )}

          <DialogFooter>
            <Button size="sm" onClick={() => setIsDetailOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: UPDATE CLAIM STATUS */}
      <Dialog open={isStatusModalOpen} onOpenChange={setIsStatusModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Update Claim Status</DialogTitle>
            <DialogDescription>
              Report faculty advisor acceptance or mark the claim rejected.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleUpdateStatus} className="space-y-4 py-2 text-xs">
            <div className="space-y-1.5">
              <label className="font-medium">Status Action *</label>
              <select
                value={newStatus}
                onChange={(e) => setNewStatus(e.target.value as any)}
                className="w-full h-9 rounded-md border border-input bg-background px-3 py-1 text-xs"
              >
                <option value="student_reported_approved">
                  Student-Reported Approval (For Provisional Simulation)
                </option>
                <option value="rejected">Mark Rejected</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="font-medium">Reason or Note</label>
              <Input
                placeholder="e.g. Verbal confirmation from Head of Department"
                value={statusReason}
                onChange={(e) => setStatusReason(e.target.value)}
                className="text-xs"
              />
            </div>

            <div className="p-2.5 rounded bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900 text-amber-900 dark:text-amber-200 text-[11px]">
              <strong>Note:</strong> Marking approval here updates provisional planning figures. Official institutional
              verification cannot be self-granted by students.
            </div>

            {statusError && (
              <p className="text-xs text-rose-600 bg-rose-50 p-2.5 rounded border border-rose-200">
                {statusError}
              </p>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" size="sm" onClick={() => setIsStatusModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={isUpdatingStatus} className="gap-1.5">
                {isUpdatingStatus && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Confirm Status Change
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
