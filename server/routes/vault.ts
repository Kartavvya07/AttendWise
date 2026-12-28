import { certificateDates } from '../../lib/certificateDates.js';
import { CERTIFICATE_SCAN_LIMIT } from '../../lib/certificateLimits.js';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import { eq, and, desc, sum } from 'drizzle-orm';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { db } from '../db/client.js';
import {
  certificates,
  certificateDocuments,
  attendanceClaims,
  attendanceClaimItems,
  claimAuditLogs,
} from '../db/schema/index.js';
import { requireAuth } from '../middleware/auth.js';
import { env } from '../config/env.js';
import { extractCertificateWithGemini, GeminiError } from '../services/certificate-extraction.service.js';
import {
  changeCertificate, certificateAttendance, linkCertificate, updateCertificateDay,
  createCertificate, checkDocument, DuplicateCertificateError,
  saveUploadedCertificate,
  submitClaim,
  updateClaimStatus,
  getProvisionalAttendanceSummary,
  detectCoverageType,
} from '../services/vault.service.js';

export const vaultRouter = Router();

vaultRouter.use(requireAuth);

const STORAGE_DIR = path.resolve(process.cwd(), 'uploads', 'certificates');

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.jpg', '.jpeg', '.png', '.webp']);
const maxFileSizeMB = process.env.VERCEL ? 3 : 5;
const MAX_FILE_SIZE_BYTES = maxFileSizeMB * 1024 * 1024;
const extractionLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, max: CERTIFICATE_SCAN_LIMIT, standardHeaders: true, legacyHeaders: false,
  message: { error: 'Scan limit reached (' + CERTIFICATE_SCAN_LIMIT + ' files per 10 minutes). Try again later or enter the details manually.' },
});

/**
 * Validates file magic bytes against claimed MIME type and extension.
 */
function validateFileSignature(buffer: Buffer, mimeType: string, extension: string): boolean {
  if (buffer.length < 4) return false;

  // PDF (%PDF-)
  if (mimeType === 'application/pdf' && extension === '.pdf') {
    return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
  }

  // JPEG (0xFF, 0xD8, 0xFF)
  if (mimeType === 'image/jpeg' && (extension === '.jpg' || extension === '.jpeg')) {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }

  // PNG (0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A)
  if (mimeType === 'image/png' && extension === '.png') {
    return (
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }

  // WebP (RIFF....WEBP)
  if (mimeType === 'image/webp' && extension === '.webp') {
    return (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }

  return false;
}

/**
 * Robust path containment test using path.relative to prevent string-prefix directory traversal attacks.
 */
function isPathInsideDirectory(targetPath: string, parentDir: string): boolean {
  const relative = path.relative(parentDir, path.resolve(targetPath));
  return !relative.startsWith('..') && !path.isAbsolute(relative);
}

const pointsSchema = z.number().min(0).max(99999999.99).multipleOf(0.01).nullable();

const createCertificateSchema = z.object({
  activityPoints: pointsSchema.optional(),
  eventName: z.string().trim().min(1, 'Event name is required').max(200),
  organizer: z.string().trim().max(200).optional().nullable(),
  recipientName: z.string().trim().max(100).optional().nullable(),
  issueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD').optional().nullable(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD').optional().nullable(),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD').optional().nullable(),
  startTime: z.string().max(10).optional().nullable(),
  endTime: z.string().max(10).optional().nullable(),
  credentialId: z.string().trim().max(100).optional().nullable(),
  documentPath: z.string().max(500).optional().nullable(),
  documentOriginalName: z.string().max(255).optional().nullable(),
  documentMimeType: z.string().max(100).optional().nullable(),
  documentSizeBytes: z.coerce.number().int().optional().nullable(),
  coverageType: z.enum(['time_slot', 'full_day', 'unspecified']).optional(),
  notes: z.string().trim().max(1000).optional().nullable(),
});

const uploadCertificateSchema = z.object({
  activityPoints: pointsSchema.optional(),
  eventName: z.string().trim().min(1, 'Event name is required').max(200),
  organizer: z.string().trim().max(200).optional().nullable(),
  recipientName: z.string().trim().max(100).optional().nullable(),
  issueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD').optional().nullable(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD').optional().nullable(),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD').optional().nullable(),
  startTime: z.string().max(10).optional().nullable(),
  endTime: z.string().max(10).optional().nullable(),
  credentialId: z.string().trim().max(100).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
  coverageType: z.enum(['time_slot', 'full_day', 'unspecified']).optional(),
  fileName: z.string().trim().min(1, 'File name is required').max(255),
  mimeType: z.string().trim().min(1, 'MIME type is required'),
  fileBase64: z.string().min(1, 'File data is required'),
  attendance: z.object({
    semesterId: z.string().uuid(),
    sessionIds: z.array(z.string().uuid()),
  }).optional(),
});

const extractCertificateSchema = z.object({
  mimeType: z.enum(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']),
  fileBase64: z.string().min(1),
});

vaultRouter.post('/certificates/extract', extractionLimiter, async (req: Request, res: Response) => {
  const parsed = extractCertificateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Upload a PDF or image to continue' });
  try {
    const base64Data = parsed.data.fileBase64.replace(/^data:[^;]+;base64,/, '');
    const buffer = Buffer.from(base64Data, 'base64');
    if (!buffer.length || buffer.length > MAX_FILE_SIZE_BYTES) {
      return res.status(400).json({ error: `File must be no larger than ${maxFileSizeMB} MB` });
    }
    const extensions = {
      'application/pdf': '.pdf',
      'image/jpeg': '.jpg',
      'image/png': '.png',
      'image/webp': '.webp',
    };
    const { mimeType } = parsed.data;
    if (!validateFileSignature(buffer, mimeType, extensions[mimeType])) {
      return res.status(400).json({ error: 'The file contents do not match its format.' });
    }

    await checkDocument(req.user!.id, buffer);
    const apiKey = env.GEMINI_API_KEY;
    if (apiKey) {
      const metadata = await extractCertificateWithGemini(apiKey, mimeType, buffer.toString('base64'));
      return res.json({ metadata });
    }
    if (process.env.VERCEL) return res.status(503).json({ error: 'Certificate scanning is unavailable. Enter the details manually.' });

    const scriptPath = path.resolve(process.cwd(), 'server', 'scripts', 'extract_certificate.py');
    const command = process.platform === 'win32' ? 'py' : 'python3';
    const args = process.platform === 'win32' ? ['-3', scriptPath] : [scriptPath];
    const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (chunk) => { stdout += chunk; });
    child.stderr.setEncoding('utf8').on('data', (chunk) => { stderr += chunk; });
    const result = await new Promise<string>((resolve, reject) => {
      const timeout = setTimeout(() => { child.kill(); reject(new Error('Document processing timed out')); }, 90000);
      child.on('error', (error) => { clearTimeout(timeout); reject(error); });
      child.on('close', (code) => {
        clearTimeout(timeout);
        if (code === 0) resolve(stdout);
        else reject(new Error(stderr || `Local OCR exited with code ${code}`));
      });
      child.stdin.on('error', (error) => { clearTimeout(timeout); child.kill(); reject(error); });
      child.stdin.end(JSON.stringify({ mimeType: parsed.data.mimeType, fileBase64: buffer.toString('base64') }));
    });
    const { dateSource, ...metadata } = JSON.parse(result);
    return res.json({ metadata: { ...metadata, ...certificateDates(dateSource) } });
  } catch (error) {
    if (error instanceof DuplicateCertificateError) return res.status(409).json({ error: error.message });
    console.error('Certificate metadata extraction failed:', error);
    if (error instanceof GeminiError) {
      if (error.status === 429) {
        return res.status(429).json({ error: 'Gemini is rate-limited. Try again shortly or enter the event dates.' });
      }
      return res.status(502).json({ error: 'Gemini could not process the certificate. Try again or enter the event dates.' });
    }
    return res.status(422).json({ error: 'Could not read the document. Try a clearer PDF or image, or enter the details manually.' });
  }
});

const submitClaimSchema = z.object({
  certificateId: z.string().uuid({ message: 'Valid certificate UUID is required' }),
  semesterId: z.string().uuid({ message: 'Valid semester UUID is required' }),
  claimNotes: z.string().trim().max(1000).optional().nullable(),
  items: z.array(
    z.object({
      subjectId: z.string().uuid({ message: 'Valid subject UUID is required' }),
      sessionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
      periodNumber: z.coerce.number().int().min(1).max(20).default(1),
      timetableEntryId: z.string().uuid().optional().nullable(),
      units: z.coerce.number().int().min(1).max(10).default(1),
    })
  ).min(1, 'At least one claim item is required'),
});

const updateClaimStatusSchema = z.object({
  status: z.enum(['pending', 'student_reported_approved', 'institution_verified_approved', 'rejected']),
  reason: z.string().trim().max(500).optional(),
});

/**
 * GET /api/vault/certificates
 */
vaultRouter.get('/certificates', async (req: Request, res: Response) => {
  const userId = req.user!.id;
  try {
    const list = await db
      .select()
      .from(certificates)
      .where(eq(certificates.userId, userId))
      .orderBy(desc(certificates.createdAt));

    return res.status(200).json({ certificates: list });
  } catch (error) {
    console.error('Error fetching certificates:', error);
    return res.status(500).json({ error: 'Failed to retrieve certificates' });
  }
});

/**
 * POST /api/vault/certificates
 */
vaultRouter.post('/certificates', async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const parseResult = createCertificateSchema.safeParse(req.body);

  if (!parseResult.success) {
    return res.status(400).json({
      error: 'Validation failed',
      details: parseResult.error.flatten().fieldErrors,
    });
  }

  try {
    const cert = await createCertificate({
      ...parseResult.data,
      userId,
    });
    return res.status(201).json({ certificate: cert });
  } catch (error: any) {
    if (error instanceof DuplicateCertificateError) return res.status(409).json({ error: error.message });
    console.error('Error creating certificate:', error);
    return res.status(500).json({ error: error.message || 'Failed to create certificate' });
  }
});

/**
 * GET /api/vault/certificates/:id
 */
vaultRouter.get('/certificates/:id', async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const { id } = req.params;

  try {
    const [cert] = await db
      .select()
      .from(certificates)
      .where(and(eq(certificates.id, id), eq(certificates.userId, userId)))
      .limit(1);

    if (!cert) {
      return res.status(404).json({ error: 'Certificate not found' });
    }

    return res.status(200).json({ certificate: cert });
  } catch (error) {
    console.error('Error retrieving certificate:', error);
    return res.status(500).json({ error: 'Failed to retrieve certificate' });
  }
});

/**
 * POST /api/vault/certificates/upload
 * Securely uploads a certificate document (PDF, PNG, JPEG, WebP, max 5MB)
 * and records certificate metadata atomically.
 */
vaultRouter.post('/certificates/upload', async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const parseResult = uploadCertificateSchema.safeParse(req.body);

  if (!parseResult.success) {
    return res.status(400).json({
      error: 'Validation failed',
      details: parseResult.error.flatten().fieldErrors,
    });
  }

  const data = parseResult.data;

  // 1. Validate MIME type
  if (!ALLOWED_MIME_TYPES.has(data.mimeType)) {
    return res.status(400).json({
      error: `Invalid file type: ${data.mimeType}. Allowed formats: PDF, JPEG, PNG, WebP.`,
    });
  }

  // 2. Validate extension and safe filename
  const originalBase = path.basename(data.fileName).replace(/[^a-zA-Z0-9._-]/g, '_');
  const ext = path.extname(originalBase).toLowerCase();

  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return res.status(400).json({
      error: `Invalid file extension: ${ext}. Allowed extensions: .pdf, .jpg, .jpeg, .png, .webp`,
    });
  }

  // 3. Decode base64 buffer and enforce size limit
  let buffer: Buffer;
  try {
    // Strip optional data URI prefix if provided (e.g. data:application/pdf;base64,...)
    const base64Data = data.fileBase64.replace(/^data:[^;]+;base64,/, '');
    buffer = Buffer.from(base64Data, 'base64');
  } catch (err) {
    return res.status(400).json({ error: 'Failed to decode base64 file data' });
  }

  if (buffer.length > MAX_FILE_SIZE_BYTES) {
    return res.status(413).json({
      error: `File size exceeds the ${maxFileSizeMB} MB limit (received ${(buffer.length / (1024 * 1024)).toFixed(2)} MB)`,
    });
  }

  // 4. Validate file content signature/magic bytes against claimed MIME type and extension
  if (!validateFileSignature(buffer, data.mimeType, ext)) {
    return res.status(400).json({
      error: `File content signature does not match claimed MIME type (${data.mimeType}) or extension (${ext})`,
    });
  }

  // Save the document and its metadata in the same transaction.
  try {
    const result = await saveUploadedCertificate({
      userId,
      eventName: data.eventName,
      activityPoints: data.activityPoints,
      organizer: data.organizer,
      recipientName: data.recipientName,
      issueDate: data.issueDate,
      startDate: data.startDate,
      endDate: data.endDate,
      startTime: data.startTime,
      endTime: data.endTime,
      credentialId: data.credentialId,
      notes: data.notes,
      coverageType: data.coverageType,
      documentOriginalName: originalBase,
      documentMimeType: data.mimeType,
      documentSizeBytes: buffer.length,
    }, data.attendance, buffer);

    return res.status(201).json(result);
  } catch (err: any) {
    if (err instanceof DuplicateCertificateError) return res.status(409).json({ error: err.message });
    console.error('Failed to register certificate metadata:', err);
    return res.status(500).json({ error: err.message || 'Failed to create certificate' });
  }
});

/**
 * GET /api/vault/certificates/:id/document
 * Authenticated retrieval of certificate document file.
 * Requires user ownership; path traversal guarded.
 */
vaultRouter.get('/certificates/:id/document', async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const { id } = req.params;

  try {
    const [cert] = await db
      .select()
      .from(certificates)
      .where(and(eq(certificates.id, id), eq(certificates.userId, userId)))
      .limit(1);

    if (!cert) {
      return res.status(404).json({ error: 'Certificate document not found' });
    }

    const [document] = await db.select({ content: certificateDocuments.content }).from(certificateDocuments)
      .where(eq(certificateDocuments.certificateId, cert.id));
    const resolved = cert.documentPath && path.resolve(cert.documentPath);
    if (!document) {
      if (!resolved) return res.status(404).json({ error: 'Certificate document not found' });
      if (!isPathInsideDirectory(resolved, STORAGE_DIR)) return res.status(403).json({ error: 'Access to document file denied' });
      if (!fs.existsSync(resolved)) return res.status(404).json({ error: 'Document file not found on disk' });
    }

    res.setHeader('Content-Type', cert.documentMimeType || 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${cert.documentOriginalName || 'certificate.pdf'}"`
    );
    res.setHeader('Cache-Control', 'private, no-store');
    return document ? res.send(document.content) : res.sendFile(resolved!);
  } catch (error) {
    console.error('Error retrieving document:', error);
    return res.status(500).json({ error: 'Failed to retrieve document file' });
  }
});

vaultRouter.patch('/certificates/:id/dates', async (req, res) => {
  const parsed = z.object({ eventName: z.string().trim().min(1).max(200).optional(), startDate: z.iso.date(), endDate: z.iso.date().nullable().default(null) }).safeParse(req.body);
  if (!parsed.success || !z.string().uuid().safeParse(req.params.id).success ||
      (parsed.data.endDate && parsed.data.endDate < parsed.data.startDate)) {
    return res.status(400).json({ error: 'Enter a valid event date range.' });
  }
  const result = await changeCertificate(req.user!.id, req.params.id, parsed.data, true);
  if (result.error) return res.status(result.status).json({ error: result.error });
  return res.json({ certificate: result.certificate });
});

/**
 * DELETE /api/vault/certificates/:id
 */
vaultRouter.delete('/certificates/:id', async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const { id } = req.params;

  try {
    if (!z.string().uuid().safeParse(id).success) return res.status(400).json({ error: 'Invalid certificate ID' });
    const result = await changeCertificate(userId, id, null, req.query.unlink === 'true');
    if (result.error) return res.status(result.status).json({ error: result.error });
    const existing = result.certificate;

    // Cleanup physical file if it exists and is safely contained within STORAGE_DIR
    if (existing.documentPath) {
      const resolved = path.resolve(existing.documentPath);
      if (isPathInsideDirectory(resolved, STORAGE_DIR) && fs.existsSync(resolved)) {
        try {
          fs.unlinkSync(resolved);
        } catch (cleanupErr) {
          console.error('Error deleting physical file:', cleanupErr);
        }
      }
    }

    return res.status(200).json({ success: true, message: 'Certificate deleted' });
  } catch (error) {
    console.error('Error deleting certificate:', error);
    return res.status(500).json({ error: 'Failed to delete certificate' });
  }
});

/**
 * POST /api/vault/claims
 * Submit an attendance recovery claim supported by a certificate.
 */
vaultRouter.post('/claims', async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const parseResult = submitClaimSchema.safeParse(req.body);

  if (!parseResult.success) {
    return res.status(400).json({
      error: 'Validation failed',
      details: parseResult.error.flatten().fieldErrors,
    });
  }

  try {
    const claim = await submitClaim({
      ...parseResult.data,
      userId,
    });
    return res.status(201).json({ claim });
  } catch (error: any) {
    console.error('Error submitting claim:', error);
    return res.status(400).json({ error: error.message || 'Failed to submit claim' });
  }
});

/**
 * GET /api/vault/claims
 */
vaultRouter.get('/claims', async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const { semesterId } = req.query;

  try {
    const conditions = [eq(attendanceClaims.userId, userId)];
    if (semesterId && typeof semesterId === 'string') {
      conditions.push(eq(attendanceClaims.semesterId, semesterId));
    }

    const claims = await db
      .select()
      .from(attendanceClaims)
      .where(and(...conditions))
      .orderBy(desc(attendanceClaims.createdAt));

    return res.status(200).json({ claims });
  } catch (error) {
    console.error('Error listing claims:', error);
    return res.status(500).json({ error: 'Failed to list claims' });
  }
});

/**
 * GET /api/vault/claims/:id
 */
vaultRouter.get('/claims/:id', async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const { id } = req.params;

  try {
    const [claim] = await db
      .select()
      .from(attendanceClaims)
      .where(and(eq(attendanceClaims.id, id), eq(attendanceClaims.userId, userId)))
      .limit(1);

    if (!claim) {
      return res.status(404).json({ error: 'Claim not found' });
    }

    const items = await db
      .select()
      .from(attendanceClaimItems)
      .where(eq(attendanceClaimItems.claimId, id));

    const auditTrail = await db
      .select()
      .from(claimAuditLogs)
      .where(eq(claimAuditLogs.claimId, id))
      .orderBy(desc(claimAuditLogs.createdAt));

    return res.status(200).json({
      claim,
      items,
      auditTrail,
    });
  } catch (error) {
    console.error('Error fetching claim details:', error);
    return res.status(500).json({ error: 'Failed to fetch claim details' });
  }
});

/**
 * PATCH /api/vault/claims/:id/status
 * Updates claim status under strict 3-tier governance rules.
 */
vaultRouter.patch('/claims/:id/status', async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const { id } = req.params;

  const parseResult = updateClaimStatusSchema.safeParse(req.body);
  if (!parseResult.success) {
    return res.status(400).json({
      error: 'Validation failed',
      details: parseResult.error.flatten().fieldErrors,
    });
  }

  const { status, reason } = parseResult.data;

  try {
    const updatedClaim = await updateClaimStatus(
      userId,
      id,
      status,
      reason,
      'student' // Explicitly role student
    );

    return res.status(200).json({ claim: updatedClaim });
  } catch (error: any) {
    if (error.message && error.message.includes('Students cannot independently grant')) {
      return res.status(403).json({ error: error.message });
    }
    return res.status(400).json({ error: error.message || 'Failed to update claim status' });
  }
});

/**
 * GET /api/vault/provisional-attendance/:subjectId
 * Retrieves official actual attendance vs provisional simulation with student-reported claims.
 */
vaultRouter.get('/provisional-attendance/:subjectId', async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const { subjectId } = req.params;

  try {
    const summary = await getProvisionalAttendanceSummary(userId, subjectId);
    return res.status(200).json(summary);
  } catch (error: any) {
    console.error('Error computing provisional attendance:', error);
    return res.status(500).json({ error: error.message || 'Failed to compute provisional attendance' });
  }
});



vaultRouter.get('/attendance', async (req, res) => {
  const semester = z.string().uuid().safeParse(req.query.semesterId);
  if (!semester.success) return res.status(400).json({ error: 'Invalid semester' });
  return res.json({ items: await certificateAttendance(req.user!.id, semester.data) });
});

vaultRouter.post('/certificates/:id/attendance', async (req, res) => {
  const body = z.object({ semesterId: z.string().uuid(), sessionIds: z.array(z.string().uuid()).min(1).max(500) }).safeParse(req.body);
  if (!body.success || !z.string().uuid().safeParse(req.params.id).success)
    return res.status(400).json({ error: 'Invalid attendance selection' });
  const linked = await linkCertificate(req.user!.id, req.params.id, body.data);
  if (!linked) return res.status(404).json({ error: 'Dated certificate not found' });
  return res.json({ claimedDates: linked.claimedDates });
});

vaultRouter.patch('/certificates/:id/attendance', async (req, res) => {
  const body = z.object({ semesterId: z.string().uuid(), date: z.string().date(),
    subjectId: z.string().uuid().optional(), status: z.enum(['pending', 'granted', 'rejected']) }).safeParse(req.body);
  if (!body.success || !z.string().uuid().safeParse(req.params.id).success)
    return res.status(400).json({ error: 'Invalid attendance update' });
  const { semesterId, date, status } = body.data;
  const updated = await updateCertificateDay(req.user!.id, req.params.id, semesterId, date,
    status === 'granted' ? 'student_reported_approved' : status, body.data.subjectId);
  if (!updated) return res.status(404).json({ error: 'No editable attendance for this date' });
  return res.json({ updated });
});


vaultRouter.get('/activity-points', async (req, res) => {
  const [row] = await db.select({total: sum(certificates.activityPoints)}).from(certificates)
    .where(eq(certificates.userId, req.user!.id));
  return res.json({total: Number(row.total ?? 0)});
});

vaultRouter.patch('/certificates/:id/points', async (req, res) => {
  const body = z.object({activityPoints: pointsSchema}).safeParse(req.body);
  if (!body.success || !z.string().uuid().safeParse(req.params.id).success)
    return res.status(400).json({error: 'Enter a non-negative number with up to two decimal places.'});
  const [updated] = await db.update(certificates).set({
    activityPoints: body.data.activityPoints?.toFixed(2) ?? null, updatedAt: new Date(),
  }).where(and(eq(certificates.id, req.params.id), eq(certificates.userId, req.user!.id)))
    .returning({activityPoints: certificates.activityPoints});
  if (!updated) return res.status(404).json({error: 'Certificate not found'});
  return res.json(updated);
});
