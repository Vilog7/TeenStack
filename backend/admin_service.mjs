import { randomBytes } from 'node:crypto';

function safeJsonParse(raw, fallback) {
  try {
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function slugify(raw, maxLen = 48) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLen);
}

/**
 * MODULE D: TEENSTACK UNIFIED ADMIN DASHBOARD & ANALYTICS SERVICE
 * Strictly RBAC-protected (`compliance_admin`). Every action writes to `moderation_actions` & `verification_audit_logs`.
 */
export function createAdminDashboardService({
  db,
  services,
  toinsService,
  shopService,
  engine,
}) {
  function logModerationAction({ actorId, targetType, targetId, actionType, reason = '', metadata = {} }) {
    db.prepare(`
      INSERT INTO moderation_actions (id, actor_id, actor_role, target_type, target_id, action_type, reason, metadata_json, created_at)
      VALUES (?, ?, 'compliance_admin', ?, ?, ?, ?, ?, ?)
    `).run(
      `mod_${randomBytes(6).toString('hex')}`,
      actorId,
      targetType,
      String(targetId),
      actionType,
      String(reason || '').slice(0, 300),
      JSON.stringify(metadata || {}),
      new Date().toISOString()
    );
  }

  // 1. ANALYTICS & PLATFORM HEALTH OVERVIEW
  function getAnalyticsOverview() {
    const dayAgoIso = new Date(Date.now() - 86_400_000).toISOString();

    const totalUsers = db.prepare('SELECT COUNT(*) AS c FROM users').get()?.c || 0;
    const dailyActiveUsers =
      db
        .prepare("SELECT COUNT(*) AS c FROM users WHERE last_active_at >= ? OR account_status = 'ACTIVE'")
        .get(dayAgoIso)?.c || 0;

    const activeCommunities =
      db.prepare('SELECT COUNT(*) AS c FROM communities WHERE is_archived = 0').get()?.c || 0;
    const communityMessagesCount =
      db.prepare('SELECT COUNT(*) AS c FROM community_messages WHERE deleted_at IS NULL').get()?.c || 0;

    const totalModules =
      db.prepare('SELECT COUNT(*) AS c FROM course_modules').get()?.c || 1;
    const activeStudents =
      db.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'student' AND account_status = 'ACTIVE'").get()?.c || 1;
    const completedProgressRows =
      db.prepare('SELECT COUNT(*) AS c FROM course_module_progress').get()?.c || 0;
    const learningCompletionRate = Math.min(
      100,
      Math.round((completedProgressRows / Math.max(1, totalModules * activeStudents)) * 100)
    );

    const toinsTotals = db
      .prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN direction = 1 AND status = 'COMPLETED' THEN amount ELSE 0 END), 0) AS issued,
           COALESCE(SUM(CASE WHEN direction = -1 AND tx_type = 'DEBIT' AND status = 'COMPLETED' THEN amount ELSE 0 END), 0) AS spent
         FROM toins_transactions`
      )
      .get();

    const popularDigital = db
      .prepare(
        "SELECT id, name, toins_price, purchases_count FROM shop_products WHERE product_kind = 'DIGITAL' ORDER BY purchases_count DESC, toins_price DESC LIMIT 5"
      )
      .all();

    const popularPhysical = db
      .prepare(
        `SELECT p.id, p.name, p.inr_price, p.purchases_count, pi.stock_qty, pi.reserved_qty
         FROM shop_products p
         LEFT JOIN physical_inventory pi ON pi.product_id = p.id
         WHERE p.product_kind = 'PHYSICAL'
         ORDER BY p.purchases_count DESC, p.inr_price DESC LIMIT 5`
      )
      .all();

    const totalOrders = db.prepare('SELECT COUNT(*) AS c FROM orders').get()?.c || 0;
    const paidOrders =
      db
        .prepare("SELECT COUNT(*) AS c FROM orders WHERE order_status IN ('PAID_CONFIRMED', 'SHIPPED', 'DELIVERED')")
        .get()?.c || 0;
    const marketplaceConversion =
      totalOrders > 0 ? Math.round((paidOrders / totalOrders) * 100) : 0;

    const fraudAlerts = db
      .prepare(
        `SELECT rv.*, u.username, u.full_name
         FROM reward_verifications rv
         LEFT JOIN users u ON u.id = rv.user_id
         WHERE rv.verdict != 'APPROVED'
         ORDER BY datetime(rv.created_at) DESC LIMIT 30`
      )
      .all();

    const openCommunityReports =
      db.prepare("SELECT COUNT(*) AS c FROM community_reports WHERE status = 'OPEN'").get()?.c || 0;
    const openSafetyReports =
      db.prepare("SELECT COUNT(*) AS c FROM safety_reports WHERE status = 'OPEN'").get()?.c || 0;

    return {
      metrics: {
        totalUsers: Number(totalUsers),
        dailyActiveUsers: Number(dailyActiveUsers),
        activeCommunities: Number(activeCommunities),
        communityMessagesCount: Number(communityMessagesCount),
        learningCompletionRate,
        totalToinsIssued: Number(toinsTotals?.issued || 0),
        totalToinsSpent: Number(toinsTotals?.spent || 0),
        totalOrders: Number(totalOrders),
        paidOrders: Number(paidOrders),
        marketplaceConversion,
        openReportsTotal: Number(openCommunityReports) + Number(openSafetyReports),
        fraudAlertsCount: fraudAlerts.length,
      },
      popularDigital,
      popularPhysical,
      fraudAlerts,
      economyConfig: toinsService.getEconomyConfig(),
      rewardRules: db.prepare('SELECT * FROM reward_rules ORDER BY toins_amount DESC').all(),
      recentModerationActions: db
        .prepare('SELECT * FROM moderation_actions ORDER BY datetime(created_at) DESC LIMIT 25')
        .all()
        .map((m) => ({ ...m, metadata: safeJsonParse(m.metadata_json, {}) })),
    };
  }

  // 2. USER MANAGEMENT
  function searchUsersForAdmin(q = '') {
    const needle = String(q || '').trim().toLowerCase();
    const rows = db
      .prepare('SELECT * FROM users ORDER BY datetime(created_at) DESC LIMIT 80')
      .all()
      .filter((u) => {
        if (!needle) return true;
        return (
          u.full_name.toLowerCase().includes(needle) ||
          u.username.toLowerCase().includes(needle) ||
          u.account_status.toLowerCase().includes(needle)
        );
      });

    return rows.map((u) => {
      const ledger = toinsService.computeLedgerBalance(u.id);
      const wallet = db.prepare('SELECT wallet_status FROM toins_wallets WHERE user_id = ?').get(u.id);
      return {
        id: u.id,
        fullName: u.full_name,
        username: u.username,
        role: u.role,
        verifiedAgeBand: u.verified_age_band,
        accountStatus: u.account_status,
        availableToins: ledger.availableBalance,
        walletStatus: wallet?.wallet_status || 'ELIGIBLE',
        createdAt: u.created_at,
      };
    });
  }

  function updateUserAccountOrWalletStatus({
    actorId,
    targetUserId,
    accountStatus,
    walletStatus,
    reason,
  }) {
    const target = db.prepare('SELECT * FROM users WHERE id = ?').get(targetUserId);
    if (!target) {
      const err = new Error('User not found.');
      err.status = 404;
      throw err;
    }
    if (target.role === 'compliance_admin') {
      const err = new Error('Cannot suspend another compliance administrator.');
      err.status = 403;
      throw err;
    }

    if (accountStatus) {
      db.prepare('UPDATE users SET account_status = ? WHERE id = ?').run(accountStatus, targetUserId);
      if (accountStatus !== 'ACTIVE') {
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(targetUserId);
      }
    }
    if (walletStatus) {
      toinsService.syncWalletProjection(targetUserId, { walletStatus });
    }

    logModerationAction({
      actorId,
      targetType: 'user',
      targetId: targetUserId,
      actionType: 'ADMIN_USER_STATUS_UPDATE',
      reason: reason || 'Administrative governance update',
      metadata: { accountStatus, walletStatus },
    });

    if (engine) {
      engine.writeAuditLog({
        userReference: targetUserId,
        eventType: 'ADMIN_ACCOUNT_GOVERNANCE_ACTION',
        eventStatus: accountStatus || walletStatus || 'UPDATED',
        actorRole: 'compliance_admin',
        metadata: { reason },
      });
    }

    return searchUsersForAdmin(target.username)[0];
  }

  // 3. SHOP PRODUCT, INVENTORY, ORDER & REFUND MANAGEMENT
  function upsertShopProduct({
    actorId,
    id = '',
    categoryId,
    productKind, // 'DIGITAL' | 'PHYSICAL'
    name,
    description,
    imageUrl = '',
    toinsPrice = null,
    inrPrice = null,
    brand = 'TeenStack Originals',
    sellerName = 'TeenStack Verified Store',
    cosmeticSlot = 'profile_frame',
    rarity = 'EPIC',
    previewTheme = {},
    stockQty = 20,
    sku = '',
    deliveryEstimate = '3–5 business days',
    returnPolicy = '7-day replacement',
    warrantyInfo = 'Standard Warranty',
    availabilityStatus = 'AVAILABLE',
    featured = false,
  }) {
    const cleanName = String(name || '').trim();
    if (!cleanName || !categoryId || !['DIGITAL', 'PHYSICAL'].includes(productKind)) {
      const err = new Error('Valid name, categoryId, and productKind (DIGITAL or PHYSICAL) are required.');
      err.status = 400;
      throw err;
    }

    const finalImage = services
      ? services.persistInlineDataUrlIfNeeded({
          userId: actorId,
          maybeUrl: imageUrl || 'images/posts/shader-desk.jpg',
          purpose: 'post',
        })
      : imageUrl || 'images/posts/shader-desk.jpg';

    const nowIso = new Date().toISOString();
    const prodId = id || `prod_${productKind.toLowerCase()}_${randomBytes(5).toString('hex')}`;
    const prodSlug = `${slugify(cleanName, 36)}-${prodId.slice(-4)}`;

    if (productKind === 'DIGITAL') {
      const tPrice = Math.max(1, Math.round(Number(toinsPrice) || 100));
      db.prepare(`
        INSERT INTO shop_products (
          id, category_id, product_kind, slug, name, description, image_url,
          toins_price, inr_price, brand, seller_name, availability_status, featured, created_at, updated_at
        ) VALUES (?, ?, 'DIGITAL', ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          description = excluded.description,
          image_url = excluded.image_url,
          toins_price = excluded.toins_price,
          availability_status = excluded.availability_status,
          featured = excluded.featured,
          updated_at = excluded.updated_at
      `).run(
        prodId,
        categoryId,
        prodSlug,
        cleanName,
        String(description || cleanName).trim(),
        finalImage,
        tPrice,
        brand,
        sellerName,
        availabilityStatus,
        featured ? 1 : 0,
        nowIso,
        nowIso
      );

      db.prepare(`
        INSERT INTO digital_product_assets (product_id, cosmetic_slot, preview_theme_json, rarity)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(product_id) DO UPDATE SET
          cosmetic_slot = excluded.cosmetic_slot,
          preview_theme_json = excluded.preview_theme_json,
          rarity = excluded.rarity
      `).run(prodId, cosmeticSlot, JSON.stringify(previewTheme || {}), rarity);
    } else {
      const rPrice = Math.max(1, Math.round(Number(inrPrice) || 999));
      db.prepare(`
        INSERT INTO shop_products (
          id, category_id, product_kind, slug, name, description, image_url,
          toins_price, inr_price, brand, seller_name, delivery_estimate, return_policy, warranty_info,
          availability_status, featured, created_at, updated_at
        ) VALUES (?, ?, 'PHYSICAL', ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          description = excluded.description,
          image_url = excluded.image_url,
          inr_price = excluded.inr_price,
          availability_status = excluded.availability_status,
          featured = excluded.featured,
          updated_at = excluded.updated_at
      `).run(
        prodId,
        categoryId,
        prodSlug,
        cleanName,
        String(description || cleanName).trim(),
        finalImage,
        rPrice,
        brand,
        sellerName,
        deliveryEstimate,
        returnPolicy,
        warrantyInfo,
        availabilityStatus,
        featured ? 1 : 0,
        nowIso,
        nowIso
      );

      const finalSku = sku || `TS-${randomBytes(3).toString('hex').toUpperCase()}`;
      db.prepare(`
        INSERT INTO physical_inventory (product_id, stock_qty, reserved_qty, sku, updated_at)
        VALUES (?, ?, 0, ?, ?)
        ON CONFLICT(product_id) DO UPDATE SET
          stock_qty = excluded.stock_qty,
          updated_at = excluded.updated_at
      `).run(prodId, Math.max(0, Math.round(Number(stockQty) || 0)), finalSku, nowIso);
    }

    logModerationAction({
      actorId,
      targetType: 'product',
      targetId: prodId,
      actionType: id ? 'UPDATE_SHOP_PRODUCT' : 'CREATE_SHOP_PRODUCT',
      reason: cleanName,
      metadata: { productKind },
    });

    return shopService.listCatalog(null).products.find((p) => p.id === prodId);
  }

  function listAllOrdersForAdmin() {
    const rows = db
      .prepare(
        `SELECT o.*, u.username, u.full_name
         FROM orders o
         LEFT JOIN users u ON u.id = o.user_id
         ORDER BY datetime(o.created_at) DESC LIMIT 80`
      )
      .all();
    return rows.map((r) => ({
      ...shopService.formatOrderBundle(r),
      buyerUsername: r.username,
      buyerName: r.full_name,
    }));
  }

  function updateOrderShipmentOrRefund({
    actorId,
    orderId,
    action, // 'ship' | 'deliver' | 'refund'
    reason = 'Admin fulfillment update',
  }) {
    return toinsService.runInImmediateTx(() => {
      const ord = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
      if (!ord) {
        const err = new Error('Order not found.');
        err.status = 404;
        throw err;
      }
      const nowIso = new Date().toISOString();

      if (action === 'ship') {
        db.prepare("UPDATE orders SET order_status = 'SHIPPED', updated_at = ? WHERE id = ?").run(
          nowIso,
          orderId
        );
        db.prepare(
          "UPDATE shipment_records SET shipment_status = 'IN_TRANSIT', updated_at = ? WHERE order_id = ?"
        ).run(nowIso, orderId);
      } else if (action === 'deliver') {
        db.prepare("UPDATE orders SET order_status = 'DELIVERED', updated_at = ? WHERE id = ?").run(
          nowIso,
          orderId
        );
        db.prepare(
          "UPDATE shipment_records SET shipment_status = 'DELIVERED', updated_at = ? WHERE order_id = ?"
        ).run(nowIso, orderId);
      } else if (action === 'refund') {
        db.prepare("UPDATE orders SET order_status = 'REFUNDED', updated_at = ? WHERE id = ?").run(
          nowIso,
          orderId
        );
        db.prepare(
          "UPDATE payment_records SET payment_status = 'REFUNDED' WHERE order_id = ?"
        ).run(orderId);
        // Restore stock
        const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(orderId);
        for (const it of items) {
          db.prepare(
            'UPDATE physical_inventory SET stock_qty = stock_qty + ?, updated_at = ? WHERE product_id = ?'
          ).run(it.quantity, nowIso, it.product_id);
        }
        db.prepare(`
          INSERT INTO refunds (id, order_id, user_id, refund_kind, amount_value, reason, status, processed_by, created_at)
          VALUES (?, ?, ?, 'PHYSICAL_INR', ?, ?, 'APPROVED', ?, ?)
        `).run(
          `rfd_${randomBytes(6).toString('hex')}`,
          orderId,
          ord.user_id,
          ord.total_inr,
          reason,
          actorId,
          nowIso
        );
      }

      logModerationAction({
        actorId,
        targetType: 'order',
        targetId: orderId,
        actionType: `ORDER_${action.toUpperCase()}`,
        reason,
      });

      return shopService.formatOrderBundle(db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId));
    });
  }

  return {
    getAnalyticsOverview,
    searchUsersForAdmin,
    updateUserAccountOrWalletStatus,
    upsertShopProduct,
    listAllOrdersForAdmin,
    updateOrderShipmentOrRefund,
  };
}
