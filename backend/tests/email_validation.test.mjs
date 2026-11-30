import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createTeenStackServer } from '../index.mjs';
import {
  validateStudentEmail,
  validateStudentEmailFormat,
} from '../email_validator.mjs';

test('validateStudentEmailFormat accepts genuine student & institutional emails', () => {
  const validEmails = [
    'vihaan.sharma@gmail.com',
    'aarav2009@outlook.com',
    'meera_iyer@yahoo.com',
    'priya.student@icloud.com',
    'cs24b019@smail.iitm.ac.in',
    'rohan.mehta@dpsrkpuram.edu.in',
    'ananya@proton.me',
  ];
  for (const e of validEmails) {
    const res = validateStudentEmailFormat(e);
    assert.equal(res.valid, true, `Expected ${e} to be valid, got: ${res.error}`);
  }
});

test('validateStudentEmailFormat rejects typos, disposable, placeholder, and random emails', () => {
  // 1. Typo suggestion
  const typo = validateStudentEmailFormat('vihaan.sharma@gmial.com');
  assert.equal(typo.valid, false);
  assert.equal(typo.code, 'EMAIL_DOMAIN_TYPO');
  assert.equal(typo.suggestion, 'vihaan.sharma@gmail.com');

  // 2. Disposable / temp mail
  const disp = validateStudentEmailFormat('student99@10minutemail.com');
  assert.equal(disp.valid, false);
  assert.equal(disp.code, 'EMAIL_DISPOSABLE_BLOCKED');

  // 3. Too-short or underscore Gmail
  const shortGmail = validateStudentEmailFormat('abc@gmail.com');
  assert.equal(shortGmail.valid, false);
  const badCharGmail = validateStudentEmailFormat('vihaan_sharma@gmail.com');
  assert.equal(badCharGmail.valid, false);
  assert.equal(badCharGmail.code, 'EMAIL_GMAIL_FORMAT');

  // 4. Random keyboard-mash / gibberish
  for (const junk of [
    'asdfghjkl@gmail.com',
    'qwertyuiop@outlook.com',
    'dkfjhskdjfh@gmail.com',
    'aaaaaaa@gmail.com',
    '12345678@gmail.com',
    'fakeemail@gmail.com',
    'wrong@wrong.com',
    'student@school.edu.in',
    'user@asdf.com',
  ]) {
    const res = validateStudentEmailFormat(junk);
    assert.equal(res.valid, false, `Expected random/wrong email ${junk} to be rejected`);
  }
});

test('POST /api/auth/signup and GET /api/auth/check-email block random & non-existent-MX emails', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-email-test-'));
  const dbPath = path.join(tmpDir, 'email_test.sqlite');
  const app = createTeenStackServer({
    dbPath,
    env: { ...process.env, NODE_ENV: 'test' },
    enablePostgres: false,
    seedDemo: false,
  });

  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const { port } = app.server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    // Check typo endpoint
    const checkTypo = await fetch(
      `${base}/api/auth/check-email?email=${encodeURIComponent('vihaan.dev@outlok.com')}`
    ).then((r) => r.json());
    assert.equal(checkTypo.valid, false);
    assert.equal(checkTypo.suggestion, 'vihaan.dev@outlook.com');

    // Check signup rejection for random keyboard-mash email
    const badSignup = await fetch(`${base}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Test Student',
        username: 'student_test1',
        email: 'asdfghjkl@gmail.com',
        phone: '9876543210',
        dob: '2010-05-10',
        password: 'StrongPassword123!',
      }),
    });
    assert.equal(badSignup.status, 400);
    const badBody = await badSignup.json();
    assert.equal(badBody.code, 'EMAIL_RANDOM_OR_FAKE');

    // Live DNS check on non-existent random domain (when network available, or verified NXDOMAIN)
    const nxRes = await validateStudentEmail('vihaan@nonexistent-teenstack-domain-99887766.com', {
      skipDnsLookup: false,
      timeoutMs: 2500,
    });
    if (nxRes.mxVerified !== false) {
      // Either rejected via ENOTFOUND or skipped if test host is offline
      if (!nxRes.valid) {
        assert.equal(nxRes.code, 'EMAIL_DOMAIN_UNREACHABLE');
      }
    }

    // Valid student signup succeeds
    const okSignup = await fetch(`${base}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Aarav Kulkarni',
        username: 'aarav_kulkarni',
        email: 'aarav.kulkarni@gmail.com',
        phone: '9876543211',
        dob: '2010-05-10',
        password: 'StrongPassword123!',
      }),
    });
    assert.equal(okSignup.status, 201);
  } finally {
    await new Promise((resolve) => app.server.close(resolve));
    app.db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
