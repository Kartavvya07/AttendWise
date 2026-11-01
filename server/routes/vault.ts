import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { eq, and, desc } from 'drizzle-orm';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { db } from '../db/client.js';
import {
  certificates,
  attendanceClaims,
  attendanceClaimItems,
  claimAuditLogs,
} from '../db/schema/index.js';
import { requireAuth } from '../middleware/auth.js';
import {
  createCertificate,
  submitClaim,
  updateClaimStatus,
  getProvisionalAttendanceSummary,
  detectCoverageType,
} from '../services/vault.service.js';

export const vaultRouter = Router();

vaultRouter.use(requireAuth);

const STORAGE_DIR = path.resolve(process.cwd(), 'uploads', 'certificates');
if (!fs.existsSync(STORAGE_DIR)) {
  fs.mkdirSync(STORAGE_DIR, { recursive: true });
}

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.jpg', '.jpeg', '.png', '.webp']);
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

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

const createCertificateSchema = z.object({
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
      error: `File size exceeds the 5 MB limit (received ${(buffer.length / (1024 * 1024)).toFixed(2)} MB)`,
    });
  }

  // 4. Validate file content signature/magic bytes against claimed MIME type and extension
  if (!validateFileSignature(buffer, data.mimeType, ext)) {
    return res.status(400).json({
      error: `File content signature does not match claimed MIME type (${data.mimeType}) or extension (${ext})`,
    });
  }

  // 5. Safe random storage filename with path-relative containment test
  const diskFileName = `${crypto.randomUUID()}${ext}`;
  const diskPath = path.resolve(STORAGE_DIR, diskFileName);

  if (!isPathInsideDirectory(diskPath, STORAGE_DIR)) {
    return res.status(400).json({ error: 'Path traversal detected in file destination' });
  }

  // Write file to disk
  try {
    fs.writeFileSync(diskPath, buffer);
  } catch (err) {
    console.error('Failed to write certificate file:', err);
    return res.status(500).json({ error: 'Failed to save document file' });
  }

  // 6. Insert record into database (with automatic file cleanup if DB fails)
  try {
    const cert = await createCertificate({
      userId,
      eventName: data.eventName,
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
      documentPath: diskPath,
      documentOriginalName: originalBase,
      documentMimeType: data.mimeType,
      documentSizeBytes: buffer.length,
    });

    return res.status(201).json({ certificate: cert });
  } catch (err: any) {
    // Cleanup orphaned physical file on failure
    if (fs.existsSync(diskPath)) {
      try {
        fs.unlinkSync(diskPath);
      } catch (cleanupErr) {
        console.error('Failed to clean up orphaned file:', cleanupErr);
      }
    }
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

    if (!cert || !cert.documentPath) {
      return res.status(404).json({ error: 'Certificate document not found' });
    }

    const resolved = path.resolve(cert.documentPath);
    if (!isPathInsideDirectory(resolved, STORAGE_DIR)) {
      return res.status(403).json({ error: 'Access to document file denied' });
    }

    if (!fs.existsSync(resolved)) {
      return res.status(404).json({ error: 'Document file not found on disk' });
    }

    res.setHeader('Content-Type', cert.documentMimeType || 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${cert.documentOriginalName || 'certificate.pdf'}"`
    );
    return res.sendFile(resolved);
  } catch (error) {
    console.error('Error retrieving document:', error);
    return res.status(500).json({ error: 'Failed to retrieve document file' });
  }
});

/**
 * DELETE /api/vault/certificates/:id
 */
vaultRouter.delete('/certificates/:id', async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const { id } = req.params;

  try {
    const [existing] = await db
      .select()
      .from(certificates)
      .where(and(eq(certificates.id, id), eq(certificates.userId, userId)))
      .limit(1);

    if (!existing) {
      return res.status(404).json({ error: 'Certificate not found' });
    }

    // Integrity Guard: Verify no attendance claims reference this certificate
    const [existingClaim] = await db
      .select({ id: attendanceClaims.id })
      .from(attendanceClaims)
      .where(eq(attendanceClaims.certificateId, id))
      .limit(1);

    if (existingClaim) {
      return res.status(400).json({
        error: 'Cannot delete certificate with existing attendance claims. Remove or reassign claims first.',
      });
    }

    await db.delete(certificates).where(eq(certificates.id, id));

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

