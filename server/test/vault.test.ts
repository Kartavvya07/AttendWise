import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../app.js';
import { pool, db } from '../db/client.js';
import { detectCoverageType } from '../services/vault.service.js';
import { SESSION_COOKIE_NAME } from '../lib/auth.js';

describe('Workstream 6: Certification Vault & Governance Integration Tests', () => {
  const ts = Date.now();
  const userA = {
    displayName: 'Vault Student A',
    email: `vault_a_${ts}@test.edu`,
    password: 'Password123!',
  };
  const userB = {
    displayName: 'Vault Student B',
    email: `vault_b_${ts}@test.edu`,
    password: 'Password123!',
  };

  let cookieA: string;
  let cookieB: string;
  let semesterAId: string;
  let subjectId: string;

  beforeAll(async () => {
    // Register User A
    const resA = await request(app).post('/api/auth/register').send(userA);
    const cookiesA = resA.headers['set-cookie'];
    const cookieArrayA = Array.isArray(cookiesA) ? cookiesA : [cookiesA || ''];
    cookieA = cookieArrayA.find((c: string) => c.includes(SESSION_COOKIE_NAME))!.split(';')[0];

    // Register User B
    const resB = await request(app).post('/api/auth/register').send(userB);
    const cookiesB = resB.headers['set-cookie'];
    const cookieArrayB = Array.isArray(cookiesB) ? cookiesB : [cookiesB || ''];
    cookieB = cookieArrayB.find((c: string) => c.includes(SESSION_COOKIE_NAME))!.split(';')[0];

    const semRes = await request(app).get('/api/semesters').set('Cookie', cookieA);
    semesterAId = semRes.body.semesters[0].id;

    // Create subject: 7/10 attended = 70%
    const subRes = await request(app)
      .post('/api/subjects')
      .set('Cookie', cookieA)
      .send({
        semesterId: semesterAId,
        name: 'Distributed Systems',
        code: 'CS501',
        requiredThreshold: 75.0,
      });
    subjectId = subRes.body.subject.id;

    await request(app)
      .post(`/api/subjects/${subjectId}/baselines`)
      .set('Cookie', cookieA)
      .send({
        baselineMethod: 'exact_counts',
        effectiveDate: '2026-11-01',
        attendedUnits: 7,
        conductedUnits: 10,
      });
  });

  afterAll(async () => {
    await pool.end();
  });

  describe('Certificate Coverage Detection Unit Rules', () => {
    it('detects time_slot when start and end times are present', () => {
      const coverage = detectCoverageType({
        startTime: '09:00',
        endTime: '12:30',
        wording: 'Participated in morning hackathon session',
      });
      expect(coverage).toBe('time_slot');
    });

    it('detects full_day when explicit full-day wording is present', () => {
      const coverage = detectCoverageType({
        wording: 'Certificate of full day event participation at National Tech Symposium',
      });
      expect(coverage).toBe('full_day');
    });

    it('classifies date alone without timing as unspecified, requiring student confirmation', () => {
      const coverage = detectCoverageType({
        startTime: undefined,
        endTime: undefined,
        wording: 'Attended Web Development Workshop on 2026-11-05',
      });
      expect(coverage).toBe('unspecified');
    });
  });

  describe('Certificate Metadata CRUD & Tenant Isolation', () => {
    let certId: string;

    it('creates certificate metadata with automatic coverage detection', async () => {
      const res = await request(app)
        .post('/api/vault/certificates')
        .set('Cookie', cookieA)
        .send({
          eventName: 'Inter-College Hackathon 2026',
          organizer: 'IEEE Student Branch',
          recipientName: 'Vault Student A',
          startDate: '2026-11-03',
          endDate: '2026-11-03',
          startTime: '09:00',
          endTime: '17:00',
          credentialId: 'HACK-2026-9812',
          notes: 'Team won 2nd prize in AI track',
        });

      expect(res.status).toBe(201);
      expect(res.body.certificate).toBeDefined();
      expect(res.body.certificate.eventName).toBe('Inter-College Hackathon 2026');
      expect(res.body.certificate.coverageType).toBe('time_slot');
      certId = res.body.certificate.id;
    });

    it('lists user certificates', async () => {
      const res = await request(app)
        .get('/api/vault/certificates')
        .set('Cookie', cookieA);

      expect(res.status).toBe(200);
      expect(res.body.certificates.length).toBeGreaterThanOrEqual(1);
    });

    it('tenant isolation: User B cannot retrieve User A certificate', async () => {
      const res = await request(app)
        .get(`/api/vault/certificates/${certId}`)
        .set('Cookie', cookieB);

      expect(res.status).toBe(404);
    });
  });

  describe('Attendance Claim Submission & Governance', () => {
    let certId: string;
    let claimId: string;

    beforeAll(async () => {
      const certRes = await request(app)
        .post('/api/vault/certificates')
        .set('Cookie', cookieA)
        .send({
          eventName: 'State Sports Championship',
          organizer: 'State Athletic Board',
          startDate: '2026-11-04',
          endDate: '2026-11-04',
          coverageType: 'full_day',
        });
      certId = certRes.body.certificate.id;
    });

    it('submits attendance recovery claim in pending status with audit log', async () => {
      const res = await request(app)
        .post('/api/vault/claims')
        .set('Cookie', cookieA)
        .send({
          certificateId: certId,
          semesterId: semesterAId,
          claimNotes: 'Represented college in tournament',
          items: [
            {
              subjectId,
              sessionDate: '2026-11-04',
              periodNumber: 1,
              units: 1,
            },
            {
              subjectId,
              sessionDate: '2026-11-04',
              periodNumber: 2,
              units: 1,
            },
          ],
        });

      expect(res.status).toBe(201);
      expect(res.body.claim.status).toBe('pending');
      claimId = res.body.claim.id;

      // Verify audit trail on claim detail
      const detailRes = await request(app)
        .get(`/api/vault/claims/${claimId}`)
        .set('Cookie', cookieA);

      expect(detailRes.status).toBe(200);
      expect(detailRes.body.items.length).toBe(2);
      expect(detailRes.body.auditTrail.length).toBe(1);
      expect(detailRes.body.auditTrail[0].newStatus).toBe('pending');
    });

    it('rejects student attempting to self-grant institution_verified_approved (403 Forbidden)', async () => {
      const res = await request(app)
        .patch(`/api/vault/claims/${claimId}/status`)
        .set('Cookie', cookieA)
        .send({
          status: 'institution_verified_approved',
          reason: 'I am claiming official approval myself',
        });

      expect(res.status).toBe(403);
      expect(res.body.error).toContain('Students cannot independently grant institution-verified');
    });

    it('allows student to set student_reported_approved with audit entry', async () => {
      const res = await request(app)
        .patch(`/api/vault/claims/${claimId}/status`)
        .set('Cookie', cookieA)
        .send({
          status: 'student_reported_approved',
          reason: 'Confirmed by faculty advisor verbally',
        });

      expect(res.status).toBe(200);
      expect(res.body.claim.status).toBe('student_reported_approved');

      // Check audit trail contains transition
      const detailRes = await request(app)
        .get(`/api/vault/claims/${claimId}`)
        .set('Cookie', cookieA);

      const statusAudit = detailRes.body.auditTrail.find(
        (a: any) => a.newStatus === 'student_reported_approved'
      );
      expect(statusAudit).toBeDefined();
      expect(statusAudit.previousStatus).toBe('pending');
      expect(statusAudit.changedByRole).toBe('student');
    });

    it('strict separation: student-reported approval does NOT modify official attendance, but provides provisional simulation', async () => {
      // 1. Check official attendance endpoint: remains exactly 7/10 = 70.0%
      const officialRes = await request(app)
        .get(`/api/subjects/${subjectId}/stats`)
        .set('Cookie', cookieA);

      expect(officialRes.body.summary.attendedUnits).toBe(7);
      expect(officialRes.body.summary.conductedUnits).toBe(10);
      expect(officialRes.body.summary.currentPercentage).toBe(70.0);
      expect(officialRes.body.summary.isSatisfied).toBe(false);

      // 2. Check provisional attendance endpoint: clearly separates official (70%) vs provisional (+2 units = 9/10 = 90%)
      const provRes = await request(app)
        .get(`/api/vault/provisional-attendance/${subjectId}`)
        .set('Cookie', cookieA);

      expect(provRes.status).toBe(200);
      expect(provRes.body.official.percentage).toBe(70.0);
      expect(provRes.body.provisionalWithStudentReportedClaims.studentReportedUnits).toBe(2);
      expect(provRes.body.provisionalWithStudentReportedClaims.projectedPercentage).toBe(90.0);
      expect(provRes.body.provisionalWithStudentReportedClaims.isProvisional).toBe(true);
      expect(provRes.body.provisionalWithStudentReportedClaims.notice).toContain('do not modify official attendance');
    });
  });

  describe('Document Security, Upload & Authenticated Retrieval', () => {
    let uploadedCertId: string;
    const samplePdfContent = '%PDF-1.4 sample certificate document binary stream content';
    const sampleBase64 = Buffer.from(samplePdfContent).toString('base64');

    it('rejects upload with disallowed MIME type or extension', async () => {
      const res = await request(app)
        .post('/api/vault/certificates/upload')
        .set('Cookie', cookieA)
        .send({
          eventName: 'Malicious Script',
          fileName: 'exploit.sh',
          mimeType: 'application/x-sh',
          fileBase64: Buffer.from('#!/bin/bash\necho bad').toString('base64'),
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('Invalid file type');
    });

    it('rejects upload when file magic bytes do not match claimed MIME type/extension (zero orphan records/files)', async () => {
      // Claims to be PDF, but body is plaintext
      const fakePdfContent = 'This is just plain text, not a valid PDF header!';
      const res = await request(app)
        .post('/api/vault/certificates/upload')
        .set('Cookie', cookieA)
        .send({
          eventName: 'Spoofed PDF',
          fileName: 'spoofed.pdf',
          mimeType: 'application/pdf',
          fileBase64: Buffer.from(fakePdfContent).toString('base64'),
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('File content signature does not match');

      // Verify no record created in DB
      const listRes = await request(app)
        .get('/api/vault/certificates')
        .set('Cookie', cookieA);

      const found = listRes.body.certificates.find((c: any) => c.eventName === 'Spoofed PDF');
      expect(found).toBeUndefined();
    });

    it('rejects upload exceeding 5 MB limit (413 Payload Too Large)', async () => {
      // 5.5 MB payload
      const largeBuffer = Buffer.alloc(5.5 * 1024 * 1024, 'A');
      const largeBase64 = largeBuffer.toString('base64');

      const res = await request(app)
        .post('/api/vault/certificates/upload')
        .set('Cookie', cookieA)
        .send({
          eventName: 'Gigantic Certificate',
          fileName: 'oversized.pdf',
          mimeType: 'application/pdf',
          fileBase64: largeBase64,
        });

      expect(res.status).toBe(413);
      expect(res.body.error).toContain('File size exceeds the 5 MB limit');
    });

    it('successfully uploads valid PDF document, saves securely, and computes coverage', async () => {
      const res = await request(app)
        .post('/api/vault/certificates/upload')
        .set('Cookie', cookieA)
        .send({
          eventName: 'International Robotics Symposium',
          organizer: 'IEEE Robotics Society',
          recipientName: 'Vault Student A',
          startDate: '2026-11-10',
          endDate: '2026-11-10',
          startTime: '10:00',
          endTime: '16:00',
          fileName: 'robotics_cert.pdf',
          mimeType: 'application/pdf',
          fileBase64: sampleBase64,
        });

      expect(res.status).toBe(201);
      expect(res.body.certificate).toBeDefined();
      expect(res.body.certificate.eventName).toBe('International Robotics Symposium');
      expect(res.body.certificate.coverageType).toBe('time_slot');
      expect(res.body.certificate.documentOriginalName).toBe('robotics_cert.pdf');
      expect(res.body.certificate.documentSizeBytes).toBe(samplePdfContent.length);

      uploadedCertId = res.body.certificate.id;
    });

    it('authenticated document retrieval returns exact file stream with correct headers', async () => {
      const res = await request(app)
        .get(`/api/vault/certificates/${uploadedCertId}/document`)
        .set('Cookie', cookieA);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('application/pdf');
      expect(res.headers['content-disposition']).toContain('robotics_cert.pdf');
      const receivedContent = res.body instanceof Buffer ? res.body.toString('utf-8') : (res.text || String(res.body));
      expect(receivedContent).toBe(samplePdfContent);
    });

    it('rejects unauthenticated document retrieval (401)', async () => {
      const res = await request(app)
        .get(`/api/vault/certificates/${uploadedCertId}/document`);

      expect(res.status).toBe(401);
    });

    it('tenant document isolation: User B cannot retrieve User A document (404)', async () => {
      const res = await request(app)
        .get(`/api/vault/certificates/${uploadedCertId}/document`)
        .set('Cookie', cookieB);

      expect(res.status).toBe(404);
    });
  });

  describe('Cardinality & Historical Data Integrity', () => {
    let multiClaimCertId: string;
    let claim1Id: string;
    let claim2Id: string;

    beforeAll(async () => {
      const certRes = await request(app)
        .post('/api/vault/certificates')
        .set('Cookie', cookieA)
        .send({
          eventName: 'University Athletics Meet',
          organizer: 'Sports Directorate',
          startDate: '2026-11-12',
          endDate: '2026-11-13',
          coverageType: 'full_day',
        });
      multiClaimCertId = certRes.body.certificate.id;
    });

    it('one certificate supports multiple independent claims, and one claim covers multiple class sessions', async () => {
      // Claim 1: Covers Nov 12 sessions
      const c1Res = await request(app)
        .post('/api/vault/claims')
        .set('Cookie', cookieA)
        .send({
          certificateId: multiClaimCertId,
          semesterId: semesterAId,
          claimNotes: 'Day 1 Sprint trials',
          items: [
            { subjectId, sessionDate: '2026-11-12', periodNumber: 1, units: 1 },
            { subjectId, sessionDate: '2026-11-12', periodNumber: 2, units: 1 },
          ],
        });
      expect(c1Res.status).toBe(201);
      claim1Id = c1Res.body.claim.id;

      // Claim 2: Independent claim for Day 2 finals using SAME certificate
      const c2Res = await request(app)
        .post('/api/vault/claims')
        .set('Cookie', cookieA)
        .send({
          certificateId: multiClaimCertId,
          semesterId: semesterAId,
          claimNotes: 'Day 2 Relay finals',
          items: [
            { subjectId, sessionDate: '2026-11-13', periodNumber: 1, units: 1 },
          ],
        });
      expect(c2Res.status).toBe(201);
      claim2Id = c2Res.body.claim.id;

      expect(claim1Id).not.toBe(claim2Id);

      // Verify both claims link to the same certificate
      const claimsList = await request(app)
        .get(`/api/vault/claims?semesterId=${semesterAId}`)
        .set('Cookie', cookieA);

      const relatedClaims = claimsList.body.claims.filter(
        (c: any) => c.certificateId === multiClaimCertId
      );
      expect(relatedClaims.length).toBe(2);
    });

    it('deletion protection: certificate cannot be deleted while claims reference it', async () => {
      const deleteRes = await request(app)
        .delete(`/api/vault/certificates/${multiClaimCertId}`)
        .set('Cookie', cookieA);

      expect(deleteRes.status).toBe(400);
      expect(deleteRes.body.error).toContain('Cannot delete certificate with existing attendance claims');
    });
  });
});

