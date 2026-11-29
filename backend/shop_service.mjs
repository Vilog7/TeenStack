import { createHmac, randomBytes } from 'node:crypto';
import {
  constantTimeHexEquals,
  generateOpaqueToken,
  hashToken,
} from './security.mjs';

function safeJsonParse(raw, fallback) {
  try {
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function maskEmail(email) {
  const clean = String(email || '').trim();
  const [local, domain] = clean.split('@');
  if (!local || !domain) return '';
  return `${local.slice(0, 2)}•••@${domain}`;
}

/**
 * MODULE C: TEENSTACK SHOP (DIGITAL TOINS VAULT + GUARDIAN-APPROVED INR MARKETPLACE)
 * - Strictly separates DIGITAL (Toins Ƭ) and PHYSICAL (INR ₹) catalogs & fulfillment.
 * - Atomic Toins deduction + `digital_inventory` ownership + exclusive slot `equipped_cosmetics`.
 * - Minor protection (ages 13–17): physical orders require cryptographic guardian approval before checkout!
 * - Server-side HMAC-SHA256 payment webhook verification (never marks orders paid from client callbacks).
 */
export function createShopService({
  db,
  env = process.env,
  cryptoCtx,
  services,
  toinsService,
  engine,
  createNotification,
}) {
  const paymentWebhookSecret =
    env.PAYMENT_WEBHOOK_SECRET ||
    (env.NODE_ENV === 'production' ? '' : 'whsec_teenstack_payments_hmac_2026');

  function getUserEquippedCosmetics(userId) {
    if (!userId) return {};
    const rows = db
      .prepare(
        `SELECT ec.cosmetic_slot, ec.product_id, ec.equipped_at, p.name, p.image_url, da.preview_theme_json, da.rarity
         FROM equipped_cosmetics ec
         JOIN shop_products p ON p.id = ec.product_id
         JOIN digital_product_assets da ON da.product_id = p.id
         WHERE ec.user_id = ?`
      )
      .all(userId);

    const out = {};
    for (const r of rows) {
      out[r.cosmetic_slot] = {
        productId: r.product_id,
        name: r.name,
        imageUrl: r.image_url,
        rarity: r.rarity,
        previewTheme: safeJsonParse(r.preview_theme_json, {}),
        equippedAt: r.equipped_at,
      };
    }
    return out;
  }

  function formatProductRow(row, ownedSet = new Set(), equippedProductIds = new Set()) {
    if (row.product_kind === 'DIGITAL') {
      const asset = db
        .prepare('SELECT * FROM digital_product_assets WHERE product_id = ?')
        .get(row.id);
      return {
        id: row.id,
        categoryId: row.category_id,
        productKind: 'DIGITAL',
        slug: row.slug,
        name: row.name,
        description: row.description,
        imageUrl: row.image_url,
        toinsPrice: row.toins_price,
        formattedPrice: `${Number(row.toins_price || 0).toLocaleString('en-IN')} Ƭ`,
        brand: row.brand,
        compatibilityInfo: row.compatibility_info,
        availabilityStatus: row.availability_status,
        expiresAt: row.expires_at || null,
        featured: Boolean(row.featured),
        purchasesCount: row.purchases_count || 0,
        cosmeticSlot: asset?.cosmetic_slot || 'profile_frame',
        rarity: asset?.rarity || 'EPIC',
        previewTheme: safeJsonParse(asset?.preview_theme_json, {}),
        ownedByMe: ownedSet.has(row.id),
        equippedByMe: equippedProductIds.has(row.id),
      };
    }

    const inv = db
      .prepare('SELECT * FROM physical_inventory WHERE product_id = ?')
      .get(row.id);
    const stockQty = Number(inv?.stock_qty ?? 0);
    const reservedQty = Number(inv?.reserved_qty ?? 0);
    const availableStock = Math.max(0, stockQty - reservedQty);

    return {
      id: row.id,
      categoryId: row.category_id,
      productKind: 'PHYSICAL',
      slug: row.slug,
      name: row.name,
      description: row.description,
      imageUrl: row.image_url,
      inrPrice: row.inr_price,
      formattedPrice: `₹${Number(row.inr_price || 0).toLocaleString('en-IN')}`,
      brand: row.brand,
      sellerName: row.seller_name,
      specs: safeJsonParse(row.specs_json, {}),
      deliveryEstimate: row.delivery_estimate,
      returnPolicy: row.return_policy,
      warrantyInfo: row.warranty_info,
      availabilityStatus: availableStock <= 0 ? 'OUT_OF_STOCK' : row.availability_status,
      stockQty,
      availableStock,
      sku: inv?.sku || row.slug.toUpperCase(),
      featured: Boolean(row.featured),
      purchasesCount: row.purchases_count || 0,
    };
  }

  function listCatalog(viewerId, { kind = '', categoryId = '', q = '' } = {}) {
    const ownedSet = new Set();
    const equippedProductIds = new Set();

    if (viewerId) {
      for (const r of db.prepare('SELECT product_id FROM digital_inventory WHERE user_id = ?').all(viewerId)) {
        ownedSet.add(r.product_id);
      }
      for (const e of db.prepare('SELECT product_id FROM equipped_cosmetics WHERE user_id = ?').all(viewerId)) {
        equippedProductIds.add(e.product_id);
      }
    }

    const categories = db
      .prepare('SELECT * FROM shop_categories ORDER BY sort_order ASC')
      .all()
      .map((c) => ({
        id: c.id,
        slug: c.slug,
        name: c.name,
        productKind: c.product_kind,
        description: c.description,
      }));

    const rows = db
      .prepare(
        "SELECT * FROM shop_products WHERE availability_status != 'ARCHIVED' ORDER BY featured DESC, datetime(created_at) DESC"
      )
      .all()
      .filter((r) => {
        if (kind && r.product_kind !== kind.toUpperCase()) return false;
        if (categoryId && categoryId !== 'all' && r.category_id !== categoryId) return false;
        if (q) {
          const needle = String(q).trim().toLowerCase();
          const hay = `${r.name} ${r.description} ${r.brand}`.toLowerCase();
          if (!hay.includes(needle)) return false;
        }
        return true;
      });

    const formatted = rows.map((r) => formatProductRow(r, ownedSet, equippedProductIds));
    const ledger = viewerId
      ? toinsService.computeLedgerBalance(viewerId)
      : { availableBalance: 0 };

    return {
      categories,
      products: formatted,
      digitalProducts: formatted.filter((p) => p.productKind === 'DIGITAL'),
      physicalProducts: formatted.filter((p) => p.productKind === 'PHYSICAL'),
      availableToins: ledger.availableBalance,
      equippedCosmetics: getUserEquippedCosmetics(viewerId),
    };
  }

  /**
   * Section 5.2: Atomic Digital Toins Purchase
   * 1. Validate product -> 2. Verify available Toins -> 3. Deduct exact amount ->
   * 4. Create ledger DEBIT tx -> 5. Grant `digital_inventory` -> 6. Confirm ownership -> 7. Notify!
   */
  function purchaseDigitalWithToins({ user, productId, idempotencyKey = '' }) {
    if (!productId) {
      const err = new Error('Digital product ID is required.');
      err.status = 400;
      throw err;
    }

    const finalIdem =
      String(idempotencyKey || '').trim() || `dig_buy:${user.id}:${productId}`;

    return toinsService.runInImmediateTx(() => {
      // Idempotent replay check
      const existingTx = db
        .prepare('SELECT * FROM toins_transactions WHERE idempotency_key = ? AND user_id = ?')
        .get(finalIdem, user.id);
      if (existingTx) {
        const inv = db
          .prepare('SELECT * FROM digital_inventory WHERE user_id = ? AND product_id = ?')
          .get(user.id, productId);
        const collection = getDigitalInventory(user.id);
        return {
          purchased: true,
          idempotentReplay: true,
          transactionId: existingTx.id,
          inventoryId: inv?.id || null,
          balanceAfter: existingTx.balance_after,
          newBalance: existingTx.balance_after,
          collection,
          inventory: collection,
        };
      }

      const prod = db.prepare('SELECT * FROM shop_products WHERE id = ?').get(productId);
      if (!prod || prod.product_kind !== 'DIGITAL') {
        const err = new Error('Digital product not found.');
        err.status = 404;
        throw err;
      }
      if (prod.availability_status !== 'AVAILABLE' && prod.availability_status !== 'LIMITED') {
        const err = new Error('This digital item is currently unavailable.');
        err.status = 409;
        err.code = 'PRODUCT_UNAVAILABLE';
        throw err;
      }
      if (prod.expires_at && new Date(prod.expires_at).getTime() <= Date.now()) {
        const err = new Error('This seasonal digital collectible has expired.');
        err.status = 410;
        err.code = 'PRODUCT_EXPIRED';
        throw err;
      }

      const alreadyOwned = db
        .prepare('SELECT id FROM digital_inventory WHERE user_id = ? AND product_id = ?')
        .get(user.id, prod.id);
      if (alreadyOwned) {
        const err = new Error('You already own this digital item in My Collection.');
        err.status = 409;
        err.code = 'DIGITAL_ITEM_ALREADY_OWNED';
        throw err;
      }

      const wallet = toinsService.syncWalletProjection(user.id);
      if (wallet.wallet_status === 'FROZEN') {
        const err = new Error('Toins wallet is frozen pending moderation review.');
        err.status = 403;
        err.code = 'WALLET_FROZEN';
        throw err;
      }

      const price = Number(prod.toins_price);
      const ledger = toinsService.computeLedgerBalance(user.id);
      if (ledger.availableBalance < price) {
        const err = new Error(
          `Insufficient Toins: ${prod.name} costs ${price} Ƭ, but you have ${ledger.availableBalance} Ƭ.`
        );
        err.status = 402;
        err.code = 'INSUFFICIENT_TOINS';
        throw err;
      }

      const nowIso = new Date().toISOString();
      const txId = `tx_buy_${randomBytes(8).toString('hex')}`;
      const invId = `dinv_${randomBytes(6).toString('hex')}`;
      const balanceAfter = ledger.availableBalance - price;

      db.prepare(`
        INSERT INTO toins_transactions (
          id, user_id, tx_type, category, amount, direction, balance_after,
          source_event, source_ref, status, idempotency_key, audit_json, created_at
        ) VALUES (?, ?, 'DEBIT', 'marketplace_purchase', ?, -1, ?, ?, ?, 'COMPLETED', ?, ?, ?)
      `).run(
        txId,
        user.id,
        price,
        balanceAfter,
        `Redeemed Digital Item: ${prod.name}`,
        prod.id,
        finalIdem,
        JSON.stringify({ productId: prod.id, slug: prod.slug, toinsPrice: price }),
        nowIso
      );

      db.prepare(`
        INSERT INTO digital_inventory (id, user_id, product_id, transaction_id, acquired_at, expires_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(invId, user.id, prod.id, txId, nowIso, prod.expires_at || null);

      db.prepare('UPDATE shop_products SET purchases_count = purchases_count + 1 WHERE id = ?').run(
        prod.id
      );

      toinsService.syncWalletProjection(user.id);

      if (createNotification) {
        createNotification({
          userId: user.id,
          type: 'shop_digital',
          title: `Unlocked ${prod.name}!`,
          detail: `Redeemed for ${price} Ƭ — open My Collection to equip it.`,
          targetRoute: 'shop',
        });
      }

      const collection = getDigitalInventory(user.id);
      return {
        purchased: true,
        idempotentReplay: false,
        transactionId: txId,
        inventoryId: invId,
        productName: prod.name,
        toinsSpent: price,
        balanceAfter,
        newBalance: balanceAfter,
        collection,
        inventory: collection,
      };
    });
  }

  function getDigitalInventory(userId) {
    const equippedBySlot = getUserEquippedCosmetics(userId);
    const equippedIds = new Set(Object.values(equippedBySlot).map((x) => x.productId));

    const items = db
      .prepare(
        `SELECT di.*, p.name, p.slug, p.description, p.image_url, p.toins_price,
                da.cosmetic_slot, da.preview_theme_json, da.rarity
         FROM digital_inventory di
         JOIN shop_products p ON p.id = di.product_id
         JOIN digital_product_assets da ON da.product_id = p.id
         WHERE di.user_id = ?
         ORDER BY datetime(di.acquired_at) DESC`
      )
      .all(userId)
      .map((r) => ({
        inventoryId: r.id,
        productId: r.product_id,
        name: r.name,
        slug: r.slug,
        description: r.description,
        imageUrl: r.image_url,
        toinsPrice: r.toins_price,
        cosmeticSlot: r.cosmetic_slot,
        rarity: r.rarity,
        previewTheme: safeJsonParse(r.preview_theme_json, {}),
        equipped: equippedIds.has(r.product_id),
        acquiredAt: r.acquired_at,
        expiresAt: r.expires_at || null,
      }));

    return {
      items,
      equippedBySlot,
    };
  }

  /**
   * Section 5.3: Equip / Unequip Compatible Cosmetics
   * Strictly enforces ONE active item per cosmetic_slot while keeping ownership separate.
   */
  function equipOrUnequipCosmetic({ userId, productId, slot = '', equip = true }) {
    if (!equip) {
      const targetSlot =
        slot ||
        db
          .prepare('SELECT cosmetic_slot FROM digital_product_assets WHERE product_id = ?')
          .get(productId)?.cosmetic_slot;
      if (targetSlot) {
        db.prepare('DELETE FROM equipped_cosmetics WHERE user_id = ? AND cosmetic_slot = ?').run(
          userId,
          targetSlot
        );
      }
      return getDigitalInventory(userId);
    }

    const owned = db
      .prepare(
        `SELECT di.*, da.cosmetic_slot
         FROM digital_inventory di
         JOIN digital_product_assets da ON da.product_id = di.product_id
         WHERE di.user_id = ? AND di.product_id = ?`
      )
      .get(userId, productId);

    if (!owned) {
      const err = new Error('You must own this digital cosmetic in My Collection before equipping it.');
      err.status = 403;
      err.code = 'COSMETIC_NOT_OWNED';
      throw err;
    }

    if (owned.expires_at && new Date(owned.expires_at).getTime() <= Date.now()) {
      const err = new Error('This limited cosmetic has expired and can no longer be equipped.');
      err.status = 410;
      throw err;
    }

    const nowIso = new Date().toISOString();
    db.prepare(`
      INSERT INTO equipped_cosmetics (user_id, cosmetic_slot, product_id, equipped_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(user_id, cosmetic_slot) DO UPDATE SET
        product_id = excluded.product_id,
        equipped_at = excluded.equipped_at
    `).run(userId, owned.cosmetic_slot, productId, nowIso);

    return getDigitalInventory(userId);
  }

  /**
   * Section 5.5: Physical Product Guardian-Approved Checkout Flow
   * - Priced strictly in INR (₹); never exchanges Toins for cash.
   * - Minors (`VERIFIED_13_17`) enter `AWAITING_GUARDIAN_APPROVAL` and cannot create a payment session
   *   until a verified guardian approves via single-use cryptographic token.
   */
  function createPhysicalOrder({
    userRow,
    items, // [{ productId, quantity }]
    shippingAddress,
    guardianEmail = '',
    idempotencyKey = '',
  }) {
    if (!Array.isArray(items) || items.length === 0) {
      const err = new Error('At least one physical product is required to initiate an order.');
      err.status = 400;
      throw err;
    }
    const cleanAddr = String(shippingAddress || '').trim();
    if (cleanAddr.length < 10) {
      const err = new Error('Please enter a complete delivery address (min 10 characters).');
      err.status = 400;
      throw err;
    }

    const finalIdem =
      String(idempotencyKey || '').trim() || `ord:${userRow.id}:${randomBytes(8).toString('hex')}`;

    return toinsService.runInImmediateTx(() => {
      const existingOrder = db
        .prepare('SELECT * FROM orders WHERE idempotency_key = ? AND user_id = ?')
        .get(finalIdem, userRow.id);
      if (existingOrder) {
        return formatOrderBundle(existingOrder);
      }

      let subtotalInr = 0;
      const validatedLines = [];

      for (const reqItem of items) {
        const qty = Math.max(1, Math.min(5, Math.round(Number(reqItem.quantity) || 1)));
        const prod = db
          .prepare('SELECT * FROM shop_products WHERE id = ?')
          .get(reqItem.productId);
        if (!prod || prod.product_kind !== 'PHYSICAL' || prod.availability_status === 'ARCHIVED') {
          const err = new Error('One or more selected physical products are unavailable.');
          err.status = 404;
          throw err;
        }

        const inv = db
          .prepare('SELECT * FROM physical_inventory WHERE product_id = ?')
          .get(prod.id);
        const avail = Math.max(0, Number(inv?.stock_qty ?? 0) - Number(inv?.reserved_qty ?? 0));
        if (avail < qty) {
          const err = new Error(
            `Insufficient stock for "${prod.name}" (${avail} remaining in inventory).`
          );
          err.status = 409;
          err.code = 'INSUFFICIENT_PHYSICAL_STOCK';
          throw err;
        }

        const unitPrice = Number(prod.inr_price);
        const lineTotal = unitPrice * qty;
        subtotalInr += lineTotal;
        validatedLines.push({ prod, qty, unitPrice, lineTotal });
      }

      const shippingInr = subtotalInr >= 1999 ? 0 : 99;
      const totalInr = subtotalInr + shippingInr;
      const isAdult = userRow.verified_age_band === 'VERIFIED_18_PLUS';
      const requiresGuardian = !isAdult;

      // Resolve guardian contact for minor students
      let resolvedGuardianEmail = String(guardianEmail || '').trim();
      if (requiresGuardian && !resolvedGuardianEmail) {
        const pv = db
          .prepare(
            'SELECT parent_email FROM parent_verifications WHERE student_id = ? ORDER BY datetime(created_at) DESC LIMIT 1'
          )
          .get(userRow.id);
        if (pv?.parent_email && cryptoCtx) {
          resolvedGuardianEmail = cryptoCtx.decryptPII(pv.parent_email);
        }
      }
      if (requiresGuardian && (!resolvedGuardianEmail || !resolvedGuardianEmail.includes('@'))) {
        const err = new Error(
          'Guardian email address is required to request parental checkout approval for students under 18.'
        );
        err.status = 400;
        err.code = 'GUARDIAN_EMAIL_REQUIRED';
        throw err;
      }

      // Reserve inventory atomically
      const nowIso = new Date().toISOString();
      for (const line of validatedLines) {
        db.prepare(
          'UPDATE physical_inventory SET reserved_qty = reserved_qty + ?, updated_at = ? WHERE product_id = ?'
        ).run(line.qty, nowIso, line.prod.id);
      }

      const orderId = `ord_${randomBytes(6).toString('hex')}`;
      const rawGuardianToken = requiresGuardian ? generateOpaqueToken(24) : null;
      const guardianTokenHash = rawGuardianToken ? hashToken(rawGuardianToken) : null;
      const checkoutSessionId = requiresGuardian
        ? null
        : `chk_${randomBytes(10).toString('hex')}`;
      const orderStatus = requiresGuardian
        ? 'AWAITING_GUARDIAN_APPROVAL'
        : 'APPROVED_AWAITING_PAYMENT';

      const encAddress = cryptoCtx ? cryptoCtx.encryptPII(cleanAddr) : cleanAddr;

      db.prepare(`
        INSERT INTO orders (
          id, user_id, order_status, subtotal_inr, shipping_inr, total_inr,
          requires_guardian_approval, guardian_approval_token_hash, guardian_approved_at,
          guardian_email_masked, shipping_address_enc, checkout_session_id, idempotency_key, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?)
      `).run(
        orderId,
        userRow.id,
        orderStatus,
        subtotalInr,
        shippingInr,
        totalInr,
        requiresGuardian ? 1 : 0,
        guardianTokenHash,
        maskEmail(resolvedGuardianEmail),
        encAddress,
        checkoutSessionId,
        finalIdem,
        nowIso,
        nowIso
      );

      for (const line of validatedLines) {
        db.prepare(`
          INSERT INTO order_items (id, order_id, product_id, product_title, quantity, unit_price_inr, line_total_inr)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(
          `oit_${randomBytes(5).toString('hex')}`,
          orderId,
          line.prod.id,
          line.prod.name,
          line.qty,
          line.unitPrice,
          line.lineTotal
        );
      }

      if (!requiresGuardian) {
        db.prepare(`
          INSERT INTO payment_records (id, order_id, provider_name, provider_payment_ref, amount_inr, payment_status, webhook_signature_verified, created_at)
          VALUES (?, ?, 'razorpay_teenstack_verified', ?, ?, 'PENDING', 0, ?)
        `).run(`pay_${randomBytes(6).toString('hex')}`, orderId, checkoutSessionId, totalInr, nowIso);
      }

      if (engine) {
        engine.writeAuditLog({
          userReference: userRow.id,
          eventType: 'PHYSICAL_ORDER_INITIATED',
          eventStatus: orderStatus,
          actorRole: 'student',
          metadata: { orderId, totalInr, requiresGuardian },
        });
      }

      const savedOrder = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
      return {
        ...formatOrderBundle(savedOrder),
        devGuardianApprovalToken:
          requiresGuardian && env.NODE_ENV !== 'production' ? rawGuardianToken : undefined,
      };
    });
  }

  function processGuardianOrderDecision({ guardianToken, decision }) {
    const tokenHash = hashToken(guardianToken);
    if (!tokenHash) {
      const err = new Error('Valid guardian checkout approval token is required.');
      err.status = 400;
      throw err;
    }

    return toinsService.runInImmediateTx(() => {
      const ord = db
        .prepare('SELECT * FROM orders WHERE guardian_approval_token_hash = ?')
        .get(tokenHash);
      if (!ord) {
        const err = new Error('Guardian approval link is invalid or has already been used.');
        err.status = 410;
        err.code = 'GUARDIAN_TOKEN_INVALID';
        throw err;
      }
      if (ord.order_status !== 'AWAITING_GUARDIAN_APPROVAL') {
        const err = new Error(`Order is already in state ${ord.order_status}.`);
        err.status = 409;
        throw err;
      }

      const nowIso = new Date().toISOString();
      if (String(decision || '').toUpperCase() === 'REJECT') {
        // Release reserved inventory back to stock
        const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(ord.id);
        for (const it of items) {
          db.prepare(
            'UPDATE physical_inventory SET reserved_qty = MAX(0, reserved_qty - ?), updated_at = ? WHERE product_id = ?'
          ).run(it.quantity, nowIso, it.product_id);
        }
        db.prepare(`
          UPDATE orders
          SET order_status = 'GUARDIAN_REJECTED', guardian_approval_token_hash = NULL, updated_at = ?
          WHERE id = ?
        `).run(nowIso, ord.id);

        return formatOrderBundle(db.prepare('SELECT * FROM orders WHERE id = ?').get(ord.id));
      }

      const checkoutSessionId = `chk_${randomBytes(10).toString('hex')}`;
      db.prepare(`
        UPDATE orders
        SET order_status = 'APPROVED_AWAITING_PAYMENT',
            guardian_approved_at = ?,
            guardian_approval_token_hash = NULL,
            checkout_session_id = ?,
            updated_at = ?
        WHERE id = ?
      `).run(nowIso, checkoutSessionId, nowIso, ord.id);

      db.prepare(`
        INSERT INTO payment_records (id, order_id, provider_name, provider_payment_ref, amount_inr, payment_status, webhook_signature_verified, created_at)
        VALUES (?, ?, 'razorpay_teenstack_verified', ?, ?, 'PENDING', 0, ?)
      `).run(
        `pay_${randomBytes(6).toString('hex')}`,
        ord.id,
        checkoutSessionId,
        ord.total_inr,
        nowIso
      );

      if (engine) {
        engine.writeAuditLog({
          userReference: ord.user_id,
          eventType: 'GUARDIAN_APPROVED_PHYSICAL_CHECKOUT',
          eventStatus: 'APPROVED_AWAITING_PAYMENT',
          actorRole: 'parent',
          metadata: { orderId: ord.id, totalInr: ord.total_inr },
        });
      }

      return formatOrderBundle(db.prepare('SELECT * FROM orders WHERE id = ?').get(ord.id));
    });
  }

  /**
   * Section 5.5: Server-Side Payment Provider Webhook Verification
   * NEVER stores card/CVV/UPI credentials; NEVER marks an order paid from a frontend message.
   */
  function handlePaymentProviderWebhook({
    rawBodyBuffer,
    signatureHeader,
    timestampHeader,
    eventIdHeader = '',
  }) {
    if (!paymentWebhookSecret) {
      const err = new Error('Payment webhook secret is not configured.');
      err.status = 503;
      throw err;
    }

    const tsNum = Number(timestampHeader);
    if (!signatureHeader || !Number.isFinite(tsNum) || Math.abs(Date.now() - tsNum) > 5 * 60_000) {
      const err = new Error('Invalid or expired payment webhook timestamp/signature.');
      err.status = 401;
      err.code = 'INVALID_PAYMENT_WEBHOOK';
      throw err;
    }

    const rawText = rawBodyBuffer.toString('utf8');
    const expectedSig = createHmac('sha256', paymentWebhookSecret)
      .update(`${tsNum}.${rawText}`)
      .digest('hex');

    if (!constantTimeHexEquals(String(signatureHeader).trim(), expectedSig)) {
      const err = new Error('Payment webhook HMAC signature verification failed.');
      err.status = 401;
      err.code = 'INVALID_PAYMENT_WEBHOOK_SIGNATURE';
      throw err;
    }

    const nonceKey = `paywh:${eventIdHeader || signatureHeader}:${tsNum}`;
    const seen = db
      .prepare('SELECT nonce_key FROM webhook_replay_nonces WHERE nonce_key = ?')
      .get(nonceKey);
    if (seen) {
      const err = new Error('Duplicate payment webhook replay rejected.');
      err.status = 409;
      err.code = 'WEBHOOK_REPLAY_REJECTED';
      throw err;
    }

    let payload;
    try {
      payload = JSON.parse(rawText);
    } catch {
      const err = new Error('Malformed payment webhook JSON.');
      err.status = 400;
      throw err;
    }

    return toinsService.runInImmediateTx(() => {
      db.prepare('INSERT INTO webhook_replay_nonces (nonce_key, received_at) VALUES (?, ?)').run(
        nonceKey,
        Date.now()
      );

      const { event, orderId, providerPaymentRef, amountInr } = payload;
      const ord = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
      if (!ord) {
        const err = new Error('Order not found for payment webhook.');
        err.status = 404;
        throw err;
      }

      const nowIso = new Date().toISOString();

      if (event === 'payment.failed') {
        db.prepare(`
          INSERT INTO payment_records (id, order_id, provider_name, provider_payment_ref, amount_inr, payment_status, webhook_signature_verified, verified_at, created_at)
          VALUES (?, ?, 'razorpay_teenstack_verified', ?, ?, 'FAILED', 1, ?, ?)
          ON CONFLICT(provider_payment_ref) DO UPDATE SET payment_status = 'FAILED', webhook_signature_verified = 1, verified_at = excluded.verified_at
        `).run(
          `pay_${randomBytes(6).toString('hex')}`,
          ord.id,
          providerPaymentRef || `fail_${randomBytes(5).toString('hex')}`,
          Number(amountInr || ord.total_inr),
          nowIso,
          nowIso
        );
        return { received: true, orderStatus: ord.order_status, paymentStatus: 'FAILED' };
      }

      if (event === 'payment.captured') {
        if (ord.order_status !== 'APPROVED_AWAITING_PAYMENT') {
          const err = new Error(
            `Cannot confirm payment for order in status ${ord.order_status} (guardian approval may still be pending).`
          );
          err.status = 409;
          err.code = 'ORDER_NOT_AUTHORIZED_FOR_PAYMENT';
          throw err;
        }
        if (Number(amountInr) !== Number(ord.total_inr)) {
          const err = new Error('Captured INR amount does not match authorized order total.');
          err.status = 422;
          err.code = 'PAYMENT_AMOUNT_MISMATCH';
          throw err;
        }

        // Deduct physical stock & release reservation
        const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(ord.id);
        for (const it of items) {
          const inv = db
            .prepare('SELECT * FROM physical_inventory WHERE product_id = ?')
            .get(it.product_id);
          if (!inv || inv.stock_qty < it.quantity) {
            const err = new Error(`Inventory depleted for ${it.product_title}.`);
            err.status = 409;
            throw err;
          }
          const nextStock = inv.stock_qty - it.quantity;
          const nextReserved = Math.max(0, inv.reserved_qty - it.quantity);
          db.prepare(
            'UPDATE physical_inventory SET stock_qty = ?, reserved_qty = ?, updated_at = ? WHERE product_id = ?'
          ).run(nextStock, nextReserved, nowIso, it.product_id);

          db.prepare(
            'UPDATE shop_products SET purchases_count = purchases_count + ?, availability_status = ? WHERE id = ?'
          ).run(it.quantity, nextStock === 0 ? 'OUT_OF_STOCK' : 'AVAILABLE', it.product_id);
        }

        db.prepare(`
          INSERT INTO payment_records (id, order_id, provider_name, provider_payment_ref, amount_inr, payment_status, webhook_signature_verified, verified_at, created_at)
          VALUES (?, ?, 'razorpay_teenstack_verified', ?, ?, 'CAPTURED_WEBHOOK_VERIFIED', 1, ?, ?)
          ON CONFLICT(provider_payment_ref) DO UPDATE SET
            payment_status = 'CAPTURED_WEBHOOK_VERIFIED',
            webhook_signature_verified = 1,
            verified_at = excluded.verified_at
        `).run(
          `pay_${randomBytes(6).toString('hex')}`,
          ord.id,
          providerPaymentRef || `payref_${randomBytes(6).toString('hex')}`,
          ord.total_inr,
          nowIso,
          nowIso
        );

        db.prepare("UPDATE orders SET order_status = 'PAID_CONFIRMED', updated_at = ? WHERE id = ?").run(
          nowIso,
          ord.id
        );

        const trackingNum = `TSIN${Date.now().toString().slice(-8)}`;
        const estDate = new Date(Date.now() + 4 * 86_400_000).toISOString().slice(0, 10);
        const timeline = [
          { step: 'Order Confirmed & Payment Verified', time: nowIso, done: true },
          { step: 'Packing at Verified Partner Warehouse', time: nowIso, done: true },
          { step: `Estimated Delivery (${estDate})`, time: estDate, done: false },
        ];

        db.prepare(`
          INSERT INTO shipment_records (id, order_id, carrier_name, tracking_number, shipment_status, estimated_delivery, timeline_json, updated_at)
          VALUES (?, ?, 'BlueDart Student Express', ?, 'PREPARING', ?, ?, ?)
          ON CONFLICT(order_id) DO NOTHING
        `).run(`shp_${randomBytes(5).toString('hex')}`, ord.id, trackingNum, estDate, JSON.stringify(timeline), nowIso);

        if (createNotification) {
          createNotification({
            userId: ord.user_id,
            type: 'shop_order',
            title: `Order Confirmed (${ord.id})`,
            detail: `Payment verified — Tracking #${trackingNum} (${estDate})`,
            targetRoute: 'shop',
          });
        }

        return formatOrderBundle(db.prepare('SELECT * FROM orders WHERE id = ?').get(ord.id));
      }

      return { received: true };
    });
  }

  /**
   * Non-production Sandbox Payment Simulator (strictly disabled in NODE_ENV=production!)
   * Generates a real HMAC-SHA256 signed webhook call internally so local UI users can test
   * both captured and failed payment webhooks end-to-end.
   */
  function simulateSandboxWebhookForOrder({ orderId, outcome = 'payment.captured' }) {
    if (env.NODE_ENV === 'production') {
      const err = new Error('Payment sandbox simulation is disabled in production.');
      err.status = 403;
      throw err;
    }
    const ord = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    if (!ord) {
      const err = new Error('Order not found.');
      err.status = 404;
      throw err;
    }
    const ts = Date.now();
    const bodyObj = {
      event: outcome,
      orderId: ord.id,
      providerPaymentRef: `rzp_sbx_${randomBytes(6).toString('hex')}`,
      amountInr: ord.total_inr,
    };
    const rawBuf = Buffer.from(JSON.stringify(bodyObj), 'utf8');
    const sig = createHmac('sha256', paymentWebhookSecret)
      .update(`${ts}.${rawBuf.toString('utf8')}`)
      .digest('hex');

    return handlePaymentProviderWebhook({
      rawBodyBuffer: rawBuf,
      signatureHeader: sig,
      timestampHeader: String(ts),
      eventIdHeader: `evt_sbx_${randomBytes(5).toString('hex')}`,
    });
  }

  function formatOrderBundle(ord) {
    const items = db
      .prepare('SELECT * FROM order_items WHERE order_id = ?')
      .all(ord.id)
      .map((it) => ({
        id: it.id,
        productId: it.product_id,
        productTitle: it.product_title,
        quantity: it.quantity,
        unitPriceInr: it.unit_price_inr,
        lineTotalInr: it.line_total_inr,
      }));

    const payment = db
      .prepare('SELECT * FROM payment_records WHERE order_id = ? ORDER BY datetime(created_at) DESC LIMIT 1')
      .get(ord.id);

    const shipment = db
      .prepare('SELECT * FROM shipment_records WHERE order_id = ?')
      .get(ord.id);

    return {
      id: ord.id,
      userId: ord.user_id,
      orderStatus: ord.order_status,
      subtotalInr: ord.subtotal_inr,
      shippingInr: ord.shipping_inr,
      totalInr: ord.total_inr,
      formattedTotal: `₹${Number(ord.total_inr).toLocaleString('en-IN')}`,
      requiresGuardianApproval: Boolean(ord.requires_guardian_approval),
      guardianApprovedAt: ord.guardian_approved_at || null,
      guardianEmailMasked: ord.guardian_email_masked,
      checkoutSessionId: ord.checkout_session_id || null,
      items,
      payment: payment
        ? {
            status: payment.payment_status,
            providerRef: payment.provider_payment_ref,
            webhookVerified: Boolean(payment.webhook_signature_verified),
            verifiedAt: payment.verified_at,
          }
        : null,
      shipment: shipment
        ? {
            carrierName: shipment.carrier_name,
            trackingNumber: shipment.tracking_number,
            status: shipment.shipment_status,
            estimatedDelivery: shipment.estimated_delivery,
            timeline: safeJsonParse(shipment.timeline_json, []),
          }
        : null,
      createdAt: ord.created_at,
      updatedAt: ord.updated_at,
    };
  }

  function listUserOrders(userId) {
    const rows = db
      .prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY datetime(created_at) DESC')
      .all(userId);
    return rows.map(formatOrderBundle);
  }

  function cancelOrder({ orderId, actorUser }) {
    return toinsService.runInImmediateTx(() => {
      const ord = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
      if (!ord) {
        const err = new Error('Order not found.');
        err.status = 404;
        throw err;
      }
      if (ord.user_id !== actorUser.id && actorUser.role !== 'compliance_admin') {
        const err = new Error('You can only cancel your own orders.');
        err.status = 403;
        throw err;
      }
      if (!['AWAITING_GUARDIAN_APPROVAL', 'APPROVED_AWAITING_PAYMENT'].includes(ord.order_status)) {
        const err = new Error(`Order in status ${ord.order_status} cannot be cancelled directly; request a refund instead.`);
        err.status = 409;
        throw err;
      }

      const nowIso = new Date().toISOString();
      const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(ord.id);
      for (const it of items) {
        db.prepare(
          'UPDATE physical_inventory SET reserved_qty = MAX(0, reserved_qty - ?), updated_at = ? WHERE product_id = ?'
        ).run(it.quantity, nowIso, it.product_id);
      }

      db.prepare(`
        UPDATE orders
        SET order_status = 'CANCELLED', guardian_approval_token_hash = NULL, updated_at = ?
        WHERE id = ?
      `).run(nowIso, ord.id);

      return formatOrderBundle(db.prepare('SELECT * FROM orders WHERE id = ?').get(ord.id));
    });
  }

  return {
    paymentWebhookSecret,
    getUserEquippedCosmetics,
    listCatalog,
    purchaseDigitalWithToins,
    getDigitalInventory,
    equipOrUnequipCosmetic,
    createPhysicalOrder,
    processGuardianOrderDecision,
    handlePaymentProviderWebhook,
    simulateSandboxWebhookForOrder,
    listUserOrders,
    cancelOrder,
    formatOrderBundle,
  };
}
