import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashPassword, normalizeEmail, normalizeMobile } from '../backend/security.mjs';
import {
  SEED_PEER_USERS,
  SEED_OPPORTUNITIES,
  SEED_COURSES,
  SEED_CHAT_THREADS,
  SEED_MESSAGES,
} from './seed_data.mjs';
import {
  DEFAULT_REWARD_RULES,
  DEFAULT_SHOP_CATEGORIES,
  SEED_COMMUNITIES,
  SEED_DIGITAL_PRODUCTS,
  SEED_PHYSICAL_PRODUCTS,
} from './ecosystem_seed_data.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MIGRATION_001_PATH = path.join(__dirname, 'sqlite', 'migrations', '001_signzy_verification_schema.sql');
const MIGRATION_002_PATH = path.join(__dirname, 'sqlite', 'migrations', '002_full_platform_domains.sql');
const MIGRATION_003_PATH = path.join(__dirname, 'sqlite', 'migrations', '003_media_safety_and_lifecycle.sql');
const MIGRATION_004_PATH = path.join(__dirname, 'sqlite', 'migrations', '004_communities_toins_shop.sql');

function ensureColumn(db, tableName, columnName, columnDef) {
  const cols = db.prepare(`PRAGMA table_info(${tableName})`).all();
  if (!cols.some((c) => c.name === columnName)) {
    db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${columnDef}`);
  }
}

export function initializeDatabase({ dbPath, cryptoCtx, seedDemo = true }) {
  if (dbPath && dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = DELETE;');
  db.exec('PRAGMA foreign_keys = ON;');

  // If upgrading an existing legacy users table, add verification columns BEFORE index creation
  const existingUsersTable = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'users'")
    .get();
  if (existingUsersTable) {
    ensureColumn(db, 'users', 'email_lookup_hash', 'TEXT');
    ensureColumn(db, 'users', 'mobile', "TEXT NOT NULL DEFAULT ''");
    ensureColumn(db, 'users', 'mobile_lookup_hash', 'TEXT');
    ensureColumn(db, 'users', 'declared_dob', "TEXT NOT NULL DEFAULT ''");
    ensureColumn(db, 'users', 'verified_age_band', "TEXT NOT NULL DEFAULT 'UNVERIFIED'");
    ensureColumn(db, 'users', 'account_status', "TEXT NOT NULL DEFAULT 'PENDING_VERIFICATION'");
    ensureColumn(db, 'users', 'role', "TEXT NOT NULL DEFAULT 'student'");
  }

  // Run Migration 001: Signzy Verification & Parental Consent Schema
  db.exec(fs.readFileSync(MIGRATION_001_PATH, 'utf8'));

  // Ensure TeenStack social/profile columns exist on users
  ensureColumn(db, 'users', 'phone', "TEXT DEFAULT ''");
  ensureColumn(db, 'users', 'dob', "TEXT DEFAULT ''");
  ensureColumn(db, 'users', 'age', 'INTEGER DEFAULT 16');
  ensureColumn(db, 'users', 'marketing_opt_in', 'INTEGER DEFAULT 0');
  ensureColumn(db, 'users', 'onboarding_step', 'INTEGER DEFAULT 1');
  ensureColumn(db, 'users', 'onboarding_completed', 'INTEGER DEFAULT 0');
  ensureColumn(db, 'users', 'profile_json', "TEXT DEFAULT '{}'");
  ensureColumn(db, 'users', 'last_active_at', "TEXT DEFAULT ''");

  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lookup_unique
    ON users(email_lookup_hash) WHERE email_lookup_hash IS NOT NULL;
  `);

  // Base social tables (must exist before Migration 002 foreign keys reference `posts`)
  db.exec(`
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'student',
      expires_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS posts (
      id TEXT PRIMARY KEY,
      author_id TEXT NOT NULL,
      author_name TEXT NOT NULL,
      author_handle TEXT NOT NULL,
      author_school TEXT NOT NULL,
      author_avatar TEXT NOT NULL,
      category TEXT NOT NULL,
      title TEXT DEFAULT '',
      content TEXT NOT NULL,
      media_type TEXT DEFAULT 'none',
      media_meta TEXT DEFAULT '{}',
      skill_tags TEXT DEFAULT '[]',
      likes_count INTEGER DEFAULT 0,
      comments_json TEXT DEFAULT '[]',
      shares_count INTEGER DEFAULT 0,
      views_count INTEGER DEFAULT 0,
      expires_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_interactions (
      user_id TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      meta_json TEXT DEFAULT '{}',
      PRIMARY KEY (user_id, target_type, target_id)
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      thread_id TEXT NOT NULL,
      sender_id TEXT NOT NULL,
      sender_name TEXT NOT NULL,
      text TEXT NOT NULL,
      attachment_json TEXT DEFAULT 'null',
      created_at TEXT NOT NULL
    );
  `);

  ensureColumn(db, 'sessions', 'role', "TEXT NOT NULL DEFAULT 'student'");
  ensureColumn(db, 'sessions', 'created_at', "TEXT DEFAULT ''");
  ensureColumn(db, 'sessions', 'user_agent', "TEXT DEFAULT ''");
  ensureColumn(db, 'posts', 'views_count', 'INTEGER DEFAULT 0');
  ensureColumn(db, 'posts', 'expires_at', 'TEXT');

  // Run Migration 002: Full Platform Relational Domains
  db.exec(fs.readFileSync(MIGRATION_002_PATH, 'utf8'));

  // Run Migration 003: Media Assets, User Blocks & Safety Moderation
  db.exec(fs.readFileSync(MIGRATION_003_PATH, 'utf8'));

  // Run Migration 004: Communities, Toins Virtual Economy & Unified Shop
  db.exec(fs.readFileSync(MIGRATION_004_PATH, 'utf8'));

  // Always seed baseline configurable Toins reward rules, economy caps, and shop category taxonomy
  seedBaselineEconomyAndCategories(db);

  // Purge legacy demo student account (`usr-demo-arav`) if present in an upgraded database
  const legacyDemo = db.prepare("SELECT id FROM users WHERE id = 'usr-demo-arav'").get();
  if (legacyDemo) {
    db.exec(`
      UPDATE communities SET owner_id = 'peer-maya' WHERE owner_id = 'usr-demo-arav';
      DELETE FROM sessions WHERE user_id = 'usr-demo-arav';
      DELETE FROM equipped_cosmetics WHERE user_id = 'usr-demo-arav';
      DELETE FROM digital_inventory WHERE user_id = 'usr-demo-arav';
      DELETE FROM reward_verifications WHERE user_id = 'usr-demo-arav';
      DELETE FROM reward_claims WHERE user_id = 'usr-demo-arav';
      DELETE FROM reward_events WHERE user_id = 'usr-demo-arav';
      DELETE FROM toins_transactions WHERE user_id = 'usr-demo-arav';
      DELETE FROM toins_wallets WHERE user_id = 'usr-demo-arav';
      DELETE FROM community_members WHERE user_id = 'usr-demo-arav';
      DELETE FROM community_messages WHERE sender_id = 'usr-demo-arav';
      DELETE FROM course_module_progress WHERE user_id = 'usr-demo-arav';
      DELETE FROM chat_participants WHERE user_id = 'usr-demo-arav';
      DELETE FROM messages WHERE sender_id = 'usr-demo-arav';
      DELETE FROM notifications WHERE user_id = 'usr-demo-arav';
      DELETE FROM friendships WHERE user_id = 'usr-demo-arav' OR friend_id = 'usr-demo-arav';
      DELETE FROM student_projects WHERE user_id = 'usr-demo-arav';
      DELETE FROM student_achievements WHERE user_id = 'usr-demo-arav';
      DELETE FROM users WHERE id = 'usr-demo-arav';
    `);
  }

  // Upgrade any pre-existing legacy rows so PII is encrypted at rest and lookup hashes are populated
  const allUsers = db.prepare('SELECT * FROM users').all();
  for (const row of allUsers) {
    const rawEmail = cryptoCtx.decryptPII(row.email);
    const rawMobile = cryptoCtx.decryptPII(row.mobile || row.phone || '');
    const rawDob = cryptoCtx.decryptPII(row.declared_dob || row.dob || '');
    const emailHash = cryptoCtx.blindIndex('email', normalizeEmail(rawEmail));
    const mobileHash = cryptoCtx.blindIndex('mobile', normalizeMobile(rawMobile));
    const encEmail = cryptoCtx.encryptPII(normalizeEmail(rawEmail));
    const encMobile = rawMobile ? cryptoCtx.encryptPII(rawMobile) : '';
    const encDob = rawDob ? cryptoCtx.encryptPII(rawDob) : '';
    const isSeededAccount = row.id.startsWith('peer-');
    const nextStatus =
      isSeededAccount && !cryptoCtx.isProd
        ? 'ACTIVE'
        : row.account_status || 'PENDING_VERIFICATION';
    const nextBand =
      isSeededAccount && !cryptoCtx.isProd
        ? row.age >= 18
          ? 'VERIFIED_18_PLUS'
          : 'VERIFIED_13_17'
        : row.verified_age_band || 'UNVERIFIED';

    db.prepare(`
      UPDATE users
      SET email = ?, email_lookup_hash = ?, mobile = ?, mobile_lookup_hash = ?,
          declared_dob = ?, phone = '', dob = '', account_status = ?, verified_age_band = ?
      WHERE id = ?
    `).run(encEmail, emailHash, encMobile, mobileHash, encDob, nextStatus, nextBand, row.id);
  }

  // Seed relational catalog & demo ecosystem when enabled
  if (seedDemo) {
    seedFullPlatformEcosystem(db, cryptoCtx);
  }

  return db;
}

function seedFullPlatformEcosystem(db, cryptoCtx) {
  const nowIso = new Date().toISOString();

  // 1. Seed 5 Verified Peer Students (in non-prod)
  if (!cryptoCtx.isProd) {
    // Seed the 5 Peer Students as real relational rows in `users`, `student_projects`, `student_achievements`
    for (const peer of SEED_PEER_USERS) {
      const exists = db.prepare('SELECT id FROM users WHERE id = ?').get(peer.id);
      if (!exists) {
        const peerProfile = {
          subjects: ['Computer Science', 'STEM'],
          educationLevel: 'High School Student',
          school: peer.school,
          headline: peer.headline,
          baseMutuals: peer.baseMutuals,
          online: peer.online,
          careerInterests: [peer.headline],
          skills: peer.skills,
          generatedTags: peer.tags,
          experienceYears: 2,
          projectsCompleted: peer.projects.length,
          ratePerProject: '₹10,000 / project',
          targetClients: 'Student teams',
          achievements: peer.achievements,
          competitions: [],
          careerAim: peer.bio,
          desiredField: peer.headline,
          skillsToLearn: [],
          avatarUrl: '',
          avatarPreset: peer.avatarPreset,
          bio: peer.bio,
          portfolioUrl: peer.projects[0]?.link || 'https://teenstack.dev',
          portfolioProjects: peer.projects,
          privacy: {
            profileVisibility: 'students_only',
            dmPermission: 'verified_students',
            hideContactInfo: true,
            guardianEmail: '',
            contentSafetyFilter: true,
          },
        };

        db.prepare(`
          INSERT INTO users (
            id, full_name, username, email, email_lookup_hash, mobile, mobile_lookup_hash,
            password_hash, declared_dob, verified_age_band, account_status, role,
            age, marketing_opt_in, onboarding_step, onboarding_completed, profile_json, last_active_at, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', 'student', ?, 0, 5, 1, ?, ?, ?)
        `).run(
          peer.id,
          peer.fullName,
          peer.username,
          cryptoCtx.encryptPII(peer.email),
          cryptoCtx.blindIndex('email', normalizeEmail(peer.email)),
          cryptoCtx.encryptPII(peer.mobile),
          cryptoCtx.blindIndex('mobile', normalizeMobile(peer.mobile)),
          hashPassword('TeenStackPeer@2026'),
          cryptoCtx.encryptPII(peer.dob),
          peer.age >= 18 ? 'VERIFIED_18_PLUS' : 'VERIFIED_13_17',
          peer.age,
          JSON.stringify(peerProfile),
          peer.online ? nowIso : new Date(Date.now() - 3600_000 * 5).toISOString(),
          nowIso
        );
      }
    }

    // Backfill normalized `student_projects` and `student_achievements` from `users.profile_json` if empty
    const projCount = db.prepare('SELECT COUNT(*) as c FROM student_projects').get().c;
    if (projCount === 0) {
      const insertProj = db.prepare(`
        INSERT OR IGNORE INTO student_projects (id, user_id, title, summary, link, tag, featured, created_at)
        VALUES (?, ?, ?, ?, ?, ?, 1, ?)
      `);
      const insertAch = db.prepare(`
        INSERT OR IGNORE INTO student_achievements (id, user_id, title, issuer, verified, created_at)
        VALUES (?, ?, ?, 'TeenStack Verified Network', 1, ?)
      `);
      const usersRows = db.prepare("SELECT id, profile_json FROM users WHERE account_status = 'ACTIVE'").all();
      for (const u of usersRows) {
        let prof = {};
        try {
          prof = JSON.parse(u.profile_json || '{}');
        } catch {
          prof = {};
        }
        for (const pr of prof.portfolioProjects || []) {
          insertProj.run(
            `${u.id}-${pr.id}`,
            u.id,
            pr.title,
            pr.summary || '',
            pr.link || '',
            pr.tag || 'Build',
            nowIso
          );
        }
        const allAchs = [...(prof.achievements || []), ...(prof.competitions || [])];
        allAchs.forEach((title, i) => {
          insertAch.run(`ach-${u.id}-${i}`, u.id, title, nowIso);
        });
      }
    }

    // Seed initial mutual friendships graph if empty
    const friendCount = db.prepare('SELECT COUNT(*) as c FROM friendships').get().c;
    if (friendCount === 0) {
      const pairs = [
        ['peer-maya', 'peer-rohan'],
        ['peer-maya', 'peer-ananya'],
        ['peer-rohan', 'peer-kai'],
        ['peer-zara', 'peer-maya'],
      ];
      const insF = db.prepare(
        "INSERT OR IGNORE INTO friendships (user_id, friend_id, status, created_at) VALUES (?, ?, 'ACCEPTED', ?)"
      );
      for (const [a, b] of pairs) {
        const aExists = db.prepare('SELECT id FROM users WHERE id = ?').get(a);
        const bExists = db.prepare('SELECT id FROM users WHERE id = ?').get(b);
        if (aExists && bExists) {
          insF.run(a, b, nowIso);
          insF.run(b, a, nowIso);
        }
      }
    }
  }

  // 2. Seed Posts & Normalized Comments if empty
  const postCount = db.prepare('SELECT COUNT(*) as c FROM posts').get().c;
  if (postCount === 0) {
    const seedPosts = [
      {
        id: 'post-solaris-1',
        author_id: 'peer-maya',
        author_name: 'Maya Lin',
        author_handle: '@mayalin_gfx',
        author_school: 'Bayview Arts & Tech · 17',
        author_avatar: 'cyan-creator',
        category: 'project',
        title: 'Solaris Horizon — Real-Time 3D Terrain & Atmospheric Shader v2.0',
        content:
          'Finally shipped v2 of our interactive physics & terrain renderer! Students can tweak sun elevation, atmospheric scattering, and ridge erosion live at 60fps. Looking for 2 UI/audio collaborators before Winter Youth Demo Day.',
        media_type: 'image',
        media_meta: JSON.stringify({
          imageUrl: 'images/posts/shader-desk.jpg',
          topic: 'WebGL & Shaders',
          attachedLink: 'https://solaris.teenstack.dev',
          taggedPeople: ['@arav_dev', '@ananya_ux'],
        }),
        skill_tags: JSON.stringify(['WebGL', 'Shaders', 'PhysicsSim', 'TypeScript']),
        likes_count: 284,
        comments: [
          {
            id: 'c1',
            authorId: 'peer-rohan',
            author: 'Rohan Mehta',
            avatar: 'blue-builder',
            text: 'The dual-monitor shader viewport looks crisp! Down to wire spatial synth audio.',
            time: '18m ago',
          },
          {
            id: 'c2',
            authorId: 'peer-zara',
            author: 'Zara Al-Mansoor',
            avatar: 'amber-innovator',
            text: 'Tested this in AP Environmental Science today—ran super smoothly.',
            time: '9m ago',
          },
        ],
        shares_count: 34,
        created_at: new Date(Date.now() - 1000 * 60 * 35).toISOString(),
      },
      {
        id: 'post-rohan-2',
        author_id: 'peer-rohan',
        author_name: 'Rohan Mehta',
        author_handle: '@rohan_builds',
        author_school: 'Delhi Public STEM · 16',
        author_avatar: 'blue-builder',
        category: 'achievement',
        title: 'Won 1st Place Hardware Track @ Youth Climate Hack!',
        content:
          '48 hours, 3 burned-out sensors, and 1 working autonomous water-quality rover! Built an under-₹5,500 solar sensor pod that maps lake turbidity and streams live telemetry.',
        media_type: 'image',
        media_meta: JSON.stringify({
          imageUrl: 'images/posts/hackathon-win.jpg',
          topic: 'Robotics',
          taggedPeople: ['@kai_systems'],
        }),
        skill_tags: JSON.stringify(['Robotics', 'EmbeddedCPP', 'ClimateTech', 'Hardware']),
        likes_count: 412,
        comments: [
          {
            id: 'c3',
            authorId: 'peer-kai',
            author: 'Kai Nakamura',
            avatar: 'emerald-scholar',
            text: 'Under ₹5,500 BOM is wild—congrats on taking 1st place!',
            time: '1h ago',
          },
        ],
        shares_count: 58,
        created_at: new Date(Date.now() - 1000 * 60 * 110).toISOString(),
      },
      {
        id: 'post-rover-field',
        author_id: 'peer-rohan',
        author_name: 'Rohan Mehta',
        author_handle: '@rohan_builds',
        author_school: 'Delhi Public STEM · 16',
        author_avatar: 'blue-builder',
        category: 'reel',
        title: 'Field Test #4 — AquaPulse Autonomous Solar Rover on the Lake',
        content:
          'Early morning lake test before first period! Live dissolved-oxygen and turbidity packets held a steady link at 180 meters from the dock.',
        media_type: 'video_showcase',
        media_meta: JSON.stringify({
          createType: 'reel',
          topic: 'Field Robotics',
          imageUrl: 'images/posts/rover-lake.jpg',
          attachedLink: 'https://aquapulse.teenstack.dev',
        }),
        skill_tags: JSON.stringify(['IoT', 'SolarHardware', 'Python', 'FieldRobotics']),
        likes_count: 319,
        comments: [],
        shares_count: 27,
        created_at: new Date(Date.now() - 1000 * 60 * 220).toISOString(),
      },
      {
        id: 'post-zara-3',
        author_id: 'peer-zara',
        author_name: 'Zara Al-Mansoor',
        author_handle: '@zara_ml',
        author_school: 'Oakridge International · 18',
        author_avatar: 'amber-innovator',
        category: 'tutorial',
        title: 'Microfluidic Assay + Neural Cellular Automata Lab Notes',
        content:
          'Paired our wet-lab microfluidic fluorescence imaging with a 300-line PyTorch cellular automata model to predict pattern regeneration. Open-sourced the full notebook for AP Bio & ISEF students!',
        media_type: 'image',
        media_meta: JSON.stringify({
          imageUrl: 'images/teens/biotech-scientist.jpg',
          topic: 'AI & BioML',
          attachedLink: 'https://morphocell.teenstack.dev',
        }),
        skill_tags: JSON.stringify(['BioInformatics', 'PyTorch', 'WetLab', 'OpenScience']),
        likes_count: 246,
        comments: [],
        shares_count: 51,
        created_at: new Date(Date.now() - 1000 * 60 * 340).toISOString(),
      },
      {
        id: 'post-ananya-4',
        author_id: 'peer-ananya',
        author_name: 'Ananya Iyer',
        author_handle: '@ananya_ux',
        author_school: 'Meridian Design High · 16',
        author_avatar: 'visual-creator',
        category: 'project',
        title: 'Spatial Pen-Display UI Kit & Tactile Vector Brushes',
        content:
          'Prototyping custom pressure-sensitive vector ribbon brushes and accessible high-contrast UI tokens in our studio tonight. Open to design-system collabs!',
        media_type: 'image',
        media_meta: JSON.stringify({
          imageUrl: 'images/posts/braille-app.jpg',
          topic: 'UI/UX Design',
        }),
        skill_tags: JSON.stringify(['DesignSystems', 'UIUX', '3DArt', 'Accessibility']),
        likes_count: 198,
        comments: [],
        shares_count: 24,
        created_at: new Date(Date.now() - 1000 * 60 * 520).toISOString(),
      },
    ];

    const insertPost = db.prepare(`
      INSERT INTO posts (id, author_id, author_name, author_handle, author_school, author_avatar, category, title, content, media_type, media_meta, skill_tags, likes_count, comments_json, shares_count, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertComment = db.prepare(`
      INSERT OR IGNORE INTO post_comments (id, post_id, author_id, author_name, author_avatar, text, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    for (const p of seedPosts) {
      insertPost.run(
        p.id,
        p.author_id,
        p.author_name,
        p.author_handle,
        p.author_school,
        p.author_avatar,
        p.category,
        p.title,
        p.content,
        p.media_type,
        p.media_meta,
        p.skill_tags,
        p.likes_count,
        JSON.stringify(p.comments),
        p.shares_count,
        p.created_at
      );
      for (const c of p.comments) {
        insertComment.run(c.id, p.id, c.authorId, c.author, c.avatar, c.text, p.created_at);
      }
    }
  }

  // 3. Seed Opportunities
  const oppCount = db.prepare('SELECT COUNT(*) as c FROM opportunities').get().c;
  if (oppCount === 0) {
    const insOpp = db.prepare(`
      INSERT INTO opportunities (id, title, organization, type, deadline, mode, reward, age_range, skills_json, description, featured, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const o of SEED_OPPORTUNITIES) {
      insOpp.run(
        o.id,
        o.title,
        o.organization,
        o.type,
        o.deadline,
        o.mode,
        o.reward,
        o.ageRange,
        JSON.stringify(o.skills),
        o.description,
        o.featured,
        nowIso
      );
    }
  }

  // 4. Seed Courses & Modules
  const courseCount = db.prepare('SELECT COUNT(*) as c FROM courses').get().c;
  if (courseCount === 0) {
    const insCourse = db.prepare(`
      INSERT INTO courses (id, title, track, level, duration, mentor, skills_json, summary, sort_order, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insMod = db.prepare(`
      INSERT INTO course_modules (id, course_id, module_code, title, duration, sort_order)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    SEED_COURSES.forEach((c, cIdx) => {
      insCourse.run(
        c.id,
        c.title,
        c.track,
        c.level,
        c.duration,
        c.mentor,
        JSON.stringify(c.skills),
        c.summary,
        cIdx,
        nowIso
      );
      c.modules.forEach((m, mIdx) => {
        insMod.run(`${c.id}:${m.code}`, c.id, m.code, m.title, m.duration, mIdx);
      });
    });
  }

  // 5. Seed Chat Threads, Participants & Messages
  const threadCount = db.prepare('SELECT COUNT(*) as c FROM chat_threads').get().c;
  if (threadCount === 0) {
    const insThread = db.prepare(`
      INSERT INTO chat_threads (id, name, handle, role_badge, avatar_preset, is_group, direct_key, updated_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insPart = db.prepare(`
      INSERT OR IGNORE INTO chat_participants (thread_id, user_id, last_read_at, joined_at)
      VALUES (?, ?, ?, ?)
    `);

    for (const t of SEED_CHAT_THREADS) {
      insThread.run(
        t.id,
        t.name,
        t.handle,
        t.roleBadge,
        t.avatarPreset,
        t.isGroup,
        null,
        nowIso,
        nowIso
      );

      if (!cryptoCtx.isProd && t.peerId) {
        const pRow = db.prepare('SELECT id FROM users WHERE id = ?').get(t.peerId);
        if (pRow) insPart.run(t.id, t.peerId, nowIso, nowIso);
      }
    }

    const msgCount = db.prepare('SELECT COUNT(*) as c FROM messages').get().c;
    if (msgCount === 0) {
      const insMsg = db.prepare(`
        INSERT INTO messages (id, thread_id, sender_id, sender_name, text, attachment_json, created_at)
        VALUES (?, ?, ?, ?, ?, 'null', ?)
      `);
      for (const m of SEED_MESSAGES) {
        insMsg.run(
          m.id,
          m.threadId,
          m.senderId,
          m.senderName,
          m.text,
          new Date(Date.now() - 1000 * 60 * m.minutesAgo).toISOString()
        );
      }
    }
  }

  // 6. Seed Dev Compliance Admin + Communities + Digital & Physical Shop
  if (!cryptoCtx.isProd) {
    seedCommunitiesToinsAndShopDevData(db, cryptoCtx, nowIso);
  }
}

function seedBaselineEconomyAndCategories(db) {
  const nowIso = new Date().toISOString();

  db.prepare(`
    INSERT OR IGNORE INTO toins_economy_config (
      config_key, daily_earn_cap, weekly_earn_cap, max_wallet_balance, promo_multiplier, promo_campaign_name, reward_expiration_days, updated_at
    ) VALUES ('global', 300, 1500, 50000, 1.0, '', 0, ?)
  `).run(nowIso);

  const insRule = db.prepare(`
    INSERT OR IGNORE INTO reward_rules (
      rule_code, title, description, category, toins_amount, daily_limit_count, weekly_limit_count, cooldown_seconds, is_active, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `);
  for (const r of DEFAULT_REWARD_RULES) {
    insRule.run(
      r.ruleCode,
      r.title,
      r.description,
      r.category,
      r.toinsAmount,
      r.dailyLimitCount,
      r.weeklyLimitCount,
      r.cooldownSeconds,
      nowIso
    );
  }

  const insCat = db.prepare(`
    INSERT OR IGNORE INTO shop_categories (id, slug, name, product_kind, description, sort_order)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  for (const cat of DEFAULT_SHOP_CATEGORIES) {
    insCat.run(cat.id, cat.slug, cat.name, cat.productKind, cat.description, cat.sortOrder);
  }
}

function seedCommunitiesToinsAndShopDevData(db, cryptoCtx, nowIso) {
  // 1. Seed Dev Compliance Admin User (non-prod only)
  const adminExists = db.prepare("SELECT id FROM users WHERE id = 'usr-admin-compliance'").get();
  if (!adminExists) {
    const adminEmail = 'admin@teenstack.edu';
    const adminMobile = '+91 98201 99000';
    db.prepare(`
      INSERT INTO users (
        id, full_name, username, email, email_lookup_hash, mobile, mobile_lookup_hash,
        password_hash, declared_dob, verified_age_band, account_status, role,
        age, marketing_opt_in, onboarding_step, onboarding_completed, profile_json, last_active_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'VERIFIED_18_PLUS', 'ACTIVE', 'compliance_admin', 28, 0, 5, 1, ?, ?, ?)
    `).run(
      'usr-admin-compliance',
      'TeenStack Trust & Safety Admin',
      'trust_admin',
      cryptoCtx.encryptPII(adminEmail),
      cryptoCtx.blindIndex('email', normalizeEmail(adminEmail)),
      cryptoCtx.encryptPII(adminMobile),
      cryptoCtx.blindIndex('mobile', normalizeMobile(adminMobile)),
      hashPassword('AdminStack@2026'),
      cryptoCtx.encryptPII('1998-04-12'),
      JSON.stringify({
        school: 'TeenStack Governance & Safety',
        educationLevel: 'Platform Administrator',
        avatarPreset: 'emerald-scholar',
        bio: 'TeenStack Trust, Safety, Economy & Marketplace Governance.',
        skills: ['Safety Moderation', 'DPDP Compliance', 'Economy Audits'],
        generatedTags: ['#TrustAndSafety'],
        subjects: ['Platform Governance'],
        portfolioProjects: [],
        achievements: [],
        competitions: [],
        privacy: {
          profileVisibility: 'students_only',
          dmPermission: 'connections_only',
          hideContactInfo: true,
          guardianEmail: '',
          contentSafetyFilter: true,
        },
      }),
      nowIso,
      nowIso
    );
  }

  // 2. Seed Discord-Inspired Communities, Roles, Channels, Members & Initial Messages
  const commCount = db.prepare('SELECT COUNT(*) as c FROM communities').get().c;
  if (commCount === 0) {
    const insComm = db.prepare(`
      INSERT INTO communities (
        id, owner_id, name, slug, description, category, icon_url, banner_url,
        visibility, rules_text, approval_required, is_trending, is_archived, members_count, last_activity_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)
    `);
    const insRole = db.prepare(`
      INSERT INTO community_roles (id, community_id, role_key, display_name, color_hex, permissions_json, priority)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const insChan = db.prepare(`
      INSERT INTO community_channels (id, community_id, name, slug, channel_type, topic, sort_order, is_archived, slowmode_seconds, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, ?)
    `);
    const insMem = db.prepare(`
      INSERT OR IGNORE INTO community_members (community_id, user_id, role, membership_status, notifications_level, channel_reads_json, joined_at)
      VALUES (?, ?, ?, 'ACTIVE', 'all', '{}', ?)
    `);

    for (const c of SEED_COMMUNITIES) {
      const ownerExists = db.prepare('SELECT id FROM users WHERE id = ?').get(c.ownerId);
      if (!ownerExists) continue;

      insComm.run(
        c.id,
        c.ownerId,
        c.name,
        c.slug,
        c.description,
        c.category,
        c.iconUrl,
        c.bannerUrl,
        c.visibility,
        c.rulesText,
        c.approvalRequired,
        c.isTrending,
        c.initialMembers.length,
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
        insRole.run(`${c.id}:role:${rk}`, c.id, rk, dn, hex, JSON.stringify(perms), prio);
      }

      c.channels.forEach((ch, idx) => {
        insChan.run(`${c.id}:ch:${ch.slug}`, c.id, ch.name, ch.slug, ch.type, ch.topic, idx, nowIso);
      });

      for (const m of c.initialMembers) {
        const uExists = db.prepare('SELECT id FROM users WHERE id = ?').get(m.userId);
        if (uExists) {
          insMem.run(c.id, m.userId, m.role, nowIso);
        }
      }
    }

    // Seed rich starter messages inside AI Developers & India Teen Hackathons
    const insMsg = db.prepare(`
      INSERT INTO community_messages (
        id, community_id, channel_id, sender_id, sender_name, sender_handle, sender_avatar, sender_role,
        parent_message_id, reply_to_id, content, code_language, mentions_json, is_pinned, is_helpful_answer, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const starterMessages = [
      {
        id: 'cmsg-ai-1',
        commId: 'comm-ai-devs',
        chanId: 'comm-ai-devs:ch:announcements',
        senderId: 'peer-zara',
        senderName: 'Zara Al-Mansoor',
        senderHandle: '@zara_ml',
        senderAvatar: 'amber-innovator',
        role: 'owner',
        content:
          'Welcome to **AI Developers**! Drop your current ML build in #introductions and join Friday’s live PyTorch profiling sprint. Helping peers in #questions awards **+10 Ƭ**!',
        codeLang: '',
        mentions: [],
        pinned: 1,
        helpful: 0,
        minsAgo: 180,
      },
      {
        id: 'cmsg-ai-2',
        commId: 'comm-ai-devs',
        chanId: 'comm-ai-devs:ch:general',
        senderId: 'peer-kai',
        senderName: 'Kai Nakamura',
        senderHandle: '@kai_systems',
        senderAvatar: 'emerald-scholar',
        role: 'member',
        content:
          'Just benchmarked quantized ONNX inference inside a WebWorker — 14ms/frame on a school Chromebook! Sharing the minimal setup snippet below:',
        codeLang: '',
        mentions: [],
        pinned: 0,
        helpful: 0,
        minsAgo: 75,
      },
      {
        id: 'cmsg-ai-3',
        commId: 'comm-ai-devs',
        chanId: 'comm-ai-devs:ch:general',
        senderId: 'peer-kai',
        senderName: 'Kai Nakamura',
        senderHandle: '@kai_systems',
        senderAvatar: 'emerald-scholar',
        role: 'member',
        content:
          'const session = await ort.InferenceSession.create("./model_int8.onnx", {\n  executionProviders: ["wasm"],\n  graphOptimizationLevel: "all"\n});',
        codeLang: 'typescript',
        mentions: [],
        pinned: 0,
        helpful: 0,
        minsAgo: 74,
      },
      {
        id: 'cmsg-ai-4',
        commId: 'comm-ai-devs',
        chanId: 'comm-ai-devs:ch:general',
        senderId: 'peer-maya',
        senderName: 'Maya Lin',
        senderHandle: '@mayalin_gfx',
        senderAvatar: 'cyan-creator',
        role: 'moderator',
        replyTo: 'cmsg-ai-3',
        content: '14ms in WASM is super clean @kai_systems! Can we pipe the tensor output straight into a WebGL texture?',
        codeLang: '',
        mentions: ['@arav_dev'],
        pinned: 0,
        helpful: 0,
        minsAgo: 42,
      },
      {
        id: 'cmsg-ai-q1',
        commId: 'comm-ai-devs',
        chanId: 'comm-ai-devs:ch:questions',
        senderId: 'peer-rohan',
        senderName: 'Rohan Mehta',
        senderHandle: '@rohan_builds',
        senderAvatar: 'blue-builder',
        role: 'member',
        content:
          'Why does my validation loss spike after epoch 6 on a 1,200-image turbidity dataset even with dropout=0.3?',
        codeLang: '',
        mentions: [],
        pinned: 0,
        helpful: 0,
        minsAgo: 60,
      },
      {
        id: 'cmsg-ai-a1',
        commId: 'comm-ai-devs',
        chanId: 'comm-ai-devs:ch:questions',
        senderId: 'peer-zara',
        senderName: 'Zara Al-Mansoor',
        senderHandle: '@zara_ml',
        senderAvatar: 'amber-innovator',
        role: 'owner',
        parentId: 'cmsg-ai-q1',
        replyTo: 'cmsg-ai-q1',
        content:
          'Check if frames from the same lake video clip were split across train & val! Group-split by recording session + lower lr to 3e-4 with cosine warmup.',
        codeLang: '',
        mentions: [],
        pinned: 0,
        helpful: 1,
        minsAgo: 48,
      },
    ];

    for (const m of starterMessages) {
      insMsg.run(
        m.id,
        m.commId,
        m.chanId,
        m.senderId,
        m.senderName,
        m.senderHandle,
        m.senderAvatar,
        m.role,
        m.parentId || null,
        m.replyTo || null,
        m.content,
        m.codeLang,
        JSON.stringify(m.mentions),
        m.pinned,
        m.helpful,
        new Date(Date.now() - m.minsAgo * 60_000).toISOString()
      );
    }

    db.prepare(
      "INSERT OR IGNORE INTO message_reactions (message_id, user_id, emoji, created_at) VALUES ('cmsg-ai-3', 'peer-maya', '🔥', ?), ('cmsg-ai-3', 'peer-zara', '🚀', ?), ('cmsg-ai-a1', 'peer-rohan', '💡', ?)"
    ).run(nowIso, nowIso, nowIso);
  }

  // 4. Seed Digital & Physical Shop Catalog (Development Only)
  const prodCount = db.prepare('SELECT COUNT(*) as c FROM shop_products').get().c;
  if (prodCount === 0) {
    const insDigProd = db.prepare(`
      INSERT INTO shop_products (
        id, category_id, product_kind, slug, name, description, image_url,
        toins_price, inr_price, brand, seller_name, compatibility_info, availability_status, featured, created_at, updated_at
      ) VALUES (?, ?, 'DIGITAL', ?, ?, ?, ?, ?, NULL, 'TeenStack Studio', 'TeenStack Digital Vault', 'Equip on Profile & Communities', 'AVAILABLE', ?, ?, ?)
    `);
    const insDigAsset = db.prepare(`
      INSERT INTO digital_product_assets (product_id, cosmetic_slot, preview_theme_json, rarity)
      VALUES (?, ?, ?, ?)
    `);

    for (const dp of SEED_DIGITAL_PRODUCTS) {
      insDigProd.run(
        dp.id,
        dp.categoryId,
        dp.slug,
        dp.name,
        dp.description,
        dp.imageUrl,
        dp.toinsPrice,
        dp.featured,
        nowIso,
        nowIso
      );
      insDigAsset.run(dp.id, dp.slot, JSON.stringify(dp.previewTheme), dp.rarity);
    }

    const insPhyProd = db.prepare(`
      INSERT INTO shop_products (
        id, category_id, product_kind, slug, name, description, image_url,
        toins_price, inr_price, brand, seller_name, specs_json, compatibility_info,
        delivery_estimate, return_policy, warranty_info, availability_status, featured, created_at, updated_at
      ) VALUES (?, ?, 'PHYSICAL', ?, ?, ?, ?, NULL, ?, ?, ?, ?, 'Guardian-Approved Checkout Required for Ages 13–17', ?, ?, ?, 'AVAILABLE', ?, ?, ?)
    `);
    const insPhyInv = db.prepare(`
      INSERT INTO physical_inventory (product_id, stock_qty, reserved_qty, sku, updated_at)
      VALUES (?, ?, 0, ?, ?)
    `);

    for (const pp of SEED_PHYSICAL_PRODUCTS) {
      insPhyProd.run(
        pp.id,
        pp.categoryId,
        pp.slug,
        pp.name,
        pp.description,
        pp.imageUrl,
        pp.inrPrice,
        pp.brand,
        pp.sellerName,
        JSON.stringify(pp.specs),
        pp.deliveryEstimate,
        pp.returnPolicy,
        pp.warrantyInfo,
        pp.featured,
        nowIso,
        nowIso
      );
      insPhyInv.run(pp.id, pp.stockQty, pp.sku, nowIso);
    }
  }
}
