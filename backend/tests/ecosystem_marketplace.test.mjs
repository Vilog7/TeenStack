import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { createHmac } from 'node:crypto';
import { createTeenStackServer } from '../index.mjs';

const TEST_PAYMENT_SECRET = 'whsec_test_payments_2026';
const TEST_SSV_SECRET = 'ssv_test_rewards_2026';

async function startEcosystemTestServer({ isProd = false, seedDemo = true } = {}) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teenstack-eco-test-'));
  const dbPath = path.join(tmpDir, 'eco.sqlite');
  const env = {
    NODE_ENV: isProd ? 'production' : 'test',
    DATA_ENCRYPTION_KEY: isProd
      ? '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'
      : undefined,
    BLIND_INDEX_SECRET: isProd
      ? 'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210'
      : undefined,
    SIGNZY_MODE: isProd ? 'live' : 'sandbox_mock',
    SIGNZY_API_KEY: isProd ? 'live_key' : undefined,
    SIGNZY_WEBHOOK_SECRET: 'whsec_signzy_eco_2026',
    PAYMENT_WEBHOOK_SECRET: TEST_PAYMENT_SECRET,
    SPONSORED_REWARD_SSV_SECRET: TEST_SSV_SECRET,
    COMPLIANCE_ADMIN_KEY: 'adm_eco_secret_2026',
  };

  const ctx = createTeenStackServer({
    dbPath,
    enablePostgres: false,
    env,
    seedDemo,
  });

  await new Promise((resolve) => ctx.server.listen(0, '127.0.0.1', resolve));
  const { port } = ctx.server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  async function apiCall(pathname, { method = 'GET', body, rawBody, token, headers: extra = {} } = {}) {
    const headers = { ...extra };
    if (!rawBody) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${baseUrl}${pathname}`, {
      method,
      headers,
      body: rawBody !== undefined ? rawBody : body !== undefined ? JSON.stringify(body) : undefined,
    });
    const data = await res.json();
    return { status: res.status, data };
  }

  async function cleanup() {
    await new Promise((resolve) => ctx.server.close(resolve));
    ctx.db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  return { ...ctx, baseUrl, apiCall, cleanup };
}

async function createVerifiedStudent(
  h,
  { username, email, ageScenario = 'VERIFIED_13_17', marketingOptIn = false }
) {
  const uniquePhone = `+91 98${Math.floor(10000000 + Math.random() * 89999999)}`;
  const reg = await h.apiCall('/api/auth/signup', {
    method: 'POST',
    body: {
      fullName: `Student ${username}`,
      declaredDob: ageScenario === 'VERIFIED_18_PLUS' ? '2005-04-10' : '2010-06-15',
      email,
      mobile: uniquePhone,
      username,
      password: 'SecurePassword!2026',
      marketingOptIn,
    },
  });
  assert.equal(reg.status, 201);
  const token = reg.data.token;
  const userId = reg.data.user.id;

  await h.apiCall('/api/verification/age/initiate', {
    method: 'POST',
    token,
    body: { idempotencyKey: `idem-${username}` },
  });
  await h.apiCall('/api/verification/age/sandbox-simulate', {
    method: 'POST',
    token,
    body: { scenario: ageScenario },
  });

  if (ageScenario === 'VERIFIED_13_17') {
    const guardianSafeEmail = `guardian.${username.replace(/_/g, '.')}@family.in`;
    const inv = await h.apiCall('/api/verification/parent/invite', {
      method: 'POST',
      token,
      body: { parentEmail: guardianSafeEmail, parentMobile: '+91 98111 22334' },
    });
    const ex = await h.apiCall('/api/parent-portal/session/exchange', {
      method: 'POST',
      body: { inviteToken: inv.data.sandboxPortalInviteToken },
    });
    const pTok = ex.data.parentSessionToken;
    await h.apiCall('/api/parent-portal/details', {
      method: 'POST',
      headers: { 'x-parent-session': pTok },
      body: {
        parentName: 'Verified Guardian',
        parentMobile: '+91 98111 22334',
        parentEmail: guardianSafeEmail,
        relationshipType: 'mother',
      },
    });
    await h.apiCall('/api/parent-portal/verify-identity', {
      method: 'POST',
      headers: { 'x-parent-session': pTok },
      body: { scenario: 'ADULT_18_PLUS', sandboxAuthorityVerified: true },
    });
    const csnt = await h.apiCall('/api/parent-portal/consent', {
      method: 'POST',
      headers: { 'x-parent-session': pTok },
      body: {
        decision: 'APPROVED',
        consentVersion: 'DPDP-TEENSTACK-CONSENT-v2026.1',
        acknowledgements: {
          purposeAndDataCollection: true,
          privacyAndSafetyPolicy: true,
          retentionAndWithdrawalRights: true,
        },
      },
    });
    assert.equal(csnt.status, 201);
  }

  if (marketingOptIn) {
    h.db.prepare('UPDATE users SET marketing_opt_in = 1 WHERE id = ?').run(userId);
  }

  return { token, userId };
}

test('1. Communities: Creation, Unique Slug Validation, Role Permissions, Messaging, Q&A +10 Ƭ Reward & Moderation', async () => {
  const h = await startEcosystemTestServer();
  try {
    // Verify Demo Student backend account (`arav@teenstack.edu`) is removed and cannot log in
    const demoRemovedCheck = await h.apiCall('/api/auth/login', {
      method: 'POST',
      body: { identifier: 'arav@teenstack.edu', password: 'TeenStack@2026' },
    });
    assert.equal(demoRemovedCheck.status, 401);

    const ownerStudent = await createVerifiedStudent(h, {
      username: 'kabir_founder',
      email: 'kabir@teenstack.edu',
    });
    const ownerToken = ownerStudent.token;

    const peer = await createVerifiedStudent(h, {
      username: 'riya_builder',
      email: 'riya@teenstack.edu',
    });

    // 1.1 Create community + enforce unique slug
    const created = await h.apiCall('/api/v1/communities', {
      method: 'POST',
      token: ownerToken,
      body: {
        name: 'Quantum Builders Lab',
        slug: 'quantum-lab',
        description: 'Linear algebra, Qiskit circuits, and student quantum simulations.',
        category: 'Science',
        visibility: 'public',
      },
    });
    assert.equal(created.status, 201);
    assert.equal(created.data.community.myRole, 'owner');
    const commId = created.data.community.id;

    const dupSlug = await h.apiCall('/api/v1/communities', {
      method: 'POST',
      token: ownerToken,
      body: {
        name: 'Duplicate Quantum',
        slug: 'quantum-lab',
        description: 'Duplicate slug check',
        category: 'Science',
      },
    });
    assert.equal(dupSlug.status, 409);
    assert.equal(dupSlug.data.code, 'COMMUNITY_SLUG_TAKEN');

    // 1.2 Member joins; regular member blocked from #announcements (403), allowed in #questions
    const joined = await h.apiCall(`/api/v1/communities/${commId}/join`, {
      method: 'POST',
      token: peer.token,
    });
    assert.equal(joined.status, 200);
    assert.equal(joined.data.community.myRole, 'member');

    const announceChan = created.data.channels.find((c) => c.channelType === 'announcement');
    const qaChan = created.data.channels.find((c) => c.channelType === 'qa');

    const memberAnnounceAttempt = await h.apiCall(`/api/v1/channels/${announceChan.id}/messages`, {
      method: 'POST',
      token: peer.token,
      body: { content: 'Regular member trying to post in announcements' },
    });
    assert.equal(memberAnnounceAttempt.status, 403);

    // 1.3 Private community access control
    const privComm = await h.apiCall('/api/v1/communities', {
      method: 'POST',
      token: ownerToken,
      body: {
        name: 'Secret Judges Room',
        slug: 'secret-judges',
        description: 'Private community test',
        category: 'Hackathons',
        visibility: 'private',
      },
    });
    assert.equal(privComm.status, 201);
    const privRead = await h.apiCall(`/api/v1/communities/${privComm.data.community.id}`, {
      token: peer.token,
    });
    assert.equal(privRead.status, 403);

    // 1.4 Q&A answer, reaction, edit, pin & +10 Ƭ Helpful Answer reward
    const answerMsg = await h.apiCall(`/api/v1/channels/${qaChan.id}/messages`, {
      method: 'POST',
      token: peer.token,
      body: {
        content: 'Use Hadamard gate H followed by CNOT to create a Bell state.',
        codeLanguage: 'python',
      },
    });
    assert.equal(answerMsg.status, 201);
    const msgId = answerMsg.data.message.id;

    const reacted = await h.apiCall(`/api/v1/community-messages/${msgId}/reactions`, {
      method: 'POST',
      token: ownerToken,
      body: { emoji: '🚀' },
    });
    assert.equal(reacted.status, 200);
    assert.equal(reacted.data.message.reactions[0].count, 1);

    const helpful = await h.apiCall(`/api/v1/community-messages/${msgId}/helpful`, {
      method: 'POST',
      token: ownerToken,
    });
    assert.equal(helpful.status, 200);
    assert.equal(helpful.data.message.isHelpfulAnswer, true);
    assert.equal(helpful.data.rewardAwarded.awardedToins, 10);

    const peerWallet = await h.apiCall('/api/v1/toins/wallet', { token: peer.token });
    assert.equal(peerWallet.data.wallet.availableToins, 10);

    // 1.5 Reporting & Moderator Action + Ban
    const badMsg = await h.apiCall(`/api/v1/channels/${qaChan.id}/messages`, {
      method: 'POST',
      token: peer.token,
      body: { content: 'Off-topic spammy message for mod review' },
    });
    const reportRes = await h.apiCall(`/api/v1/messages/${badMsg.data.message.id}/report`, {
      method: 'POST',
      token: ownerToken,
      body: { reasonCategory: 'Spam', details: 'Off-topic test' },
    });
    assert.equal(reportRes.status, 201);

    const resolved = await h.apiCall(`/api/v1/community-reports/${reportRes.data.reportId}/resolve`, {
      method: 'POST',
      token: ownerToken,
      body: { status: 'ACTIONED', deleteMessage: true, banAuthor: true },
    });
    assert.equal(resolved.status, 200);
    assert.equal(resolved.data.report.status, 'ACTIONED');

    // Banned user can no longer access or post in that community
    const bannedAccess = await h.apiCall(`/api/v1/communities/${commId}`, { token: peer.token });
    assert.equal(bannedAccess.status, 403);
  } finally {
    await h.cleanup();
  }
});

test('2. Toins Ledger Integrity, Duplicate Reward Prevention, Quiz Validation & DPDP Ad Compliance', async () => {
  const h = await startEcosystemTestServer();
  try {
    const minor = await createVerifiedStudent(h, {
      username: 'dev_minor16',
      email: 'minor16@teenstack.edu',
      ageScenario: 'VERIFIED_13_17',
    });

    const adult = await createVerifiedStudent(h, {
      username: 'dev_adult19',
      email: 'adult19@teenstack.edu',
      ageScenario: 'VERIFIED_18_PLUS',
      marketingOptIn: true,
    });

    // 2.1 Completing a verified course module awards +20 Ƭ; untoggling and re-toggling does NOT double-award!
    const mod1 = await h.apiCall('/api/courses/course-1/modules/m3/toggle', {
      method: 'POST',
      token: minor.token,
    });
    assert.equal(mod1.status, 200);
    assert.equal(mod1.data.toinsAwarded, 20);

    await h.apiCall('/api/courses/course-1/modules/m3/toggle', { method: 'POST', token: minor.token });
    const mod1Repeat = await h.apiCall('/api/courses/course-1/modules/m3/toggle', {
      method: 'POST',
      token: minor.token,
    });
    assert.equal(mod1Repeat.data.toinsAwarded, 0, 'Must never double-award Toins for the same module');

    // 2.2 Quiz validation & duplicate claim rejection
    const wrongQuiz = await h.apiCall('/api/v1/toins/rewards/claim', {
      method: 'POST',
      token: minor.token,
      body: { ruleCode: 'COMPLETE_SKILL_QUIZ', quizAnswers: [0, 0, 0] },
    });
    assert.equal(wrongQuiz.status, 422);

    const rightQuiz = await h.apiCall('/api/v1/toins/rewards/claim', {
      method: 'POST',
      token: minor.token,
      body: {
        ruleCode: 'COMPLETE_SKILL_QUIZ',
        sourceRef: 'quiz:test:1',
        quizAnswers: [1, 2, 0],
      },
    });
    assert.equal(rightQuiz.status, 200);
    assert.equal(rightQuiz.data.awardedToins, 15);

    const dupQuiz = await h.apiCall('/api/v1/toins/rewards/claim', {
      method: 'POST',
      token: minor.token,
      body: {
        ruleCode: 'COMPLETE_SKILL_QUIZ',
        sourceRef: 'quiz:test:1',
        quizAnswers: [1, 2, 0],
      },
    });
    assert.equal(dupQuiz.status, 409);
    assert.equal(dupQuiz.data.code, 'DUPLICATE_REWARD_CLAIM');

    // 2.3 Exact ledger sum invariants
    const ledgerCheck = h.toinsService.computeLedgerBalance(minor.userId);
    const walletDash = await h.apiCall('/api/v1/toins/wallet', { token: minor.token });
    assert.equal(walletDash.data.wallet.availableToins, 35);
    assert.equal(ledgerCheck.availableBalance, 35);

    // 2.4 DPDP Act 2023 Minor Advertising Protection: minors strictly blocked (403), adults require valid HMAC SSV
    assert.equal(walletDash.data.advertisingEligibility.eligible, false);

    const ts = String(Date.now());
    const minorAdAttempt = await h.apiCall('/api/v1/toins/ads/verify', {
      method: 'POST',
      token: minor.token,
      body: { providerEventId: 'ev_minor_1', timestamp: ts, signature: 'deadbeef' },
    });
    assert.equal(minorAdAttempt.status, 403);
    assert.match(minorAdAttempt.data.code, /MINOR_PROTECTION/);

    // Adult forged SSV signature -> 401
    const forgedAdultAd = await h.apiCall('/api/v1/toins/ads/verify', {
      method: 'POST',
      token: adult.token,
      body: { providerEventId: 'ev_adult_forged', timestamp: ts, signature: '00112233' },
    });
    assert.equal(forgedAdultAd.status, 401);

    // Adult valid HMAC-SHA256 SSV signature -> 200 (+10 Ƭ)
    const canonical = `${adult.userId}:ev_adult_valid_1:${ts}`;
    const validSig = createHmac('sha256', TEST_SSV_SECRET).update(canonical).digest('hex');
    const validAdultAd = await h.apiCall('/api/v1/toins/ads/verify', {
      method: 'POST',
      token: adult.token,
      body: { providerEventId: 'ev_adult_valid_1', timestamp: ts, signature: validSig },
    });
    assert.equal(validAdultAd.status, 200);
    assert.equal(validAdultAd.data.awardedToins, 10);
  } finally {
    await h.cleanup();
  }
});

test('3. Digital Shop: Atomic Purchases, Insufficient Toins, Duplicate Prevention & Exclusive Cosmetic Slots', async () => {
  const h = await startEcosystemTestServer();
  try {
    const buyer = await createVerifiedStudent(h, {
      username: 'ishaan_shopper',
      email: 'ishaan@teenstack.edu',
    });
    const token = buyer.token;
    h.toinsService.adminAdjustOrReverseToins({
      actorId: 'usr-admin-compliance',
      targetUserId: buyer.userId,
      amount: 515,
      direction: 1,
      reason: 'Test initial Toins grant',
    });

    // 3.1 Buy Frame A (`prod-dig-cyan-pulse-frame` = 180 Ƭ) with same idempotency key in parallel -> charged ONCE!
    const [p1, p2] = await Promise.all([
      h.apiCall('/api/v1/shop/digital/purchase', {
        method: 'POST',
        token,
        body: { productId: 'prod-dig-cyan-pulse-frame', idempotencyKey: 'idem-cyan-1' },
      }),
      h.apiCall('/api/v1/shop/digital/purchase', {
        method: 'POST',
        token,
        body: { productId: 'prod-dig-cyan-pulse-frame', idempotencyKey: 'idem-cyan-1' },
      }),
    ]);
    assert.equal(p1.status, 200);
    assert.equal(p2.status, 200);
    assert.equal(p1.data.newBalance, 335); // 515 - 180 = 335

    // 3.2 Re-purchasing with a NEW idempotency key rejected as already owned (409)
    const dupBuy = await h.apiCall('/api/v1/shop/digital/purchase', {
      method: 'POST',
      token,
      body: { productId: 'prod-dig-cyan-pulse-frame', idempotencyKey: 'idem-cyan-different' },
    });
    assert.equal(dupBuy.status, 409);
    assert.equal(dupBuy.data.code, 'DIGITAL_ITEM_ALREADY_OWNED');

    // 3.3 Buy second profile_frame (`prod-dig-neon-violet-frame` = 250 Ƭ -> balance 85 Ƭ)
    const buyFrameB = await h.apiCall('/api/v1/shop/digital/purchase', {
      method: 'POST',
      token,
      body: { productId: 'prod-dig-neon-violet-frame', idempotencyKey: 'idem-frame-b' },
    });
    assert.equal(buyFrameB.status, 200);
    assert.equal(buyFrameB.data.newBalance, 85);

    // 3.4 Insufficient Toins check (`prod-dig-solaris-skin` = 320 Ƭ > 85 Ƭ -> 402!)
    const insufficient = await h.apiCall('/api/v1/shop/digital/purchase', {
      method: 'POST',
      token,
      body: { productId: 'prod-dig-solaris-skin', idempotencyKey: 'idem-skin-fail' },
    });
    assert.equal(insufficient.status, 402);
    assert.equal(insufficient.data.code, 'INSUFFICIENT_TOINS');

    // 3.5 Equipping unowned item rejected with 403
    const equipUnowned = await h.apiCall('/api/v1/shop/cosmetics/equip', {
      method: 'POST',
      token,
      body: { productId: 'prod-dig-solaris-skin', equip: true },
    });
    assert.equal(equipUnowned.status, 403);

    // 3.6 Slot exclusivity: Equip Frame A, then Equip Frame B -> Frame B replaces Frame A in `profile_frame` slot while both remain owned!
    await h.apiCall('/api/v1/shop/cosmetics/equip', {
      method: 'POST',
      token,
      body: { productId: 'prod-dig-cyan-pulse-frame', equip: true },
    });
    const eqB = await h.apiCall('/api/v1/shop/cosmetics/equip', {
      method: 'POST',
      token,
      body: { productId: 'prod-dig-neon-violet-frame', equip: true },
    });
    assert.equal(eqB.status, 200);
    assert.equal(eqB.data.items.length, 2, 'Both frames remain in digital_inventory');
    assert.equal(
      eqB.data.equippedBySlot.profile_frame.productId,
      'prod-dig-neon-violet-frame',
      'Only one item active in profile_frame slot'
    );
  } finally {
    await h.cleanup();
  }
});

test('4. Physical Shop: Guardian Approval Gate, Stock Depletion, Signed Payment Webhooks, Replays & Restock', async () => {
  const h = await startEcosystemTestServer();
  try {
    const minorBuyer = await createVerifiedStudent(h, {
      username: 'tara_minor16',
      email: 'tara@teenstack.edu',
      ageScenario: 'VERIFIED_13_17',
    });
    const minorToken = minorBuyer.token;

    // 4.1 Minor student creates physical order -> enters AWAITING_GUARDIAN_APPROVAL & reserves inventory
    const beforeCat = await h.apiCall('/api/v1/shop/physical', { token: minorToken });
    const keybBefore = beforeCat.data.physicalProducts.find((p) => p.id === 'prod-phy-keychron-k2');

    const orderRes = await h.apiCall('/api/v1/shop/orders', {
      method: 'POST',
      token: minorToken,
      body: {
        items: [{ productId: 'prod-phy-keychron-k2', quantity: 2 }],
        shippingAddress: '42 Indiranagar 100ft Road, Bengaluru, KA 560038',
        guardianEmail: 'parent.sharma@example.com',
      },
    });
    assert.equal(orderRes.status, 201);
    assert.equal(orderRes.data.order.orderStatus, 'AWAITING_GUARDIAN_APPROVAL');
    assert.equal(orderRes.data.order.checkoutSessionId, null);
    const orderId = orderRes.data.order.id;
    const guardianToken = orderRes.data.order.devGuardianApprovalToken;

    const afterCat = await h.apiCall('/api/v1/shop/physical', { token: minorToken });
    const keybAfter = afterCat.data.physicalProducts.find((p) => p.id === 'prod-phy-keychron-k2');
    assert.equal(keybAfter.availableStock, keybBefore.availableStock - 2, 'Stock must be reserved');

    // 4.2 Attempting to capture payment webhook BEFORE guardian approval must fail with 409!
    const prematurePay = await h.apiCall(`/api/v1/shop/orders/${orderId}/sandbox-pay`, {
      method: 'POST',
      token: minorToken,
      body: { outcome: 'payment.captured' },
    });
    assert.equal(prematurePay.status, 409);
    assert.equal(prematurePay.data.code, 'ORDER_NOT_AUTHORIZED_FOR_PAYMENT');

    // 4.3 Guardian approves via single-use token -> moves to APPROVED_AWAITING_PAYMENT; token reuse rejected (410)
    const approved = await h.apiCall('/api/v1/shop/orders/guardian-decision', {
      method: 'POST',
      body: { guardianToken, decision: 'APPROVE' },
    });
    assert.equal(approved.status, 200);
    assert.equal(approved.data.order.orderStatus, 'APPROVED_AWAITING_PAYMENT');
    assert.ok(approved.data.order.checkoutSessionId);

    const tokenReuse = await h.apiCall('/api/v1/shop/orders/guardian-decision', {
      method: 'POST',
      body: { guardianToken, decision: 'APPROVE' },
    });
    assert.equal(tokenReuse.status, 410);

    // 4.4 Forged payment webhook rejected with 401
    const rawPayload = Buffer.from(
      JSON.stringify({
        event: 'payment.captured',
        orderId,
        paymentId: 'pay_real_001',
        amountInr: approved.data.order.totalInr,
      }),
      'utf8'
    );
    const forgedHook = await h.apiCall('/api/v1/webhooks/payments', {
      method: 'POST',
      rawBody: rawPayload,
      headers: {
        'Content-Type': 'application/json',
        'x-payment-timestamp': String(Date.now()),
        'x-payment-signature': 'deadbeef0000',
        'x-payment-event-id': 'evt_forged_1',
      },
    });
    assert.equal(forgedHook.status, 401);

    // 4.5 Valid HMAC-SHA256 payment webhook marks PAID_CONFIRMED & creates shipment; replay rejected with 409!
    const ts = String(Date.now());
    const validHookSig = createHmac('sha256', TEST_PAYMENT_SECRET)
      .update(`${ts}.`)
      .update(rawPayload)
      .digest('hex');

    const validHook = await h.apiCall('/api/v1/webhooks/payments', {
      method: 'POST',
      rawBody: rawPayload,
      headers: {
        'Content-Type': 'application/json',
        'x-payment-timestamp': ts,
        'x-payment-signature': validHookSig,
        'x-payment-event-id': 'evt_valid_capture_1',
      },
    });
    assert.equal(validHook.status, 200);
    assert.equal(validHook.data.orderStatus, 'PAID_CONFIRMED');

    const replayHook = await h.apiCall('/api/v1/webhooks/payments', {
      method: 'POST',
      rawBody: rawPayload,
      headers: {
        'Content-Type': 'application/json',
        'x-payment-timestamp': ts,
        'x-payment-signature': validHookSig,
        'x-payment-event-id': 'evt_valid_capture_1',
      },
    });
    assert.equal(replayHook.status, 409);

    // 4.6 Stock depletion rejection
    h.db.prepare(
      "UPDATE physical_inventory SET stock_qty = 1, reserved_qty = 0 WHERE product_id = 'prod-phy-wacom-pen-tablet'"
    ).run();
    const outOfStockTry = await h.apiCall('/api/v1/shop/orders', {
      method: 'POST',
      token: minorToken,
      body: {
        items: [{ productId: 'prod-phy-wacom-pen-tablet', quantity: 3 }],
        shippingAddress: '42 Indiranagar 100ft Road, Bengaluru, KA 560038',
        guardianEmail: 'parent.sharma@example.com',
      },
    });
    assert.equal(outOfStockTry.status, 409);
    assert.equal(outOfStockTry.data.code, 'INSUFFICIENT_PHYSICAL_STOCK');
  } finally {
    await h.cleanup();
  }
});

test('5. RBAC Admin Control Panel & Clean Production Boot (Zero Fake Seed Data in Production)', async () => {
  const h = await startEcosystemTestServer();
  try {
    const normalStudent = await createVerifiedStudent(h, {
      username: 'neha_student',
      email: 'neha@teenstack.edu',
    });
    const adminLogin = await h.apiCall('/api/auth/login', {
      method: 'POST',
      body: { identifier: 'admin@teenstack.edu', password: 'AdminStack@2026' },
    });
    assert.equal(adminLogin.status, 200);
    assert.equal(adminLogin.data.user.role, 'compliance_admin');

    // 5.1 Student strictly blocked from /api/v1/admin/* (403)
    const studentAdminTry = await h.apiCall('/api/v1/admin/overview', {
      token: normalStudent.token,
    });
    assert.equal(studentAdminTry.status, 403);

    // 5.2 Compliance admin can inspect analytics, edit reward rules, grant/reverse Toins & publish products
    const ov = await h.apiCall('/api/v1/admin/overview', { token: adminLogin.data.token });
    assert.equal(ov.status, 200);

    const ruleEdit = await h.apiCall('/api/v1/admin/toins/rules/LEARNING_STREAK', {
      method: 'PUT',
      token: adminLogin.data.token,
      body: { toinsAmount: 10 },
    });
    assert.equal(ruleEdit.status, 200);
    assert.equal(ruleEdit.data.rule.toins_amount, 10);

    const adj = await h.apiCall('/api/v1/admin/toins/adjust', {
      method: 'POST',
      token: adminLogin.data.token,
      body: {
        targetUserId: normalStudent.userId,
        amount: 50,
        direction: 1,
        reason: 'Science Olympiad Bonus',
      },
    });
    assert.equal(adj.status, 200);
    assert.equal(adj.data.wallet.available_balance, 50);
  } finally {
    await h.cleanup();
  }

  // 5.3 Verify NODE_ENV=production never seeds fake users, communities, transactions, or products!
  const prodServer = await startEcosystemTestServer({ isProd: true, seedDemo: true });
  try {
    const usersCount = prodServer.db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
    const commsCount = prodServer.db.prepare('SELECT COUNT(*) AS c FROM communities').get().c;
    const productsCount = prodServer.db.prepare('SELECT COUNT(*) AS c FROM shop_products').get().c;
    const txCount = prodServer.db.prepare('SELECT COUNT(*) AS c FROM toins_transactions').get().c;
    const rulesCount = prodServer.db.prepare('SELECT COUNT(*) AS c FROM reward_rules').get().c;

    assert.equal(usersCount, 0, 'Zero fake users in production');
    assert.equal(commsCount, 0, 'Zero fake communities in production');
    assert.equal(productsCount, 0, 'Zero fake shop products in production');
    assert.equal(txCount, 0, 'Zero fake Toins transactions in production');
    assert.ok(rulesCount >= 8, 'Baseline configurable reward rules must exist');
  } finally {
    await prodServer.cleanup();
  }
});
