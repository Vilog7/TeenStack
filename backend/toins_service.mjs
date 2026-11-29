import { createHmac, randomBytes } from 'node:crypto';
import { constantTimeHexEquals } from './security.mjs';

function safeJsonParse(raw, fallback) {
  try {
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

/**
 * MODULE B: TOINS VIRTUAL ECONOMY (Ƭ)
 * - Immutable double-verified transaction ledger (never mutates balance without a ledger row).
 * - Atomic `BEGIN IMMEDIATE` SQL transactions preventing race conditions, double-credits & double-spends.
 * - Configurable reward rules, daily/weekly anti-inflation caps, cooldowns & fraud detection.
 * - Strict DPDP Act 2023 minor protection: sponsored/ad rewards strictly disabled for under-18 students.
 */
export function createToinsEconomyService({ db, env = process.env, engine, createNotification }) {
  const ssvSecret =
    env.SPONSORED_REWARD_SSV_SECRET ||
    (env.NODE_ENV === 'production' ? '' : 'dev_teenstack_ssv_hmac_secret_2026');

  function runInImmediateTx(fn) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      db.exec('COMMIT');
      return result;
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore rollback error
      }
      throw err;
    }
  }

  function computeLedgerBalance(userId) {
    const row = db
      .prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN status = 'COMPLETED' THEN amount * direction ELSE 0 END), 0) AS net_balance,
           COALESCE(SUM(CASE WHEN status = 'COMPLETED' AND direction = 1 AND tx_type IN ('CREDIT', 'ADJUSTMENT') THEN amount ELSE 0 END), 0) AS earned,
           COALESCE(SUM(CASE WHEN status = 'COMPLETED' AND direction = -1 AND tx_type = 'DEBIT' THEN amount ELSE 0 END), 0) AS spent,
           COALESCE(SUM(CASE WHEN status = 'PENDING' AND direction = 1 THEN amount ELSE 0 END), 0) AS pending
         FROM toins_transactions
         WHERE user_id = ?`
      )
      .get(userId);
    return {
      availableBalance: Math.max(0, Number(row?.net_balance || 0)),
      lifetimeEarned: Math.max(0, Number(row?.earned || 0)),
      lifetimeSpent: Math.max(0, Number(row?.spent || 0)),
      pendingBalance: Math.max(0, Number(row?.pending || 0)),
    };
  }

  function syncWalletProjection(userId, extraPatch = {}) {
    const nowIso = new Date().toISOString();
    const totals = computeLedgerBalance(userId);
    const existing = db.prepare('SELECT * FROM toins_wallets WHERE user_id = ?').get(userId);

    const status = extraPatch.walletStatus || existing?.wallet_status || 'ELIGIBLE';
    const streakDays = extraPatch.streakDays ?? existing?.streak_days ?? 0;
    const lastStreakDate = extraPatch.lastStreakDate ?? existing?.last_streak_date ?? '';

    db.prepare(`
      INSERT INTO toins_wallets (
        user_id, available_balance, lifetime_earned, lifetime_spent, pending_balance,
        wallet_status, streak_days, last_streak_date, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        available_balance = excluded.available_balance,
        lifetime_earned = excluded.lifetime_earned,
        lifetime_spent = excluded.lifetime_spent,
        pending_balance = excluded.pending_balance,
        wallet_status = excluded.wallet_status,
        streak_days = excluded.streak_days,
        last_streak_date = excluded.last_streak_date,
        updated_at = excluded.updated_at
    `).run(
      userId,
      totals.availableBalance,
      totals.lifetimeEarned,
      totals.lifetimeSpent,
      totals.pendingBalance,
      status,
      streakDays,
      lastStreakDate,
      nowIso
    );

    return db.prepare('SELECT * FROM toins_wallets WHERE user_id = ?').get(userId);
  }

  function getEconomyConfig() {
    const row = db
      .prepare("SELECT * FROM toins_economy_config WHERE config_key = 'global'")
      .get();
    return {
      dailyEarnCap: Number(row?.daily_earn_cap ?? 300),
      weeklyEarnCap: Number(row?.weekly_earn_cap ?? 1500),
      maxWalletBalance: Number(row?.max_wallet_balance ?? 50000),
      promoMultiplier: Number(row?.promo_multiplier ?? 1.0),
      promoCampaignName: row?.promo_campaign_name || '',
      rewardExpirationDays: Number(row?.reward_expiration_days ?? 0),
    };
  }

  /**
   * Section 4.3: DPDP Act 2023 & Children's Advertising Compliance Layer
   * Minors (`VERIFIED_13_17`, `UNDER_13`, `UNVERIFIED`) are NEVER eligible for third-party
   * or rewarded advertising.
   */
  function evaluateAdvertisingEligibility(userRow) {
    const nowIso = new Date().toISOString();
    const ageBand = userRow.verified_age_band || 'UNVERIFIED';
    const active = userRow.account_status === 'ACTIVE';
    let profile = {};
    try {
      profile = JSON.parse(userRow.profile_json || '{}');
    } catch {
      profile = {};
    }

    let isEligible = false;
    let reason = 'MINOR_PROTECTION_DPDP_13_17';

    if (!active) {
      reason = 'ACCOUNT_NOT_ACTIVE';
    } else if (ageBand !== 'VERIFIED_18_PLUS') {
      reason = 'MINOR_PROTECTION_DPDP_UNDER_18';
    } else if (!userRow.marketing_opt_in) {
      reason = 'SPONSORED_REWARDS_OPT_OUT';
    } else if (profile?.privacy?.contentSafetyFilter === false) {
      reason = 'PRIVACY_RESTRICTED';
    } else {
      isEligible = true;
      reason = 'ELIGIBLE_VERIFIED_ADULT_OPT_IN';
    }

    db.prepare(`
      INSERT INTO advertising_eligibility (
        user_id, is_eligible, ineligibility_reason, verified_age_band, country_code, sponsored_opt_in, last_evaluated_at
      ) VALUES (?, ?, ?, ?, 'IN', ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        is_eligible = excluded.is_eligible,
        ineligibility_reason = excluded.ineligibility_reason,
        verified_age_band = excluded.verified_age_band,
        sponsored_opt_in = excluded.sponsored_opt_in,
        last_evaluated_at = excluded.last_evaluated_at
    `).run(userRow.id, isEligible ? 1 : 0, reason, ageBand, userRow.marketing_opt_in ? 1 : 0, nowIso);

    return {
      eligible: isEligible,
      reason,
      verifiedAgeBand: ageBand,
      currencySymbol: 'Ƭ',
    };
  }

  function getWalletDashboard(userRow) {
    const walletRow = syncWalletProjection(userRow.id);
    const adEligibility = evaluateAdvertisingEligibility(userRow);
    const config = getEconomyConfig();

    const nowMs = Date.now();
    const dayAgoIso = new Date(nowMs - 86_400_000).toISOString();
    const weekAgoIso = new Date(nowMs - 7 * 86_400_000).toISOString();

    const earnedToday =
      db
        .prepare(
          `SELECT COALESCE(SUM(amount), 0) AS s FROM toins_transactions
           WHERE user_id = ? AND tx_type = 'CREDIT' AND status = 'COMPLETED'
             AND category != 'promotional_reward' AND created_at >= ?`
        )
        .get(userRow.id, dayAgoIso)?.s || 0;

    const earnedThisWeek =
      db
        .prepare(
          `SELECT COALESCE(SUM(amount), 0) AS s FROM toins_transactions
           WHERE user_id = ? AND tx_type = 'CREDIT' AND status = 'COMPLETED'
             AND category != 'promotional_reward' AND created_at >= ?`
        )
        .get(userRow.id, weekAgoIso)?.s || 0;

    const breakdownRows = db
      .prepare(
        `SELECT category, SUM(amount) AS total
         FROM toins_transactions
         WHERE user_id = ? AND direction = 1 AND status = 'COMPLETED'
         GROUP BY category`
      )
      .all(userRow.id);

    const breakdown = {};
    for (const b of breakdownRows) {
      breakdown[b.category] = Number(b.total || 0);
    }

    const recentTransactions = listTransactions(userRow.id, { limit: 25 });
    const rewardRules = listRewardRulesForUser(userRow, dayAgoIso, weekAgoIso);

    return {
      currency: { name: 'Toins', symbol: 'Ƭ' },
      wallet: {
        userId: userRow.id,
        availableToins: walletRow.available_balance,
        formattedBalance: `${walletRow.available_balance.toLocaleString('en-IN')} Ƭ`,
        lifetimeEarned: walletRow.lifetime_earned,
        lifetimeSpent: walletRow.lifetime_spent,
        pendingRewards: walletRow.pending_balance,
        eligibilityStatus: walletRow.wallet_status,
        streakDays: walletRow.streak_days,
        earnedToday: Number(earnedToday),
        dailyEarnCap: config.dailyEarnCap,
        earnedThisWeek: Number(earnedThisWeek),
        weeklyEarnCap: config.weeklyEarnCap,
        promoMultiplier: config.promoMultiplier,
        promoCampaignName: config.promoCampaignName,
      },
      advertisingEligibility: adEligibility,
      rewardBreakdown: breakdown,
      rewardRules,
      transactions: recentTransactions,
    };
  }

  function listTransactions(userId, { limit = 50, offset = 0, category = null } = {}) {
    const safeLimit = Math.max(1, Math.min(100, Number(limit) || 50));
    const safeOffset = Math.max(0, Number(offset) || 0);
    const rows = category
      ? db
          .prepare(
            `SELECT * FROM toins_transactions
             WHERE user_id = ? AND category = ?
             ORDER BY datetime(created_at) DESC, rowid DESC
             LIMIT ? OFFSET ?`
          )
          .all(userId, category, safeLimit, safeOffset)
      : db
          .prepare(
            `SELECT * FROM toins_transactions
             WHERE user_id = ?
             ORDER BY datetime(created_at) DESC, rowid DESC
             LIMIT ? OFFSET ?`
          )
          .all(userId, safeLimit, safeOffset);

    return rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      txType: r.tx_type,
      category: r.category,
      amount: r.amount,
      direction: r.direction,
      signedAmount: r.amount * r.direction,
      balanceAfter: r.balance_after,
      sourceEvent: r.source_event,
      sourceRef: r.source_ref,
      status: r.status,
      idempotencyKey: r.idempotency_key,
      createdAt: r.created_at,
    }));
  }

  function listRewardRulesForUser(userRow, dayAgoIso, weekAgoIso) {
    const adElig = evaluateAdvertisingEligibility(userRow);
    const rules = db
      .prepare('SELECT * FROM reward_rules WHERE is_active = 1 ORDER BY toins_amount DESC')
      .all();

    return rules
      .filter((r) => {
        // Hide sponsored reward rule completely if minor/ineligible!
        if (r.rule_code === 'VERIFIED_SPONSORED_REWARD' && !adElig.eligible) {
          return false;
        }
        return true;
      })
      .map((r) => {
        const claimedToday =
          db
            .prepare(
              'SELECT COUNT(*) AS c FROM reward_claims WHERE user_id = ? AND rule_code = ? AND claimed_at >= ?'
            )
            .get(userRow.id, r.rule_code, dayAgoIso)?.c || 0;
        const claimedWeek =
          db
            .prepare(
              'SELECT COUNT(*) AS c FROM reward_claims WHERE user_id = ? AND rule_code = ? AND claimed_at >= ?'
            )
            .get(userRow.id, r.rule_code, weekAgoIso)?.c || 0;

        return {
          ruleCode: r.rule_code,
          title: r.title,
          description: r.description,
          category: r.category,
          toinsAmount: r.toins_amount,
          dailyLimitCount: r.daily_limit_count,
          weeklyLimitCount: r.weekly_limit_count,
          cooldownSeconds: r.cooldown_seconds,
          claimedToday: Number(claimedToday),
          claimedThisWeek: Number(claimedWeek),
        };
      });
  }

  function logRewardVerification(userId, claimId, verifierType, verdict, reason) {
    db.prepare(`
      INSERT INTO reward_verifications (id, claim_id, user_id, verifier_type, verdict, reason, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      `rvf_${randomBytes(6).toString('hex')}`,
      claimId || null,
      userId,
      verifierType,
      verdict,
      String(reason || '').slice(0, 240),
      new Date().toISOString()
    );
  }

  /**
   * Awards verified Toins inside an atomic SQLite `BEGIN IMMEDIATE` transaction.
   * Enforces duplicate prevention, cooldowns, daily/weekly caps, and anti-bot velocity alerts.
   */
  function awardVerifiedReward({
    userId,
    ruleCode,
    sourceRef,
    sourceEvent = '',
    idempotencyKey = '',
    verifierType = 'server_completion_engine',
    proof = {},
    skipCooldown = false,
  }) {
    const cleanRef = String(sourceRef || '').trim();
    if (!userId || !ruleCode || !cleanRef) {
      const err = new Error('Valid userId, ruleCode, and verified sourceRef are required.');
      err.status = 400;
      throw err;
    }

    const explicitIdem = String(idempotencyKey || '').trim();
    const finalIdem =
      explicitIdem || `reward:${userId}:${ruleCode}:${cleanRef}:${randomBytes(4).toString('hex')}`;

    return runInImmediateTx(() => {
      // 1. Explicit idempotency retry check vs duplicate claim check
      if (explicitIdem) {
        const existingTx = db
          .prepare('SELECT * FROM toins_transactions WHERE idempotency_key = ?')
          .get(explicitIdem);
        if (existingTx) {
          return {
            alreadyRewarded: true,
            transactionId: existingTx.id,
            amountAwarded: existingTx.amount,
            awardedToins: existingTx.amount,
            balanceAfter: existingTx.balance_after,
          };
        }
      }

      const dupClaim = db
        .prepare(
          'SELECT * FROM reward_claims WHERE user_id = ? AND rule_code = ? AND source_ref = ?'
        )
        .get(userId, ruleCode, cleanRef);
      if (dupClaim) {
        logRewardVerification(
          userId,
          dupClaim.id,
          'fraud_detector',
          'REJECTED_DUPLICATE',
          `Duplicate claim blocked for ${ruleCode}:${cleanRef}`
        );
        // Velocity check: >= 4 rejected attempts in 60s -> flag suspicious!
        const recentRejects =
          db
            .prepare(
              `SELECT COUNT(*) AS c FROM reward_verifications
               WHERE user_id = ? AND verdict LIKE 'REJECTED%' AND created_at >= ?`
            )
            .get(userId, new Date(Date.now() - 60_000).toISOString())?.c || 0;
        if (recentRejects >= 4) {
          logRewardVerification(
            userId,
            null,
            'fraud_detector',
            'FLAGGED_SUSPICIOUS',
            `Rapid repeated reward claim attempts (${recentRejects + 1} in 60s)`
          );
        }

        const err = new Error('This learning or community activity has already been rewarded.');
        err.status = 409;
        err.code = 'DUPLICATE_REWARD_CLAIM';
        throw err;
      }

      // 2. Check wallet eligibility
      const wallet = syncWalletProjection(userId);
      if (wallet.wallet_status === 'FROZEN') {
        const err = new Error('Toins wallet is currently restricted pending moderation review.');
        err.status = 403;
        err.code = 'WALLET_FROZEN';
        throw err;
      }

      // 3. Load configurable rule & economy caps
      const rule = db
        .prepare('SELECT * FROM reward_rules WHERE rule_code = ? AND is_active = 1')
        .get(ruleCode);
      if (!rule || rule.toins_amount <= 0) {
        const err = new Error(`Reward rule ${ruleCode} is inactive or not configured.`);
        err.status = 400;
        throw err;
      }

      const config = getEconomyConfig();
      const now = new Date();
      const nowIso = now.toISOString();
      const dayAgoIso = new Date(now.getTime() - 86_400_000).toISOString();
      const weekAgoIso = new Date(now.getTime() - 7 * 86_400_000).toISOString();

      // 4. Cooldown check
      if (!skipCooldown && rule.cooldown_seconds > 0) {
        const lastClaim = db
          .prepare(
            'SELECT claimed_at FROM reward_claims WHERE user_id = ? AND rule_code = ? ORDER BY datetime(claimed_at) DESC LIMIT 1'
          )
          .get(userId, ruleCode);
        if (lastClaim) {
          const elapsedSec = (now.getTime() - new Date(lastClaim.claimed_at).getTime()) / 1000;
          if (elapsedSec < rule.cooldown_seconds) {
            logRewardVerification(
              userId,
              null,
              'fraud_detector',
              'REJECTED_COOLDOWN',
              `Cooldown active for ${ruleCode} (${Math.ceil(rule.cooldown_seconds - elapsedSec)}s left)`
            );
            const err = new Error(
              `Reward cooldown active. Please wait ${Math.ceil(rule.cooldown_seconds - elapsedSec)}s before claiming another ${rule.title} reward.`
            );
            err.status = 429;
            err.code = 'REWARD_COOLDOWN_ACTIVE';
            throw err;
          }
        }
      }

      // 5. Per-rule daily/weekly count limits
      const ruleTodayCount =
        db
          .prepare(
            'SELECT COUNT(*) AS c FROM reward_claims WHERE user_id = ? AND rule_code = ? AND claimed_at >= ?'
          )
          .get(userId, ruleCode, dayAgoIso)?.c || 0;
      if (ruleTodayCount >= rule.daily_limit_count) {
        logRewardVerification(userId, null, 'server_completion_engine', 'REJECTED_CAP', 'Rule daily cap reached');
        const err = new Error(`Daily limit reached for "${rule.title}" (${rule.daily_limit_count}/day).`);
        err.status = 429;
        err.code = 'RULE_DAILY_LIMIT_REACHED';
        throw err;
      }

      const ruleWeekCount =
        db
          .prepare(
            'SELECT COUNT(*) AS c FROM reward_claims WHERE user_id = ? AND rule_code = ? AND claimed_at >= ?'
          )
          .get(userId, ruleCode, weekAgoIso)?.c || 0;
      if (ruleWeekCount >= rule.weekly_limit_count) {
        const err = new Error(`Weekly limit reached for "${rule.title}".`);
        err.status = 429;
        err.code = 'RULE_WEEKLY_LIMIT_REACHED';
        throw err;
      }

      // 6. Global daily & weekly earning caps + max balance cap
      const baseAmount = Math.max(1, Math.round(rule.toins_amount * (config.promoMultiplier || 1)));
      const earnedToday =
        db
          .prepare(
            `SELECT COALESCE(SUM(amount), 0) AS s FROM toins_transactions
             WHERE user_id = ? AND tx_type = 'CREDIT' AND status = 'COMPLETED'
               AND category != 'promotional_reward' AND created_at >= ?`
          )
          .get(userId, dayAgoIso)?.s || 0;
      if (Number(earnedToday) + baseAmount > config.dailyEarnCap) {
        logRewardVerification(userId, null, 'server_completion_engine', 'REJECTED_CAP', 'Global daily cap reached');
        const err = new Error(
          `Daily Toins earning cap (${config.dailyEarnCap} Ƭ) reached. Come back tomorrow!`
        );
        err.status = 429;
        err.code = 'DAILY_EARN_CAP_REACHED';
        throw err;
      }

      const earnedWeek =
        db
          .prepare(
            `SELECT COALESCE(SUM(amount), 0) AS s FROM toins_transactions
             WHERE user_id = ? AND tx_type = 'CREDIT' AND status = 'COMPLETED'
               AND category != 'promotional_reward' AND created_at >= ?`
          )
          .get(userId, weekAgoIso)?.s || 0;
      if (Number(earnedWeek) + baseAmount > config.weeklyEarnCap) {
        const err = new Error(`Weekly Toins earning cap (${config.weeklyEarnCap} Ƭ) reached.`);
        err.status = 429;
        err.code = 'WEEKLY_EARN_CAP_REACHED';
        throw err;
      }

      const currentLedger = computeLedgerBalance(userId);
      if (currentLedger.availableBalance + baseAmount > config.maxWalletBalance) {
        const err = new Error(`Maximum wallet balance (${config.maxWalletBalance} Ƭ) reached.`);
        err.status = 422;
        err.code = 'MAX_WALLET_BALANCE_REACHED';
        throw err;
      }

      // 7. Write permanent event + ledger credit + claim + verification
      const eventId = `rev_${randomBytes(6).toString('hex')}`;
      const txId = `tx_${randomBytes(8).toString('hex')}`;
      const claimId = `clm_${randomBytes(6).toString('hex')}`;
      const balanceAfter = currentLedger.availableBalance + baseAmount;

      db.prepare(`
        INSERT INTO reward_events (id, user_id, rule_code, source_ref, verification_proof_json, status, created_at)
        VALUES (?, ?, ?, ?, ?, 'VERIFIED', ?)
      `).run(eventId, userId, ruleCode, cleanRef, JSON.stringify(proof || {}), nowIso);

      db.prepare(`
        INSERT INTO toins_transactions (
          id, user_id, tx_type, category, amount, direction, balance_after,
          source_event, source_ref, status, idempotency_key, audit_json, created_at
        ) VALUES (?, ?, 'CREDIT', ?, ?, 1, ?, ?, ?, 'COMPLETED', ?, ?, ?)
      `).run(
        txId,
        userId,
        rule.category,
        baseAmount,
        balanceAfter,
        sourceEvent || rule.title,
        cleanRef,
        finalIdem,
        JSON.stringify({ ruleCode, verifierType }),
        nowIso
      );

      db.prepare(`
        INSERT INTO reward_claims (id, user_id, rule_code, source_ref, transaction_id, amount_awarded, claimed_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(claimId, userId, ruleCode, cleanRef, txId, baseAmount, nowIso);

      logRewardVerification(userId, claimId, verifierType, 'APPROVED', rule.title);

      const todayStr = nowIso.slice(0, 10);
      const nextStreak =
        wallet.last_streak_date === todayStr ? wallet.streak_days : (wallet.streak_days || 0) + 1;
      syncWalletProjection(userId, { streakDays: nextStreak, lastStreakDate: todayStr });

      if (createNotification) {
        createNotification({
          userId,
          type: 'toins',
          title: `Earned +${baseAmount} Ƭ!`,
          detail: sourceEvent || rule.title,
          targetRoute: 'toins',
        });
      }

      return {
        alreadyRewarded: false,
        transactionId: txId,
        claimId,
        amountAwarded: baseAmount,
        awardedToins: baseAmount,
        balanceAfter,
      };
    });
  }

  /**
   * Verifies a server-signed sponsored educational reward callback (SSV).
   * Strictly rejects minors (<18) and unsigned/client-fabricated callbacks!
   */
  function verifySponsoredRewardCallback({
    userRow,
    providerEventId,
    timestamp,
    signature,
  }) {
    const elig = evaluateAdvertisingEligibility(userRow);
    if (!elig.eligible) {
      const err = new Error(
        `Sponsored rewards are disabled for this account (${elig.reason}).`
      );
      err.status = 403;
      err.code = elig.reason;
      throw err;
    }

    if (!ssvSecret) {
      const err = new Error('Sponsored reward SSV provider secret is not configured.');
      err.status = 503;
      err.code = 'SSV_PROVIDER_UNCONFIGURED';
      throw err;
    }

    if (!providerEventId || !timestamp || !signature) {
      const err = new Error('Server-side verification signature, timestamp, and providerEventId are required.');
      err.status = 401;
      err.code = 'INVALID_SSV_PROOF';
      throw err;
    }

    const tsNum = Number(timestamp);
    if (!Number.isFinite(tsNum) || Math.abs(Date.now() - tsNum) > 5 * 60_000) {
      const err = new Error('Sponsored reward verification timestamp is expired or invalid.');
      err.status = 401;
      err.code = 'EXPIRED_SSV_TIMESTAMP';
      throw err;
    }

    const canonical = `${userRow.id}:${providerEventId}:${tsNum}`;
    const expectedHex = createHmac('sha256', ssvSecret).update(canonical).digest('hex');
    if (!constantTimeHexEquals(String(signature).trim(), expectedHex)) {
      logRewardVerification(
        userRow.id,
        null,
        'ssv_ad_provider',
        'FLAGGED_SUSPICIOUS',
        'Forged client-side ad reward callback signature rejected'
      );
      const err = new Error('Invalid provider SSV cryptographic signature.');
      err.status = 401;
      err.code = 'INVALID_SSV_SIGNATURE';
      throw err;
    }

    return awardVerifiedReward({
      userId: userRow.id,
      ruleCode: 'VERIFIED_SPONSORED_REWARD',
      sourceRef: `ssv:${providerEventId}`,
      sourceEvent: 'Verified Educational Sponsor Brief Completion',
      idempotencyKey: `ssv:${userRow.id}:${providerEventId}`,
      verifierType: 'ssv_ad_provider',
      proof: { providerEventId, verifiedServerSide: true },
    });
  }

  /**
   * Admin-controlled economy adjustments, fraud reversals, and rule edits (all logged).
   */
  function adminUpdateRewardRule({ actorId, ruleCode, toinsAmount, dailyLimitCount, weeklyLimitCount, cooldownSeconds, isActive }) {
    const existing = db.prepare('SELECT * FROM reward_rules WHERE rule_code = ?').get(ruleCode);
    if (!existing) {
      const err = new Error('Reward rule not found.');
      err.status = 404;
      throw err;
    }
    const nextAmt = toinsAmount !== undefined ? Math.max(0, Math.round(Number(toinsAmount))) : existing.toins_amount;
    const nextDaily = dailyLimitCount !== undefined ? Math.max(1, Math.round(Number(dailyLimitCount))) : existing.daily_limit_count;
    const nextWeekly = weeklyLimitCount !== undefined ? Math.max(1, Math.round(Number(weeklyLimitCount))) : existing.weekly_limit_count;
    const nextCooldown = cooldownSeconds !== undefined ? Math.max(0, Math.round(Number(cooldownSeconds))) : existing.cooldown_seconds;
    const nextActive = isActive !== undefined ? (isActive ? 1 : 0) : existing.is_active;
    const nowIso = new Date().toISOString();

    db.prepare(`
      UPDATE reward_rules
      SET toins_amount = ?, daily_limit_count = ?, weekly_limit_count = ?, cooldown_seconds = ?, is_active = ?, updated_at = ?
      WHERE rule_code = ?
    `).run(nextAmt, nextDaily, nextWeekly, nextCooldown, nextActive, nowIso, ruleCode);

    db.prepare(`
      INSERT INTO moderation_actions (id, actor_id, actor_role, target_type, target_id, action_type, reason, metadata_json, created_at)
      VALUES (?, ?, 'compliance_admin', 'reward_rule', ?, 'UPDATE_REWARD_RULE', 'Admin updated reward parameters', ?, ?)
    `).run(
      `mod_${randomBytes(6).toString('hex')}`,
      actorId,
      ruleCode,
      JSON.stringify({ toinsAmount: nextAmt, dailyLimitCount: nextDaily, weeklyLimitCount: nextWeekly }),
      nowIso
    );

    return db.prepare('SELECT * FROM reward_rules WHERE rule_code = ?').get(ruleCode);
  }

  function adminUpdateEconomyConfig({ actorId, dailyEarnCap, weeklyEarnCap, maxWalletBalance, promoMultiplier, promoCampaignName }) {
    const curr = getEconomyConfig();
    const nowIso = new Date().toISOString();
    const nextDaily = dailyEarnCap !== undefined ? Math.max(10, Number(dailyEarnCap)) : curr.dailyEarnCap;
    const nextWeekly = weeklyEarnCap !== undefined ? Math.max(20, Number(weeklyEarnCap)) : curr.weeklyEarnCap;
    const nextMax = maxWalletBalance !== undefined ? Math.max(500, Number(maxWalletBalance)) : curr.maxWalletBalance;
    const nextMult = promoMultiplier !== undefined ? Math.max(0.5, Math.min(5, Number(promoMultiplier))) : curr.promoMultiplier;
    const nextName = promoCampaignName !== undefined ? String(promoCampaignName).trim().slice(0, 80) : curr.promoCampaignName;

    db.prepare(`
      UPDATE toins_economy_config
      SET daily_earn_cap = ?, weekly_earn_cap = ?, max_wallet_balance = ?, promo_multiplier = ?, promo_campaign_name = ?, updated_at = ?
      WHERE config_key = 'global'
    `).run(nextDaily, nextWeekly, nextMax, nextMult, nextName, nowIso);

    db.prepare(`
      INSERT INTO moderation_actions (id, actor_id, actor_role, target_type, target_id, action_type, reason, metadata_json, created_at)
      VALUES (?, ?, 'compliance_admin', 'economy_config', 'global', 'UPDATE_ECONOMY_LIMITS', 'Updated anti-inflation economy caps', ?, ?)
    `).run(
      `mod_${randomBytes(6).toString('hex')}`,
      actorId,
      JSON.stringify({ dailyEarnCap: nextDaily, weeklyEarnCap: nextWeekly, promoMultiplier: nextMult }),
      nowIso
    );

    return getEconomyConfig();
  }

  function adminAdjustOrReverseToins({ actorId, targetUserId, amount, direction, reason, reverseTxId = null }) {
    const cleanReason = String(reason || '').trim();
    if (!cleanReason) {
      const err = new Error('An explicit audit reason is required for administrative Toins adjustments.');
      err.status = 400;
      throw err;
    }

    return runInImmediateTx(() => {
      const userExists = db.prepare('SELECT id FROM users WHERE id = ?').get(targetUserId);
      if (!userExists) {
        const err = new Error('Target user not found.');
        err.status = 404;
        throw err;
      }

      const ledger = computeLedgerBalance(targetUserId);
      let finalAmount = Math.abs(Math.round(Number(amount) || 0));
      let finalDir = direction === -1 ? -1 : 1;
      let txType = 'ADJUSTMENT';

      if (reverseTxId) {
        const orig = db
          .prepare('SELECT * FROM toins_transactions WHERE id = ? AND user_id = ?')
          .get(reverseTxId, targetUserId);
        if (!orig || orig.status === 'REVERSED') {
          const err = new Error('Original transaction not found or already reversed.');
          err.status = 409;
          throw err;
        }
        finalAmount = orig.amount;
        finalDir = orig.direction === 1 ? -1 : 1;
        txType = 'REVERSAL';
      }

      if (finalAmount <= 0) {
        const err = new Error('Adjustment amount must be greater than 0 Ƭ.');
        err.status = 400;
        throw err;
      }

      // Clamp negative reversal/debit to available balance so ledger never goes < 0
      if (finalDir === -1 && finalAmount > ledger.availableBalance) {
        finalAmount = ledger.availableBalance;
      }

      const balanceAfter = ledger.availableBalance + finalAmount * finalDir;
      const txId = `tx_adm_${randomBytes(6).toString('hex')}`;
      const nowIso = new Date().toISOString();

      if (finalAmount > 0) {
        db.prepare(`
          INSERT INTO toins_transactions (
            id, user_id, tx_type, category, amount, direction, balance_after,
            source_event, source_ref, status, idempotency_key, audit_json, created_at
          ) VALUES (?, ?, ?, 'admin_adjustment', ?, ?, ?, ?, ?, 'COMPLETED', ?, ?, ?)
        `).run(
          txId,
          targetUserId,
          txType,
          finalAmount,
          finalDir,
          balanceAfter,
          cleanReason,
          reverseTxId || 'admin_manual',
          `adm:${txId}`,
          JSON.stringify({ actorId, reason: cleanReason }),
          nowIso
        );
      }

      if (reverseTxId) {
        db.prepare(
          "UPDATE toins_transactions SET status = 'REVERSED', reversed_by_tx_id = ? WHERE id = ?"
        ).run(txId, reverseTxId);
      }

      syncWalletProjection(targetUserId);

      db.prepare(`
        INSERT INTO moderation_actions (id, actor_id, actor_role, target_type, target_id, action_type, reason, metadata_json, created_at)
        VALUES (?, ?, 'compliance_admin', 'toins_wallet', ?, ?, ?, ?, ?)
      `).run(
        `mod_${randomBytes(6).toString('hex')}`,
        actorId,
        targetUserId,
        txType,
        cleanReason,
        JSON.stringify({ amount: finalAmount, direction: finalDir, reverseTxId }),
        nowIso
      );

      if (engine) {
        engine.writeAuditLog({
          userReference: targetUserId,
          eventType: `TOINS_ADMIN_${txType}`,
          eventStatus: 'COMPLETED',
          actorRole: 'compliance_admin',
          metadata: { amount: finalAmount, direction: finalDir, reason: cleanReason },
        });
      }

      return syncWalletProjection(targetUserId);
    });
  }

  return {
    runInImmediateTx,
    computeLedgerBalance,
    syncWalletProjection,
    getEconomyConfig,
    evaluateAdvertisingEligibility,
    getWalletDashboard,
    listTransactions,
    awardVerifiedReward,
    verifySponsoredRewardCallback,
    adminUpdateRewardRule,
    adminUpdateEconomyConfig,
    adminAdjustOrReverseToins,
  };
}
