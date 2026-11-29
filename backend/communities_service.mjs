import { randomBytes } from 'node:crypto';
import { evaluateTeenSafetyFilter } from './platform_domains.mjs';
import { COMMUNITY_CATEGORIES } from '../database/ecosystem_seed_data.mjs';

function safeJsonParse(raw, fallback) {
  try {
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function slugify(raw, maxLen = 36) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLen);
}

/**
 * MODULE A: TEENSTACK COMMUNITIES (Discord-Inspired Student Communities + Real-Time SSE Hub)
 * - Role-based server & channel permissions (owner, admin, moderator, member)
 * - Real-time SSE stream for instant messages, edits, soft-deletes, reactions, pins & typing
 * - Spam burst guard, Teen Safety Filter, strict media attachment validation & Q&A Toins rewards
 */
export function createCommunitiesService({
  db,
  services,
  toinsService,
  engine,
  createNotification,
}) {
  // Active SSE subscribers: Map<userId, Set<http.ServerResponse>>
  const sseClientsByUser = new Map();
  // Anti-spam burst memory: Map<userId, { lastText: string, lastAt: number, recentTimestamps: number[] }>
  const spamTracker = new Map();

  function subscribeStream(userId, res) {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, userId })}\n\n`);

    let set = sseClientsByUser.get(userId);
    if (!set) {
      set = new Set();
      sseClientsByUser.set(userId, set);
    }
    set.add(res);

    const heartbeat = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(heartbeat);
      }
    }, 20_000);
    heartbeat.unref?.();

    const cleanup = () => {
      clearInterval(heartbeat);
      const curr = sseClientsByUser.get(userId);
      if (curr) {
        curr.delete(res);
        if (curr.size === 0) sseClientsByUser.delete(userId);
      }
    };
    res.on('close', cleanup);
    res.on('error', cleanup);
  }

  function broadcastToCommunity(communityId, eventName, payload, excludeSenderBlockedId = null) {
    const members = db
      .prepare(
        "SELECT user_id FROM community_members WHERE community_id = ? AND membership_status = 'ACTIVE'"
      )
      .all(communityId);

    const blockedBySender =
      excludeSenderBlockedId && services
        ? services.getBlockedIdsSet(excludeSenderBlockedId)
        : new Set();

    const wire = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const m of members) {
      if (blockedBySender.has(m.user_id)) continue;
      const conns = sseClientsByUser.get(m.user_id);
      if (!conns) continue;
      for (const clientRes of conns) {
        try {
          clientRes.write(wire);
        } catch {
          // cleaned up on close
        }
      }
    }
  }

  function getUserCommunityBadge(userId) {
    const eq = db
      .prepare(
        `SELECT p.name, da.preview_theme_json
         FROM equipped_cosmetics ec
         JOIN shop_products p ON p.id = ec.product_id
         JOIN digital_product_assets da ON da.product_id = p.id
         WHERE ec.user_id = ? AND ec.cosmetic_slot = 'community_badge'`
      )
      .get(userId);
    if (!eq) return null;
    const theme = safeJsonParse(eq.preview_theme_json, {});
    return {
      name: eq.name,
      icon: theme.icon || '✦',
      label: theme.label || eq.name,
      color: theme.color || '#27D9D0',
    };
  }

  function computeCommunityUnread(communityId, memberRow) {
    if (!memberRow || memberRow.membership_status !== 'ACTIVE') return 0;
    const reads = safeJsonParse(memberRow.channel_reads_json, {});
    const channels = db
      .prepare('SELECT id FROM community_channels WHERE community_id = ? AND is_archived = 0')
      .all(communityId);
    let total = 0;
    for (const ch of channels) {
      const lastRead = reads[ch.id] || memberRow.joined_at || '1970-01-01T00:00:00.000Z';
      const cnt =
        db
          .prepare(
            `SELECT COUNT(*) AS c FROM community_messages
             WHERE channel_id = ? AND sender_id != ? AND deleted_at IS NULL AND datetime(created_at) > datetime(?)`
          )
          .get(ch.id, memberRow.user_id, lastRead)?.c || 0;
      total += Number(cnt);
    }
    return total;
  }

  function formatCommunityCard(row, viewerId) {
    const memberRow = viewerId
      ? db
          .prepare('SELECT * FROM community_members WHERE community_id = ? AND user_id = ?')
          .get(row.id, viewerId)
      : null;

    const activeCount =
      db
        .prepare(
          "SELECT COUNT(*) AS c FROM community_members WHERE community_id = ? AND membership_status = 'ACTIVE'"
        )
        .get(row.id)?.c || row.members_count || 1;

    return {
      id: row.id,
      ownerId: row.owner_id,
      name: row.name,
      slug: row.slug,
      description: row.description,
      category: row.category,
      iconUrl: row.icon_url,
      bannerUrl: row.banner_url,
      visibility: row.visibility,
      rulesText: row.rules_text,
      approvalRequired: Boolean(row.approval_required),
      isTrending: Boolean(row.is_trending),
      membersCount: Number(activeCount),
      myRole: memberRow?.membership_status === 'ACTIVE' ? memberRow.role : null,
      membershipStatus: memberRow?.membership_status || 'NONE',
      unreadCount: computeCommunityUnread(row.id, memberRow),
      isStudentCreated: !row.id.startsWith('comm-'),
      lastActivityAt: row.last_activity_at,
      createdAt: row.created_at,
    };
  }

  function listDashboard(viewerId, { category = '', q = '' } = {}) {
    const blockedSet = viewerId && services ? services.getBlockedIdsSet(viewerId) : new Set();
    const rows = db
      .prepare(
        'SELECT * FROM communities WHERE is_archived = 0 ORDER BY datetime(last_activity_at) DESC'
      )
      .all()
      .filter((r) => {
        if (blockedSet.has(r.owner_id)) return false;
        if (r.visibility === 'private') {
          const isMem = db
            .prepare(
              "SELECT 1 FROM community_members WHERE community_id = ? AND user_id = ? AND membership_status = 'ACTIVE'"
            )
            .get(r.id, viewerId || '');
          if (!isMem) return false;
        }
        if (category && category !== 'All' && r.category !== category) return false;
        if (q) {
          const needle = String(q).trim().toLowerCase();
          const hay = `${r.name} ${r.slug} ${r.description} ${r.category}`.toLowerCase();
          if (!hay.includes(needle)) return false;
        }
        return true;
      });

    const cards = rows.map((r) => formatCommunityCard(r, viewerId));
    const joined = cards.filter((c) => c.membershipStatus === 'ACTIVE');
    const recommended = cards.filter((c) => c.membershipStatus === 'NONE');
    const trending = cards.filter((c) => c.isTrending || c.membersCount >= 3);
    const studentCreated = cards.filter((c) => c.isStudentCreated);
    const totalUnreadCount = joined.reduce((acc, c) => acc + c.unreadCount, 0);

    return {
      categories: COMMUNITY_CATEGORIES,
      joinedCommunities: joined,
      recommendedCommunities: recommended,
      trendingCommunities: trending,
      recentlyActiveCommunities: cards.slice(0, 6),
      studentCreatedCommunities: studentCreated,
      allCommunities: cards,
      totalUnreadCount,
    };
  }

  function createCommunity({
    creatorUser,
    name,
    slug,
    description = '',
    category = 'Programming',
    iconUrl = '',
    bannerUrl = '',
    visibility = 'public',
    rulesText = '',
    approvalRequired = false,
  }) {
    const cleanName = String(name || '').trim();
    if (cleanName.length < 3 || cleanName.length > 60) {
      const err = new Error('Community name must be between 3 and 60 characters.');
      err.status = 400;
      throw err;
    }

    const cleanSlug = slugify(slug || cleanName, 36);
    if (cleanSlug.length < 3) {
      const err = new Error('Community slug must be at least 3 alphanumeric characters.');
      err.status = 400;
      throw err;
    }

    const exists = db.prepare('SELECT id FROM communities WHERE slug = ?').get(cleanSlug);
    if (exists) {
      const err = new Error(`Community slug "${cleanSlug}" is already taken.`);
      err.status = 409;
      err.code = 'COMMUNITY_SLUG_TAKEN';
      throw err;
    }

    const safety = evaluateTeenSafetyFilter(`${cleanName} ${description} ${rulesText}`);
    if (!safety.allowed) {
      const err = new Error(safety.reason);
      err.status = 422;
      throw err;
    }

    const validCategory = COMMUNITY_CATEGORIES.includes(category) ? category : 'Programming';
    const validVisibility = ['public', 'private', 'verified_teens'].includes(visibility)
      ? visibility
      : 'public';

    const finalIcon = services
      ? services.persistInlineDataUrlIfNeeded({
          userId: creatorUser.id,
          maybeUrl: iconUrl || 'images/avatars/arav.jpg',
          purpose: 'avatar',
        })
      : iconUrl || 'images/avatars/arav.jpg';

    const finalBanner = services
      ? services.persistInlineDataUrlIfNeeded({
          userId: creatorUser.id,
          maybeUrl: bannerUrl || 'images/posts/shader-desk.jpg',
          purpose: 'post',
        })
      : bannerUrl || 'images/posts/shader-desk.jpg';

    const commId = `comm_${randomBytes(6).toString('hex')}`;
    const nowIso = new Date().toISOString();

    db.prepare(`
      INSERT INTO communities (
        id, owner_id, name, slug, description, category, icon_url, banner_url,
        visibility, rules_text, approval_required, is_trending, is_archived, members_count, last_activity_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 1, ?, ?)
    `).run(
      commId,
      creatorUser.id,
      cleanName,
      cleanSlug,
      String(description || '').trim().slice(0, 500),
      validCategory,
      finalIcon,
      finalBanner,
      validVisibility,
      String(rulesText || '1. Be constructive and kind.\n2. Never share private credentials or personal IDs.').trim().slice(0, 1000),
      approvalRequired ? 1 : 0,
      nowIso,
      nowIso
    );

    const defaultRoles = [
      ['owner', 'Founder', '#743BFF', { manageCommunity: true, manageChannels: true, moderate: true, pin: true }, 100],
      ['admin', 'Administrator', '#258BFF', { manageChannels: true, moderate: true, pin: true }, 80],
      ['moderator', 'Moderator', '#27D9D0', { moderate: true, pin: true }, 50],
      ['member', 'Builder', '#A5A9BC', { post: true, react: true }, 10],
    ];
    for (const [rk, dn, hex, perms, prio] of defaultRoles) {
      db.prepare(
        'INSERT INTO community_roles (id, community_id, role_key, display_name, color_hex, permissions_json, priority) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).run(`${commId}:role:${rk}`, commId, rk, dn, hex, JSON.stringify(perms), prio);
    }

    const starterChannels = [
      ['announcements', 'announcement', 'Important community updates'],
      ['general', 'text', `Main lounge for ${cleanName}`],
      ['introductions', 'text', 'Introduce yourself and what you are building'],
      ['questions', 'qa', 'Peer help & Q&A — helpful answers earn +10 Ƭ'],
      ['showcase', 'text', 'Share shipped builds and demos'],
    ];
    starterChannels.forEach(([chSlug, chType, chTopic], idx) => {
      db.prepare(`
        INSERT INTO community_channels (id, community_id, name, slug, channel_type, topic, sort_order, is_archived, slowmode_seconds, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, ?)
      `).run(`${commId}:ch:${chSlug}`, commId, chSlug, chSlug, chType, chTopic, idx, nowIso);
    });

    db.prepare(`
      INSERT INTO community_members (community_id, user_id, role, membership_status, notifications_level, channel_reads_json, joined_at)
      VALUES (?, ?, 'owner', 'ACTIVE', 'all', '{}', ?)
    `).run(commId, creatorUser.id, nowIso);

    db.prepare(`
      INSERT INTO community_messages (
        id, community_id, channel_id, sender_id, sender_name, sender_handle, sender_avatar, sender_role,
        content, code_language, mentions_json, is_pinned, is_helpful_answer, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'owner', ?, '', '[]', 1, 0, ?)
    `).run(
      `cmsg_${randomBytes(6).toString('hex')}`,
      commId,
      `${commId}:ch:announcements`,
      creatorUser.id,
      creatorUser.fullName,
      `@${creatorUser.username}`,
      creatorUser.profile.avatarUrl || creatorUser.profile.avatarPreset || 'violet-coder',
      `Welcome to **${cleanName}**! Read the community rules and say hi in #introductions.`,
      nowIso
    );

    if (engine) {
      engine.writeAuditLog({
        userReference: creatorUser.id,
        eventType: 'COMMUNITY_CREATED',
        eventStatus: 'ACTIVE',
        actorRole: 'student',
        metadata: { communityId: commId, slug: cleanSlug, category: validCategory },
      });
    }

    return getCommunityDetail({ communityIdOrSlug: commId, viewerUser: creatorUser });
  }

  function getCommunityRowOrThrow(idOrSlug) {
    const clean = String(idOrSlug || '').trim();
    const row = db
      .prepare('SELECT * FROM communities WHERE (id = ? OR slug = ?) AND is_archived = 0')
      .get(clean, clean.toLowerCase());
    if (!row) {
      const err = new Error('Community not found.');
      err.status = 404;
      throw err;
    }
    return row;
  }

  function getActiveMemberRow(communityId, userId) {
    if (!userId) return null;
    return db
      .prepare('SELECT * FROM community_members WHERE community_id = ? AND user_id = ?')
      .get(communityId, userId);
  }

  function requireMemberRole(communityId, viewerUser, allowedRoles = ['owner', 'admin', 'moderator', 'member']) {
    if (viewerUser.role === 'compliance_admin') {
      return { role: 'owner', membership_status: 'ACTIVE' };
    }
    const mem = getActiveMemberRow(communityId, viewerUser.id);
    if (!mem || mem.membership_status !== 'ACTIVE') {
      const err = new Error('You must be an active member of this community to perform that action.');
      err.status = 403;
      err.code = 'COMMUNITY_MEMBERSHIP_REQUIRED';
      throw err;
    }
    if (!allowedRoles.includes(mem.role)) {
      const err = new Error(`Insufficient community role permissions. Required: ${allowedRoles.join(' or ')}.`);
      err.status = 403;
      err.code = 'INSUFFICIENT_COMMUNITY_ROLE';
      throw err;
    }
    return mem;
  }

  function getCommunityDetail({ communityIdOrSlug, viewerUser }) {
    const comm = getCommunityRowOrThrow(communityIdOrSlug);
    const mem = getActiveMemberRow(comm.id, viewerUser?.id);

    if (mem?.membership_status === 'BANNED') {
      const err = new Error('You have been removed from this community by moderators.');
      err.status = 403;
      err.code = 'BANNED_FROM_COMMUNITY';
      throw err;
    }

    if (comm.visibility === 'private' && mem?.membership_status !== 'ACTIVE' && viewerUser?.role !== 'compliance_admin') {
      const err = new Error('This is a private student community. Request membership to view channels.');
      err.status = 403;
      err.code = 'PRIVATE_COMMUNITY';
      throw err;
    }

    const channels = db
      .prepare(
        'SELECT * FROM community_channels WHERE community_id = ? AND is_archived = 0 ORDER BY sort_order ASC, datetime(created_at) ASC'
      )
      .all(comm.id)
      .map((ch) => {
        const reads = safeJsonParse(mem?.channel_reads_json, {});
        const lastRead = reads[ch.id] || mem?.joined_at || '1970-01-01T00:00:00.000Z';
        const unread =
          mem?.membership_status === 'ACTIVE'
            ? db
                .prepare(
                  `SELECT COUNT(*) AS c FROM community_messages
                   WHERE channel_id = ? AND sender_id != ? AND deleted_at IS NULL AND datetime(created_at) > datetime(?)`
                )
                .get(ch.id, viewerUser.id, lastRead)?.c || 0
            : 0;

        return {
          id: ch.id,
          communityId: ch.community_id,
          name: ch.name,
          slug: ch.slug,
          channelType: ch.channel_type,
          topic: ch.topic,
          sortOrder: ch.sort_order,
          slowmodeSeconds: ch.slowmode_seconds,
          unreadCount: Number(unread),
        };
      });

    const roles = db
      .prepare('SELECT * FROM community_roles WHERE community_id = ? ORDER BY priority DESC')
      .all(comm.id)
      .map((r) => ({
        roleKey: r.role_key,
        displayName: r.display_name,
        colorHex: r.color_hex,
        permissions: safeJsonParse(r.permissions_json, {}),
      }));

    const blockedSet = viewerUser && services ? services.getBlockedIdsSet(viewerUser.id) : new Set();
    const memberRows = db
      .prepare(
        `SELECT cm.*, u.full_name, u.username, u.profile_json, u.last_active_at
         FROM community_members cm
         JOIN users u ON u.id = cm.user_id
         WHERE cm.community_id = ? AND cm.membership_status IN ('ACTIVE', 'PENDING_APPROVAL')
         ORDER BY CASE cm.role WHEN 'owner' THEN 1 WHEN 'admin' THEN 2 WHEN 'moderator' THEN 3 ELSE 4 END, datetime(cm.joined_at) ASC`
      )
      .all(comm.id)
      .filter((m) => !blockedSet.has(m.user_id));

    const members = memberRows
      .filter((m) => m.membership_status === 'ACTIVE')
      .map((m) => {
        const prof = safeJsonParse(m.profile_json, {});
        const hideOnline = prof.privacy?.profileVisibility === 'connections';
        const recent = Boolean(
          m.last_active_at && Date.now() - new Date(m.last_active_at).getTime() < 30 * 60_000
        );
        return {
          userId: m.user_id,
          fullName: m.full_name,
          username: m.username,
          avatar: prof.avatarUrl || prof.avatarPreset || 'violet-coder',
          role: m.role,
          online: hideOnline ? false : Boolean(prof.online ?? recent),
          communityBadge: getUserCommunityBadge(m.user_id),
          joinedAt: m.joined_at,
        };
      });

    const canModerate =
      viewerUser?.role === 'compliance_admin' ||
      ['owner', 'admin', 'moderator'].includes(mem?.role || '');

    const pendingRequests = canModerate
      ? memberRows
          .filter((m) => m.membership_status === 'PENDING_APPROVAL')
          .map((m) => ({
            userId: m.user_id,
            fullName: m.full_name,
            username: m.username,
            requestedAt: m.joined_at,
          }))
      : [];

    const openReportsCount = canModerate
      ? db
          .prepare("SELECT COUNT(*) AS c FROM community_reports WHERE community_id = ? AND status = 'OPEN'")
          .get(comm.id)?.c || 0
      : 0;

    return {
      community: formatCommunityCard(comm, viewerUser?.id),
      channels,
      roles,
      members,
      pendingRequests,
      openReportsCount: Number(openReportsCount),
    };
  }

  function joinCommunity({ communityIdOrSlug, user }) {
    const comm = getCommunityRowOrThrow(communityIdOrSlug);
    const existing = getActiveMemberRow(comm.id, user.id);

    if (existing?.membership_status === 'BANNED') {
      const err = new Error('You cannot rejoin a community from which you were banned.');
      err.status = 403;
      throw err;
    }
    if (existing?.membership_status === 'ACTIVE') {
      return getCommunityDetail({ communityIdOrSlug: comm.id, viewerUser: user });
    }

    const nextStatus = comm.approval_required ? 'PENDING_APPROVAL' : 'ACTIVE';
    const nowIso = new Date().toISOString();

    db.prepare(`
      INSERT INTO community_members (community_id, user_id, role, membership_status, notifications_level, channel_reads_json, joined_at)
      VALUES (?, ?, 'member', ?, 'all', '{}', ?)
      ON CONFLICT(community_id, user_id) DO UPDATE SET membership_status = excluded.membership_status
    `).run(comm.id, user.id, nextStatus, nowIso);

    if (nextStatus === 'ACTIVE') {
      const cnt =
        db
          .prepare("SELECT COUNT(*) AS c FROM community_members WHERE community_id = ? AND membership_status = 'ACTIVE'")
          .get(comm.id)?.c || 1;
      db.prepare('UPDATE communities SET members_count = ?, last_activity_at = ? WHERE id = ?').run(
        cnt,
        nowIso,
        comm.id
      );
    }

    return {
      membershipStatus: nextStatus,
      ...(nextStatus === 'ACTIVE'
        ? getCommunityDetail({ communityIdOrSlug: comm.id, viewerUser: user })
        : { community: formatCommunityCard(comm, user.id) }),
    };
  }

  function leaveCommunity({ communityIdOrSlug, user }) {
    const comm = getCommunityRowOrThrow(communityIdOrSlug);
    const existing = getActiveMemberRow(comm.id, user.id);
    if (!existing) return { left: true };
    if (existing.role === 'owner') {
      const err = new Error('Community owners cannot leave their own community without transferring ownership.');
      err.status = 400;
      throw err;
    }
    db.prepare('DELETE FROM community_members WHERE community_id = ? AND user_id = ?').run(
      comm.id,
      user.id
    );
    const cnt =
      db
        .prepare("SELECT COUNT(*) AS c FROM community_members WHERE community_id = ? AND membership_status = 'ACTIVE'")
        .get(comm.id)?.c || 1;
    db.prepare('UPDATE communities SET members_count = ? WHERE id = ?').run(cnt, comm.id);
    return { left: true };
  }

  function manageMemberRoleOrApproval({
    communityId,
    actorUser,
    targetUserId,
    action, // 'approve' | 'set_role' | 'ban'
    nextRole = 'member',
  }) {
    const comm = getCommunityRowOrThrow(communityId);
    const actorMem = requireMemberRole(comm.id, actorUser, ['owner', 'admin', 'moderator']);

    if (action === 'set_role') {
      if (actorMem.role !== 'owner' && actorUser.role !== 'compliance_admin') {
        const err = new Error('Only the community owner can assign administrator or moderator roles.');
        err.status = 403;
        throw err;
      }
      if (!['admin', 'moderator', 'member'].includes(nextRole)) {
        const err = new Error('Invalid role.');
        err.status = 400;
        throw err;
      }
      db.prepare(
        "UPDATE community_members SET role = ?, membership_status = 'ACTIVE' WHERE community_id = ? AND user_id = ? AND role != 'owner'"
      ).run(nextRole, comm.id, targetUserId);
    } else if (action === 'approve') {
      db.prepare(
        "UPDATE community_members SET membership_status = 'ACTIVE' WHERE community_id = ? AND user_id = ?"
      ).run(comm.id, targetUserId);
      const cnt =
        db
          .prepare("SELECT COUNT(*) AS c FROM community_members WHERE community_id = ? AND membership_status = 'ACTIVE'")
          .get(comm.id)?.c || 1;
      db.prepare('UPDATE communities SET members_count = ? WHERE id = ?').run(cnt, comm.id);
    } else if (action === 'ban') {
      const targetMem = getActiveMemberRow(comm.id, targetUserId);
      if (targetMem?.role === 'owner') {
        const err = new Error('Cannot ban the community owner.');
        err.status = 403;
        throw err;
      }
      db.prepare(
        "UPDATE community_members SET membership_status = 'BANNED' WHERE community_id = ? AND user_id = ?"
      ).run(comm.id, targetUserId);
    }

    return getCommunityDetail({ communityIdOrSlug: comm.id, viewerUser: actorUser });
  }

  function createChannel({
    communityId,
    actorUser,
    name,
    channelType = 'text',
    topic = '',
  }) {
    const comm = getCommunityRowOrThrow(communityId);
    requireMemberRole(comm.id, actorUser, ['owner', 'admin']);

    const cleanSlug = slugify(name, 28);
    if (!cleanSlug || cleanSlug.length < 2) {
      const err = new Error('Channel name must be between 2 and 28 characters.');
      err.status = 400;
      throw err;
    }
    const allowedTypes = ['text', 'announcement', 'forum', 'qa', 'voice'];
    const finalType = allowedTypes.includes(channelType) ? channelType : 'text';

    const dup = db
      .prepare('SELECT id FROM community_channels WHERE community_id = ? AND slug = ?')
      .get(comm.id, cleanSlug);
    if (dup) {
      const err = new Error(`#${cleanSlug} already exists in this community.`);
      err.status = 409;
      throw err;
    }

    const maxOrder =
      db
        .prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM community_channels WHERE community_id = ?')
        .get(comm.id)?.m || 0;

    const chanId = `${comm.id}:ch:${cleanSlug}-${randomBytes(2).toString('hex')}`;
    const nowIso = new Date().toISOString();
    db.prepare(`
      INSERT INTO community_channels (id, community_id, name, slug, channel_type, topic, sort_order, is_archived, slowmode_seconds, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, ?)
    `).run(chanId, comm.id, cleanSlug, cleanSlug, finalType, String(topic || '').trim().slice(0, 180), maxOrder + 1, nowIso);

    const detail = getCommunityDetail({ communityIdOrSlug: comm.id, viewerUser: actorUser });
    broadcastToCommunity(comm.id, 'channel.created', { communityId: comm.id, channels: detail.channels });
    return detail;
  }

  function updateChannel({
    channelId,
    actorUser,
    name,
    topic,
    sortOrder,
    isArchived,
  }) {
    const ch = db.prepare('SELECT * FROM community_channels WHERE id = ?').get(channelId);
    if (!ch) {
      const err = new Error('Channel not found.');
      err.status = 404;
      throw err;
    }
    requireMemberRole(ch.community_id, actorUser, ['owner', 'admin']);

    const nextName = name ? slugify(name, 28) || ch.name : ch.name;
    const nextTopic = topic !== undefined ? String(topic).trim().slice(0, 180) : ch.topic;
    const nextOrder = sortOrder !== undefined ? Number(sortOrder) : ch.sort_order;
    const nextArch = isArchived !== undefined ? (isArchived ? 1 : 0) : ch.is_archived;

    db.prepare(`
      UPDATE community_channels
      SET name = ?, topic = ?, sort_order = ?, is_archived = ?
      WHERE id = ?
    `).run(nextName, nextTopic, nextOrder, nextArch, channelId);

    return getCommunityDetail({ communityIdOrSlug: ch.community_id, viewerUser: actorUser });
  }

  function formatMessageRow(m, blockedSet = new Set()) {
    const reactionsRows = db
      .prepare('SELECT emoji, user_id FROM message_reactions WHERE message_id = ?')
      .all(m.id)
      .filter((r) => !blockedSet.has(r.user_id));

    const reactionMap = new Map();
    for (const r of reactionsRows) {
      if (!reactionMap.has(r.emoji)) reactionMap.set(r.emoji, []);
      reactionMap.get(r.emoji).push(r.user_id);
    }
    const reactions = Array.from(reactionMap.entries()).map(([emoji, userIds]) => ({
      emoji,
      count: userIds.length,
      userIds,
    }));

    const attachments = db
      .prepare('SELECT id, file_url, file_name, mime_type, byte_size FROM message_attachments WHERE message_id = ?')
      .all(m.id)
      .map((a) => ({
        id: a.id,
        url: a.file_url,
        fileName: a.file_name,
        mimeType: a.mime_type,
        byteSize: a.byte_size,
      }));

    let replyPreview = null;
    if (m.reply_to_id) {
      const rp = db
        .prepare('SELECT id, sender_name, content, deleted_at FROM community_messages WHERE id = ?')
        .get(m.reply_to_id);
      if (rp) {
        replyPreview = {
          id: rp.id,
          senderName: rp.sender_name,
          content: rp.deleted_at ? '[Message deleted]' : rp.content.slice(0, 100),
        };
      }
    }

    const threadRepliesCount =
      db
        .prepare(
          'SELECT COUNT(*) AS c FROM community_messages WHERE parent_message_id = ? AND deleted_at IS NULL'
        )
        .get(m.id)?.c || 0;

    return {
      id: m.id,
      communityId: m.community_id,
      channelId: m.channel_id,
      senderId: m.sender_id,
      senderName: m.sender_name,
      senderHandle: m.sender_handle,
      senderAvatar: m.sender_avatar,
      senderRole: m.sender_role,
      senderBadge: getUserCommunityBadge(m.sender_id),
      parentMessageId: m.parent_message_id,
      replyToId: m.reply_to_id,
      replyPreview,
      threadRepliesCount: Number(threadRepliesCount),
      content: m.deleted_at ? '[Message removed]' : m.content,
      isDeleted: Boolean(m.deleted_at),
      codeLanguage: m.deleted_at ? '' : m.code_language || '',
      mentions: safeJsonParse(m.mentions_json, []),
      isPinned: Boolean(m.is_pinned),
      isHelpfulAnswer: Boolean(m.is_helpful_answer),
      reactions,
      attachments: m.deleted_at ? [] : attachments,
      editedAt: m.edited_at || null,
      createdAt: m.created_at,
    };
  }

  function markChannelRead(communityId, channelId, userId) {
    const mem = getActiveMemberRow(communityId, userId);
    if (!mem || mem.membership_status !== 'ACTIVE') return;
    const reads = safeJsonParse(mem.channel_reads_json, {});
    reads[channelId] = new Date().toISOString();
    db.prepare('UPDATE community_members SET channel_reads_json = ? WHERE community_id = ? AND user_id = ?').run(
      JSON.stringify(reads),
      communityId,
      userId
    );
  }

  function listChannelMessages({
    channelId,
    viewerUser,
    limit = 40,
    before = '',
    q = '',
    parentMessageId = '',
    pinnedOnly = false,
  }) {
    const ch = db.prepare('SELECT * FROM community_channels WHERE id = ?').get(channelId);
    if (!ch) {
      const err = new Error('Channel not found.');
      err.status = 404;
      throw err;
    }

    const comm = getCommunityRowOrThrow(ch.community_id);
    const mem = getActiveMemberRow(comm.id, viewerUser.id);
    if (mem?.membership_status === 'BANNED') {
      const err = new Error('Access denied: you were banned from this community.');
      err.status = 403;
      throw err;
    }
    if (comm.visibility === 'private' && mem?.membership_status !== 'ACTIVE' && viewerUser.role !== 'compliance_admin') {
      const err = new Error('Membership required to read messages in this private community.');
      err.status = 403;
      throw err;
    }

    const blockedSet = services ? services.getBlockedIdsSet(viewerUser.id) : new Set();
    const safeLimit = Math.max(1, Math.min(80, Number(limit) || 40));

    let rows;
    if (pinnedOnly) {
      rows = db
        .prepare(
          'SELECT * FROM community_messages WHERE channel_id = ? AND is_pinned = 1 AND deleted_at IS NULL ORDER BY datetime(created_at) DESC'
        )
        .all(channelId);
    } else if (parentMessageId) {
      rows = db
        .prepare(
          'SELECT * FROM community_messages WHERE channel_id = ? AND (id = ? OR parent_message_id = ?) ORDER BY datetime(created_at) ASC'
        )
        .all(channelId, parentMessageId, parentMessageId);
    } else if (q) {
      const needle = `%${String(q).trim().toLowerCase()}%`;
      rows = db
        .prepare(
          'SELECT * FROM community_messages WHERE channel_id = ? AND deleted_at IS NULL AND LOWER(content) LIKE ? ORDER BY datetime(created_at) DESC LIMIT ?'
        )
        .all(channelId, needle, safeLimit)
        .reverse();
    } else if (before) {
      rows = db
        .prepare(
          'SELECT * FROM community_messages WHERE channel_id = ? AND datetime(created_at) < datetime(?) ORDER BY datetime(created_at) DESC LIMIT ?'
        )
        .all(channelId, before, safeLimit)
        .reverse();
    } else {
      rows = db
        .prepare(
          'SELECT * FROM community_messages WHERE channel_id = ? ORDER BY datetime(created_at) DESC LIMIT ?'
        )
        .all(channelId, safeLimit)
        .reverse();
    }

    if (mem?.membership_status === 'ACTIVE' && !before && !q) {
      markChannelRead(comm.id, channelId, viewerUser.id);
    }

    const messages = rows
      .filter((r) => !blockedSet.has(r.sender_id))
      .map((r) => formatMessageRow(r, blockedSet));

    return {
      channel: {
        id: ch.id,
        communityId: ch.community_id,
        name: ch.name,
        channelType: ch.channel_type,
        topic: ch.topic,
      },
      messages,
      hasMore: rows.length >= safeLimit,
      nextBeforeCursor: rows.length > 0 ? rows[0].created_at : null,
    };
  }

  function postChannelMessage({
    channelId,
    senderUser,
    content,
    codeLanguage = '',
    parentMessageId = null,
    replyToId = null,
    attachmentDataUrl = '',
    attachmentName = '',
  }) {
    const ch = db.prepare('SELECT * FROM community_channels WHERE id = ? AND is_archived = 0').get(channelId);
    if (!ch) {
      const err = new Error('Channel not found or archived.');
      err.status = 404;
      throw err;
    }

    const mem = requireMemberRole(ch.community_id, senderUser, ['owner', 'admin', 'moderator', 'member']);

    // Announcement channels only allow owner/admin/moderator to post!
    if (ch.channel_type === 'announcement' && !['owner', 'admin', 'moderator'].includes(mem.role)) {
      const err = new Error('Only community owners, admins, and moderators can post in #announcements.');
      err.status = 403;
      err.code = 'ANNOUNCEMENT_CHANNEL_RESTRICTED';
      throw err;
    }

    const cleanContent = String(content || '').trim();
    if (!cleanContent && !attachmentDataUrl) {
      const err = new Error('Message content or validated attachment is required.');
      err.status = 400;
      throw err;
    }

    if (cleanContent) {
      const safety = evaluateTeenSafetyFilter(cleanContent);
      if (!safety.allowed) {
        const err = new Error(safety.reason);
        err.status = 422;
        err.code = safety.code;
        throw err;
      }
    }

    // Anti-spam burst & duplicate message detector
    const nowMs = Date.now();
    const prevSpam = spamTracker.get(senderUser.id) || {
      lastText: '',
      lastAt: 0,
      recentTimestamps: [],
    };
    const recentWindow = prevSpam.recentTimestamps.filter((t) => nowMs - t < 5000);
    if (recentWindow.length >= 6) {
      const err = new Error('Slow down! Anti-spam protection paused rapid message flooding.');
      err.status = 429;
      err.code = 'SPAM_BURST_DETECTED';
      throw err;
    }
    if (cleanContent && prevSpam.lastText === cleanContent && nowMs - prevSpam.lastAt < 6000) {
      const err = new Error('Duplicate message detected — avoid sending identical messages repeatedly.');
      err.status = 429;
      err.code = 'DUPLICATE_SPAM_BLOCKED';
      throw err;
    }
    recentWindow.push(nowMs);
    spamTracker.set(senderUser.id, {
      lastText: cleanContent,
      lastAt: nowMs,
      recentTimestamps: recentWindow,
    });

    // Optional strict magic-byte validated attachment
    let savedMedia = null;
    if (attachmentDataUrl && services) {
      savedMedia = services.saveUploadedMedia({
        userId: senderUser.id,
        dataUrlOrBuffer: attachmentDataUrl,
        purpose: 'post',
      });
    }

    const inlineMentions = Array.from(
      new Set((cleanContent.match(/@[a-zA-Z0-9_.]{3,24}/g) || []).map((m) => m.toLowerCase()))
    ).slice(0, 10);

    const msgId = `cmsg_${randomBytes(6).toString('hex')}`;
    const nowIso = new Date(nowMs).toISOString();
    const avatar = senderUser.profile.avatarUrl || senderUser.profile.avatarPreset || 'violet-coder';

    db.prepare(`
      INSERT INTO community_messages (
        id, community_id, channel_id, sender_id, sender_name, sender_handle, sender_avatar, sender_role,
        parent_message_id, reply_to_id, content, code_language, mentions_json, is_pinned, is_helpful_answer, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?)
    `).run(
      msgId,
      ch.community_id,
      ch.id,
      senderUser.id,
      senderUser.fullName,
      `@${senderUser.username}`,
      avatar,
      mem.role,
      parentMessageId || null,
      replyToId || null,
      cleanContent || `Shared attachment: ${attachmentName || 'media'}`,
      String(codeLanguage || '').trim().slice(0, 24),
      JSON.stringify(inlineMentions),
      nowIso
    );

    if (savedMedia) {
      db.prepare(`
        INSERT INTO message_attachments (id, message_id, uploader_id, file_url, file_name, mime_type, byte_size, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        `att_${randomBytes(6).toString('hex')}`,
        msgId,
        senderUser.id,
        savedMedia.url,
        String(attachmentName || savedMedia.filename).slice(0, 80),
        savedMedia.mimeType,
        savedMedia.byteSize,
        nowIso
      );
    }

    db.prepare('UPDATE communities SET last_activity_at = ? WHERE id = ?').run(nowIso, ch.community_id);
    markChannelRead(ch.community_id, ch.id, senderUser.id);

    // Notify @mentioned active members
    for (const handle of inlineMentions) {
      const uname = handle.replace(/^@/, '');
      const u = db
        .prepare("SELECT id FROM users WHERE LOWER(username) = ? AND account_status = 'ACTIVE'")
        .get(uname);
      if (u && u.id !== senderUser.id && (!services || !services.isEitherBlocked(senderUser.id, u.id))) {
        const inComm = getActiveMemberRow(ch.community_id, u.id);
        if (inComm?.membership_status === 'ACTIVE' && createNotification) {
          createNotification({
            userId: u.id,
            type: 'community_mention',
            title: `@${senderUser.username} mentioned you in #${ch.name}`,
            detail: cleanContent.slice(0, 100),
            targetRoute: 'communities',
          });
        }
      }
    }

    const row = db.prepare('SELECT * FROM community_messages WHERE id = ?').get(msgId);
    const formatted = formatMessageRow(row);
    broadcastToCommunity(ch.community_id, 'message.created', { message: formatted }, senderUser.id);
    return formatted;
  }

  function editChannelMessage({ messageId, editorUser, content }) {
    const row = db.prepare('SELECT * FROM community_messages WHERE id = ?').get(messageId);
    if (!row || row.deleted_at) {
      const err = new Error('Message not found.');
      err.status = 404;
      throw err;
    }
    if (row.sender_id !== editorUser.id) {
      const err = new Error('You can only edit your own messages.');
      err.status = 403;
      throw err;
    }
    const safety = evaluateTeenSafetyFilter(content);
    if (!safety.allowed) {
      const err = new Error(safety.reason);
      err.status = 422;
      throw err;
    }
    const nowIso = new Date().toISOString();
    db.prepare('UPDATE community_messages SET content = ?, edited_at = ? WHERE id = ?').run(
      String(content).trim(),
      nowIso,
      messageId
    );
    const updated = formatMessageRow(db.prepare('SELECT * FROM community_messages WHERE id = ?').get(messageId));
    broadcastToCommunity(row.community_id, 'message.updated', { message: updated }, editorUser.id);
    return updated;
  }

  function deleteChannelMessage({ messageId, actorUser }) {
    const row = db.prepare('SELECT * FROM community_messages WHERE id = ?').get(messageId);
    if (!row) {
      const err = new Error('Message not found.');
      err.status = 404;
      throw err;
    }
    const mem = getActiveMemberRow(row.community_id, actorUser.id);
    const isMod =
      actorUser.role === 'compliance_admin' ||
      (mem?.membership_status === 'ACTIVE' && ['owner', 'admin', 'moderator'].includes(mem.role));

    if (row.sender_id !== actorUser.id && !isMod) {
      const err = new Error('Only the message author or a community moderator can delete this message.');
      err.status = 403;
      throw err;
    }

    const nowIso = new Date().toISOString();
    db.prepare('UPDATE community_messages SET deleted_at = ?, is_pinned = 0 WHERE id = ?').run(
      nowIso,
      messageId
    );
    broadcastToCommunity(row.community_id, 'message.deleted', {
      messageId,
      channelId: row.channel_id,
    });
    return { deleted: true, messageId };
  }

  function toggleReaction({ messageId, user, emoji }) {
    const row = db.prepare('SELECT * FROM community_messages WHERE id = ? AND deleted_at IS NULL').get(messageId);
    if (!row) {
      const err = new Error('Message not found.');
      err.status = 404;
      throw err;
    }
    requireMemberRole(row.community_id, user, ['owner', 'admin', 'moderator', 'member']);
    const cleanEmoji = String(emoji || '🔥').trim().slice(0, 16);

    const existing = db
      .prepare('SELECT 1 FROM message_reactions WHERE message_id = ? AND user_id = ? AND emoji = ?')
      .get(messageId, user.id, cleanEmoji);

    if (existing) {
      db.prepare('DELETE FROM message_reactions WHERE message_id = ? AND user_id = ? AND emoji = ?').run(
        messageId,
        user.id,
        cleanEmoji
      );
    } else {
      db.prepare('INSERT INTO message_reactions (message_id, user_id, emoji, created_at) VALUES (?, ?, ?, ?)').run(
        messageId,
        user.id,
        cleanEmoji,
        new Date().toISOString()
      );
    }

    const updated = formatMessageRow(row);
    broadcastToCommunity(row.community_id, 'message.reaction', { message: updated });
    return updated;
  }

  function togglePinMessage({ messageId, actorUser }) {
    const row = db.prepare('SELECT * FROM community_messages WHERE id = ? AND deleted_at IS NULL').get(messageId);
    if (!row) {
      const err = new Error('Message not found.');
      err.status = 404;
      throw err;
    }
    requireMemberRole(row.community_id, actorUser, ['owner', 'admin', 'moderator']);
    const nextPin = row.is_pinned ? 0 : 1;
    db.prepare('UPDATE community_messages SET is_pinned = ? WHERE id = ?').run(nextPin, messageId);
    const updated = formatMessageRow(db.prepare('SELECT * FROM community_messages WHERE id = ?').get(messageId));
    broadcastToCommunity(row.community_id, 'message.pinned', { message: updated });
    return updated;
  }

  /**
   * Deep Cross-Module Integration (Communities <-> Toins Economy):
   * Marking a peer's reply as a Helpful Answer in #questions awards +10 Ƭ (`HELP_STUDENT`)!
   */
  function markMessageHelpfulAndReward({ messageId, actorUser }) {
    const row = db.prepare('SELECT * FROM community_messages WHERE id = ? AND deleted_at IS NULL').get(messageId);
    if (!row) {
      const err = new Error('Message not found.');
      err.status = 404;
      throw err;
    }
    if (row.sender_id === actorUser.id) {
      const err = new Error('You cannot mark your own message as a helpful answer.');
      err.status = 400;
      throw err;
    }

    const mem = requireMemberRole(row.community_id, actorUser, ['owner', 'admin', 'moderator', 'member']);
    const parentMsg = row.parent_message_id
      ? db.prepare('SELECT sender_id FROM community_messages WHERE id = ?').get(row.parent_message_id)
      : null;

    const isQuestionAsker = parentMsg && parentMsg.sender_id === actorUser.id;
    const isMod = ['owner', 'admin', 'moderator'].includes(mem.role) || actorUser.role === 'compliance_admin';

    if (!isQuestionAsker && !isMod) {
      const err = new Error('Only the question author or a community moderator can mark a helpful answer.');
      err.status = 403;
      throw err;
    }

    db.prepare('UPDATE community_messages SET is_helpful_answer = 1 WHERE id = ?').run(messageId);

    let rewardResult = null;
    if (toinsService) {
      try {
        rewardResult = toinsService.awardVerifiedReward({
          userId: row.sender_id,
          ruleCode: 'HELP_STUDENT',
          sourceRef: `helpful_msg:${messageId}`,
          sourceEvent: `Helpful peer answer verified by @${actorUser.username}`,
          verifierType: 'moderator_approval',
        });
      } catch {
        // Ignore if already rewarded or daily cap reached
      }
    }

    const updated = formatMessageRow(db.prepare('SELECT * FROM community_messages WHERE id = ?').get(messageId));
    broadcastToCommunity(row.community_id, 'message.updated', { message: updated });
    return { message: updated, rewardResult, rewardAwarded: rewardResult };
  }

  function emitTyping({ channelId, user }) {
    const ch = db.prepare('SELECT * FROM community_channels WHERE id = ?').get(channelId);
    if (!ch) return { ok: false };
    const mem = getActiveMemberRow(ch.community_id, user.id);
    if (!mem || mem.membership_status !== 'ACTIVE') return { ok: false };
    broadcastToCommunity(
      ch.community_id,
      'channel.typing',
      {
        channelId,
        userId: user.id,
        username: user.username,
        fullName: user.fullName,
      },
      user.id
    );
    return { ok: true };
  }

  function submitCommunityReport({
    reporterUser,
    communityId,
    messageId = null,
    targetUserId = null,
    reasonCategory,
    details = '',
  }) {
    const comm = getCommunityRowOrThrow(communityId);
    const cleanReason = String(reasonCategory || '').trim().slice(0, 80);
    if (!cleanReason) {
      const err = new Error('Report reason is required.');
      err.status = 400;
      throw err;
    }

    let resolvedTargetUser = targetUserId;
    if (messageId) {
      const msg = db
        .prepare('SELECT * FROM community_messages WHERE id = ? AND community_id = ?')
        .get(messageId, comm.id);
      if (!msg) {
        const err = new Error('Reported message not found in this community.');
        err.status = 404;
        throw err;
      }
      resolvedTargetUser = resolvedTargetUser || msg.sender_id;
    }

    const reportId = `crpt_${randomBytes(6).toString('hex')}`;
    const nowIso = new Date().toISOString();

    db.prepare(`
      INSERT INTO community_reports (
        id, reporter_id, community_id, message_id, target_user_id, reason_category, details, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'OPEN', ?)
    `).run(
      reportId,
      reporterUser.id,
      comm.id,
      messageId || null,
      resolvedTargetUser || null,
      cleanReason,
      String(details || '').trim().slice(0, 500),
      nowIso
    );

    if (engine) {
      engine.writeAuditLog({
        userReference: reporterUser.id,
        eventType: 'COMMUNITY_REPORT_SUBMITTED',
        eventStatus: 'OPEN',
        actorRole: 'student',
        metadata: { reportId, communityId: comm.id, messageId, reasonCategory: cleanReason },
      });
    }

    return { reportId, status: 'OPEN', createdAt: nowIso };
  }

  function listCommunityReports({ communityId = null, actorUser }) {
    if (communityId) {
      requireMemberRole(communityId, actorUser, ['owner', 'admin', 'moderator']);
      return db
        .prepare(
          `SELECT r.*, u.username AS reporter_username, m.content AS message_excerpt
           FROM community_reports r
           LEFT JOIN users u ON u.id = r.reporter_id
           LEFT JOIN community_messages m ON m.id = r.message_id
           WHERE r.community_id = ?
           ORDER BY datetime(r.created_at) DESC LIMIT 60`
        )
        .all(communityId);
    }

    if (actorUser.role !== 'compliance_admin') {
      const err = new Error('Platform-wide community report queue requires compliance_admin.');
      err.status = 403;
      throw err;
    }

    return db
      .prepare(
        `SELECT r.*, c.name AS community_name, u.username AS reporter_username, m.content AS message_excerpt
         FROM community_reports r
         LEFT JOIN communities c ON c.id = r.community_id
         LEFT JOIN users u ON u.id = r.reporter_id
         LEFT JOIN community_messages m ON m.id = r.message_id
         ORDER BY datetime(r.created_at) DESC LIMIT 100`
      )
      .all();
  }

  function resolveCommunityReport({
    reportId,
    actorUser,
    status, // 'ACTIONED' | 'DISMISSED'
    resolutionNote = '',
    deleteMessage = false,
    banAuthor = false,
  }) {
    const rpt = db.prepare('SELECT * FROM community_reports WHERE id = ?').get(reportId);
    if (!rpt) {
      const err = new Error('Community report not found.');
      err.status = 404;
      throw err;
    }
    requireMemberRole(rpt.community_id, actorUser, ['owner', 'admin', 'moderator']);

    const finalStatus = status === 'DISMISSED' ? 'DISMISSED' : 'ACTIONED';
    const nowIso = new Date().toISOString();

    db.prepare(`
      UPDATE community_reports
      SET status = ?, reviewed_by = ?, resolution_note = ?, reviewed_at = ?
      WHERE id = ?
    `).run(finalStatus, actorUser.username, String(resolutionNote || '').slice(0, 300), nowIso, reportId);

    if (finalStatus === 'ACTIONED') {
      if (deleteMessage && rpt.message_id) {
        db.prepare('UPDATE community_messages SET deleted_at = ?, is_pinned = 0 WHERE id = ?').run(
          nowIso,
          rpt.message_id
        );
      }
      if (banAuthor && rpt.target_user_id) {
        db.prepare(
          "UPDATE community_members SET membership_status = 'BANNED' WHERE community_id = ? AND user_id = ? AND role != 'owner'"
        ).run(rpt.community_id, rpt.target_user_id);
      }
    }

    db.prepare(`
      INSERT INTO moderation_actions (id, actor_id, actor_role, target_type, target_id, action_type, reason, metadata_json, created_at)
      VALUES (?, ?, ?, 'community_report', ?, ?, ?, ?, ?)
    `).run(
      `mod_${randomBytes(6).toString('hex')}`,
      actorUser.id,
      actorUser.role || 'moderator',
      reportId,
      `RESOLVE_${finalStatus}`,
      resolutionNote,
      JSON.stringify({ deleteMessage, banAuthor }),
      nowIso
    );

    return db.prepare('SELECT * FROM community_reports WHERE id = ?').get(reportId);
  }

  return {
    subscribeStream,
    broadcastToCommunity,
    getUserCommunityBadge,
    listDashboard,
    createCommunity,
    getCommunityDetail,
    joinCommunity,
    leaveCommunity,
    manageMemberRoleOrApproval,
    createChannel,
    updateChannel,
    listChannelMessages,
    postChannelMessage,
    editChannelMessage,
    deleteChannelMessage,
    toggleReaction,
    togglePinMessage,
    markMessageHelpfulAndReward,
    emitTyping,
    submitCommunityReport,
    listCommunityReports,
    resolveCommunityReport,
  };
}
