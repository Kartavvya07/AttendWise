import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import { app } from '../app.js';
import { env } from '../config/env.js';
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

  it('extracts certificate image metadata through the configured Gemini model', async () => {
    const previousKey = env.GEMINI_API_KEY;
    env.GEMINI_API_KEY = 'test-key';
    const metadata = { eventName: 'Robotics workshop', activityPoints: 2.5, startDate: '2026-12-15', endDate: null };
    const provider = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({
      candidates: [{ content: { parts: [{ text: JSON.stringify(metadata) }] } }],
    }));
    const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aLBsAAAAASUVORK5CYII=';
    try {
      const res = await request(app)
        .post('/api/vault/certificates/extract')
        .set('Cookie', cookieA)
        .send({ mimeType: 'image/png', fileBase64: image });

      expect(res.status).toBe(200);
      expect(res.body.metadata).toEqual(metadata);
      expect(provider).toHaveBeenCalledOnce();
      const [url, options] = provider.mock.calls[0];
      expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent');
      expect(options?.headers).toMatchObject({ 'x-goog-api-key': 'test-key' });
      expect(JSON.parse(options?.body as string)).toMatchObject({
        contents: [{
          role: 'user',
          parts: [{ text: 'Extract the certificate metadata.' }, {
            inlineData: { mimeType: 'image/png', data: image.split(',')[1] },
          }],
        }],
        generationConfig: { responseMimeType: 'application/json' },
      });
      provider.mockResolvedValueOnce(new Response(null, { status: 429 }));
      const limited = await request(app)
        .post('/api/vault/certificates/extract')
        .set('Cookie', cookieA)
        .send({ mimeType: 'image/png', fileBase64: image });
      expect(limited.status).toBe(429);
      expect(limited.body.error).toContain('Gemini is rate-limited');
    } finally {
      provider.mockRestore();
      env.GEMINI_API_KEY = previousKey;
    }
  });

  describe('Document Security, Upload & Authenticated Retrieval', () => {
    let uploadedCertId: string;
    const samplePdfContent = '%PDF-1.4 sample certificate document binary stream content';
    const sampleBase64 = Buffer.from(samplePdfContent).toString('base64');

    it('checks renamed documents and repeated events atomically per account', async () => {
      const body = {
        eventName: 'Trivia Clash', startDate: '2026-10-01', activityPoints: 3,
        fileName: 'event.pdf', mimeType: 'application/pdf', fileBase64: Buffer.from('%PDF-1.4 trivia').toString('base64'),
      };
      const upload = (changes = {}, cookie = cookieA) => request(app).post('/api/vault/certificates/upload')
        .set('Cookie', cookie).send({ ...body, ...changes });
      const points = async () => (await request(app).get('/api/vault/activity-points').set('Cookie', cookieA)).body.total;
      const before = await points();
      const results = await Promise.all([upload(), upload({ fileName: 'copy.pdf' })]);
      expect(results.map(r => r.status).sort()).toEqual([201, 409]);
      await upload({ eventName: 'Other title', fileName: 'renamed.pdf' }).expect(409);
      await request(app).post('/api/vault/certificates/extract').set('Cookie', cookieA)
        .send({ mimeType: body.mimeType, fileBase64: body.fileBase64 }).expect(409);
      const alternate = { eventName: 'TRIVIA-clash!', fileName: 'award.pdf',
        fileBase64: Buffer.from('%PDF-1.4 second scan').toString('base64') };
      await upload(alternate).expect(409);
      await upload({ ...alternate, startDate: null }).expect(409);
      await upload({ ...alternate, startDate: '2026-09-30', endDate: '2026-10-02' }).expect(409);
      expect(await points()).toBe(before + 3);
      await upload({ ...alternate, startDate: '2026-10-20' }).expect(201);
      await upload({}, cookieB).expect(201);
    });

    it('files a pending claim for selected eligible absences when saving a certificate', async () => {
      const date = '2026-11-18';
      const recordSession = async (periodNumber: number, outcome: string, startTime: string, endTime: string) => {
        const res = await request(app).post('/api/sessions').set('Cookie', cookieA)
          .send({ subjectId, sessionDate: date, periodNumber, status: 'conducted', outcome, startTime, endTime });
        expect(res.status).toBe(201);
        return res.body.session.id;
      };
      const missed = await recordSession(1, 'absent', '10:00', '10:50');
      const attended = await recordSession(2, 'attended', '11:00', '11:50');
      const outsideEvent = await recordSession(3, 'absent', '13:00', '13:50');
      await recordSession(4, 'absent', '12:00', '12:50');
      const upload = () => request(app).post('/api/vault/certificates/upload').set('Cookie', cookieA)
        .send({
          eventName: 'Engineering Workshop',
          startDate: date,
          startTime: '10:00',
          endTime: '13:00',
          fileName: 'workshop.pdf',
          mimeType: 'application/pdf',
          fileBase64: Buffer.from(samplePdfContent + ' workshop').toString('base64'),
          attendance: { semesterId: semesterAId, sessionIds: [missed, attended, outsideEvent] },
        });

      const saved = await upload();
      expect(saved.status).toBe(201);
      expect(saved.body.claim).toMatchObject({ status: 'pending', certificateId: saved.body.certificate.id });
      expect(saved.body.claimedDates).toEqual([date]);
      const details = await request(app).get(`/api/vault/claims/${saved.body.claim.id}`).set('Cookie', cookieA);
      expect(details.body.items).toMatchObject([{ sessionDate: date, periodNumber: 1 }]);

      const repeated = await upload();
      expect(repeated.status).toBe(409);
      expect(repeated.body.error).toContain('Engineering Workshop');
      const endpoint = '/api/vault/certificates/' + saved.body.certificate.id + '/attendance';
      const readDay = async () => (await request(app).get('/api/vault/attendance')
        .query({ semesterId: semesterAId }).set('Cookie', cookieA)).body.items.find((i: any) => i.sessionId === missed);
      const change = (cookie: string, status: string) => request(app).patch(endpoint).set('Cookie', cookie)
        .send({ semesterId: semesterAId, date, status });
      expect(await readDay()).toMatchObject({ status: 'pending' });
      expect((await change(cookieB, 'granted')).status).toBe(404);
      expect((await change(cookieA, 'granted')).status).toBe(200);
      expect(await readDay()).toMatchObject({ status: 'student_reported_approved' });
      expect((await change(cookieA, 'pending')).status).toBe(200);
      expect(await readDay()).toMatchObject({ status: 'pending' });
    });

    it('links later absences and grants dates independently on one certificate', async () => {
      const dates = ['2026-11-19', '2026-11-20'];
      const cert = await request(app).post('/api/vault/certificates/upload').set('Cookie', cookieA)
        .send({ eventName: 'Festival', startDate: dates[0], endDate: dates[1],
          fileName: 'festival.pdf', mimeType: 'application/pdf', fileBase64: Buffer.from(samplePdfContent + ' festival').toString('base64') });
      expect(cert.status).toBe(201);
      const path = '/api/vault/certificates/' + cert.body.certificate.id + '/attendance';
      const sessionIds = [];
      for (const sessionDate of dates) {
        const saved = await request(app).post('/api/sessions').set('Cookie', cookieA)
          .send({ subjectId, sessionDate, periodNumber: 1, status: 'conducted', outcome: 'absent' });
        expect(saved.status).toBe(201);
        sessionIds.push(saved.body.session.id);
      }
      const linked = await request(app).post(path).set('Cookie', cookieA).send({ semesterId: semesterAId, sessionIds });
      expect(linked.body.claimedDates).toEqual(dates);
      await request(app).patch(path).set('Cookie', cookieA)
        .send({ semesterId: semesterAId, date: dates[1], status: 'granted' }).expect(200);
      const response = await request(app).get('/api/vault/attendance').query({ semesterId: semesterAId }).set('Cookie', cookieA);
      expect(response.body.items.filter((item: any) => item.certificateId === cert.body.certificate.id))
        .toMatchObject([{ date: dates[0], status: 'pending' }, { date: dates[1], status: 'student_reported_approved' }]);
    });

    it('counts points once per certificate and lets an owner grant just one subject on a day', async () => {
      const total = async (cookie: string) => (await request(app).get('/api/vault/activity-points').set('Cookie', cookie)).body.total;
      const before = await total(cookieA);
      const other = await total(cookieB);
      const date = '2026-11-22';
      const second = await request(app).post('/api/subjects').set('Cookie', cookieA)
        .send({semesterId: semesterAId, name: 'Logic', requiredThreshold: 75});
      const sessionIds = [];
      for (const id of [subjectId, second.body.subject.id]) {
        const record = await request(app).post('/api/sessions').set('Cookie', cookieA)
          .send({subjectId: id, sessionDate: date, status: 'conducted', outcome: 'absent'});
        sessionIds.push(record.body.session.id);
      }
      const saved = await request(app).post('/api/vault/certificates/upload').set('Cookie', cookieA)
        .send({eventName: 'Science fair', startDate: date, fileName: 'fair.pdf', mimeType: 'application/pdf',
          fileBase64: Buffer.from(samplePdfContent + ' fair').toString('base64'), activityPoints: 2.5, attendance: {semesterId: semesterAId, sessionIds}}).expect(201);
      const path = '/api/vault/certificates/' + saved.body.certificate.id;
      expect(await total(cookieA)).toBe(before + 2.5);
      expect(await total(cookieB)).toBe(other);
      await request(app).patch(path + '/points').set('Cookie', cookieB).send({activityPoints: 4}).expect(404);
      await request(app).patch(path + '/points').set('Cookie', cookieA).send({activityPoints: -1}).expect(400);
      await request(app).patch(path + '/points').set('Cookie', cookieA).send({activityPoints: 4}).expect(200);
      await request(app).patch(path + '/attendance').set('Cookie', cookieA)
        .send({semesterId: semesterAId, date, subjectId, status: 'granted'}).expect(200);
      const response = await request(app).get('/api/vault/attendance').query({semesterId: semesterAId}).set('Cookie', cookieA);
      const states = sessionIds.map(id => response.body.items.find((i: any) => i.sessionId === id).status);
      expect(states).toEqual(['student_reported_approved', 'pending']);
      await request(app).patch(path + '/attendance').set('Cookie', cookieA)
        .send({semesterId: semesterAId, date, subjectId, status: 'pending'}).expect(200);
      const reloaded = await request(app).get('/api/vault/attendance').query({semesterId: semesterAId}).set('Cookie', cookieA);
      expect(reloaded.body.items.find((i: any) => i.sessionId === sessionIds[0]).status).toBe('pending');
      expect(await total(cookieA)).toBe(before + 4);
    });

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

    it('edits dates, preserves in-range attendance and deletes only after explicit confirmation', async () => {
      const path = '/api/vault/certificates/' + multiClaimCertId;
      const edit = (cookie: string, endDate: string | null) => request(app).patch(path + '/dates')
        .set('Cookie', cookie).send({ startDate: '2026-11-12', endDate });
      await edit(cookieB, null).expect(404);
      await edit(cookieA, '2026-11-11').expect(400);
      const result = await edit(cookieA, null).expect(200);
      expect(result.body.certificate).toMatchObject({startDate: '2026-11-12', endDate: null});
      const claim = (id: string) => request(app).get('/api/vault/claims/' + id).set('Cookie', cookieA);
      expect((await claim(claim1Id).expect(200)).body.items).toHaveLength(2);
      await claim(claim2Id).expect(404);
      const remove = (cookie: string) => request(app).delete(path + '?unlink=true').set('Cookie', cookie);
      await remove(cookieB).expect(404);
      await remove(cookieA).expect(200);
      await claim(claim1Id).expect(404);
      await remove(cookieA).expect(404);
    });
  });
});

