import type {
  CommunitiesDashboardResponse,
  CommunityDetailResponse,
  CommunityMessage,
  CommunitySummary,
  DigitalInventoryItem,
  EquippedCosmeticInfo,
  ShopCategory,
  ShopOrder,
  ShopProduct,
  ToinsTransaction,
  ToinsWalletDashboard,
  UserAccount,
} from '../types';

const STATIC_COMM_KEY = 'teenstack_static_communities_v1';
const STATIC_CMSG_KEY = 'teenstack_static_cmsgs_v1';
const STATIC_TOINS_TX_KEY = 'teenstack_static_toins_tx_v1';
const STATIC_INV_KEY = 'teenstack_static_dig_inv_v1';
const STATIC_EQ_KEY = 'teenstack_static_eq_cosmetics_v1';
const STATIC_ORDERS_KEY = 'teenstack_static_shop_orders_v1';

const COMMUNITY_CATEGORIES = [
  'Programming',
  'Artificial Intelligence',
  'Robotics',
  'Photography',
  'Video Editing',
  'Graphic Design',
  'Science',
  'Mathematics',
  'Entrepreneurship',
  'Gaming',
  'Literature',
  'Competitive Programming',
  'Hackathons',
  'School Projects',
];

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function saveJson<T>(key: string, value: T) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore
  }
}

const STATIC_SEED_COMMUNITIES: CommunitySummary[] = [
  {
    id: 'comm-ai-devs',
    ownerId: 'peer-zara',
    name: 'AI Developers India',
    slug: 'ai-developers',
    description:
      'Build real neural networks, edge ML models, and student research papers together.',
    category: 'Artificial Intelligence',
    iconUrl: 'images/avatars/zara.jpg',
    bannerUrl: 'images/posts/shader-desk.jpg',
    visibility: 'public',
    rulesText:
      '1. Share reproducible notebooks & repos.\n2. Credit datasets and papers.\n3. Keep critiques constructive and kind.',
    approvalRequired: false,
    isTrending: true,
    membersCount: 148,
    myRole: 'moderator',
    membershipStatus: 'ACTIVE',
    unreadCount: 2,
    isStudentCreated: false,
    lastActivityAt: new Date(Date.now() - 1000 * 60 * 8).toISOString(),
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 72).toISOString(),
  },
  {
    id: 'comm-robotics-lab',
    ownerId: 'peer-rohan',
    name: 'Autonomous Robotics Guild',
    slug: 'robotics-guild',
    description:
      'Embedded C++, PCB schematics, solar rovers, and national robotics competition prep.',
    category: 'Robotics',
    iconUrl: 'images/avatars/rohan.jpg',
    bannerUrl: 'images/posts/rover-lake.jpg',
    visibility: 'public',
    rulesText:
      '1. Post clear wiring & battery safety notes.\n2. Open-source CAD/BOMs welcome.\n3. No dangerous high-voltage mods.',
    approvalRequired: false,
    isTrending: true,
    membersCount: 112,
    myRole: 'member',
    membershipStatus: 'ACTIVE',
    unreadCount: 1,
    isStudentCreated: false,
    lastActivityAt: new Date(Date.now() - 1000 * 60 * 24).toISOString(),
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 96).toISOString(),
  },
  {
    id: 'comm-creative-shaders',
    ownerId: 'peer-maya',
    name: 'Creative Shaders & Design Systems',
    slug: 'creative-shaders',
    description:
      'WebGL, GLSL shaders, interactive motion choreography, Figma tokens, and tactile UI craft.',
    category: 'Graphic Design',
    iconUrl: 'images/avatars/maya.jpg',
    bannerUrl: 'images/posts/braille-app.jpg',
    visibility: 'public',
    rulesText: '1. Include live demos or screenshots.\n2. Respect accessibility & reduced-motion.',
    approvalRequired: false,
    isTrending: true,
    membersCount: 94,
    myRole: null,
    membershipStatus: 'NONE',
    unreadCount: 0,
    isStudentCreated: false,
    lastActivityAt: new Date(Date.now() - 1000 * 60 * 48).toISOString(),
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 110).toISOString(),
  },
  {
    id: 'comm-hackathon-hq',
    ownerId: 'usr-demo-arav',
    name: 'National Teen Hackathon HQ',
    slug: 'hackathon-hq',
    description:
      'Find teammates, pitch prototypes, practice 3-minute demo videos, and ship weekend builds.',
    category: 'Hackathons',
    iconUrl: 'images/avatars/arav.jpg',
    bannerUrl: 'images/posts/hackathon-win.jpg',
    visibility: 'public',
    rulesText: '1. Original student code only.\n2. Respect all experience levels.',
    approvalRequired: false,
    isTrending: true,
    membersCount: 176,
    myRole: 'owner',
    membershipStatus: 'ACTIVE',
    unreadCount: 0,
    isStudentCreated: false,
    lastActivityAt: new Date(Date.now() - 1000 * 60 * 15).toISOString(),
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 140).toISOString(),
  },
];

const STATIC_CATEGORIES: ShopCategory[] = [
  { id: 'cat-dig-profile', slug: 'profile-customization', name: 'Profile Customization', productKind: 'DIGITAL' },
  { id: 'cat-dig-community', slug: 'community-customization', name: 'Community Customization', productKind: 'DIGITAL' },
  { id: 'cat-dig-stickers', slug: 'stickers-emotes', name: 'Stickers & Emotes', productKind: 'DIGITAL' },
  { id: 'cat-dig-badges', slug: 'collectible-badges', name: 'Achievements & Collectibles', productKind: 'DIGITAL' },
  { id: 'cat-phy-tech', slug: 'student-tech', name: 'Student Tech & Peripherals', productKind: 'PHYSICAL' },
  { id: 'cat-phy-stem', slug: 'stem-robotics-kits', name: 'Educational & STEM Kits', productKind: 'PHYSICAL' },
  { id: 'cat-phy-creative', slug: 'creative-gear', name: 'Creative & Desk Gear', productKind: 'PHYSICAL' },
];

const STATIC_PRODUCTS: ShopProduct[] = [
  {
    id: 'prod-dig-electric-aura',
    categoryId: 'cat-dig-profile',
    productKind: 'DIGITAL',
    slug: 'electric-aurora-frame',
    name: 'Electric Aurora Avatar Frame',
    description: 'Dual-ring electric blue to violet animated luminescence around your TeenStack avatar.',
    imageUrl: 'images/posts/shader-desk.jpg',
    toinsPrice: 120,
    formattedPrice: '120 Ƭ',
    brand: 'TeenStack Originals',
    compatibilityInfo: 'Profile Avatar & Community Chat',
    availabilityStatus: 'AVAILABLE',
    featured: true,
    purchasesCount: 42,
    cosmeticSlot: 'profile_frame',
    rarity: 'EPIC',
    previewTheme: {
      ringGradient: 'linear-gradient(135deg, #258BFF 0%, #743BFF 55%, #27D9D0 100%)',
      glowShadow: '0 0 22px rgba(37, 139, 255, 0.65)',
    },
  },
  {
    id: 'prod-dig-quantum-cyber-skin',
    categoryId: 'cat-dig-profile',
    productKind: 'DIGITAL',
    slug: 'quantum-nebula-profile-skin',
    name: 'Quantum Nebula Profile Skin',
    description: 'Deep obsidian-to-violet glassmorphic hero banner skin with subtle grid light refraction.',
    imageUrl: 'images/posts/hackathon-win.jpg',
    toinsPrice: 220,
    formattedPrice: '220 Ƭ',
    brand: 'TeenStack Originals',
    compatibilityInfo: 'Student Profile Hero Banner',
    availabilityStatus: 'AVAILABLE',
    featured: true,
    purchasesCount: 28,
    cosmeticSlot: 'profile_skin',
    rarity: 'LEGENDARY',
    previewTheme: {
      cardGradient:
        'linear-gradient(135deg, rgba(37,139,255,0.24) 0%, rgba(116,59,255,0.32) 55%, rgba(8,9,16,0.96) 100%)',
      accentColor: '#27D9D0',
    },
  },
  {
    id: 'prod-dig-holo-nameplate',
    categoryId: 'cat-dig-profile',
    productKind: 'DIGITAL',
    slug: 'holographic-builder-nameplate',
    name: 'Holographic Builder Nameplate',
    description: 'Iridescent cyan-violet nameplate pill displayed next to your @handle on profile & servers.',
    imageUrl: 'images/teens/ai-coder.jpg',
    toinsPrice: 95,
    formattedPrice: '95 Ƭ',
    brand: 'TeenStack Originals',
    compatibilityInfo: 'Profile Header & Community Messages',
    availabilityStatus: 'AVAILABLE',
    featured: false,
    purchasesCount: 64,
    cosmeticSlot: 'nameplate',
    rarity: 'RARE',
    previewTheme: {
      badgeBg: 'linear-gradient(90deg, rgba(37,139,255,0.22), rgba(116,59,255,0.28))',
      badgeBorder: '#27D9D0',
      textGradient: 'linear-gradient(90deg, #27D9D0, #9B7BFF)',
    },
  },
  {
    id: 'prod-dig-founder-flare',
    categoryId: 'cat-dig-community',
    productKind: 'DIGITAL',
    slug: 'community-architect-badge',
    name: 'Community Architect Crest',
    description: 'Special crystalline role crest shown beside your name across all joined TeenStack Communities.',
    imageUrl: 'images/posts/braille-app.jpg',
    toinsPrice: 150,
    formattedPrice: '150 Ƭ',
    brand: 'TeenStack Guilds',
    compatibilityInfo: 'All TeenStack Communities',
    availabilityStatus: 'AVAILABLE',
    featured: true,
    purchasesCount: 37,
    cosmeticSlot: 'community_badge',
    rarity: 'EPIC',
    previewTheme: {
      icon: '⚡',
      label: 'Architect',
      color: '#27D9D0',
    },
  },
  {
    id: 'prod-dig-ship-it-stickers',
    categoryId: 'cat-dig-stickers',
    productKind: 'DIGITAL',
    slug: 'ship-it-emote-pack',
    name: 'Ship-It Builder Sticker Pack (12x)',
    description: '12 expressive dev & maker reactions: LGTM, Zero Bugs, Late-Night Compile, Hardware Spark & more.',
    imageUrl: 'images/posts/rover-lake.jpg',
    toinsPrice: 75,
    formattedPrice: '75 Ƭ',
    brand: 'TeenStack Studio',
    compatibilityInfo: 'Community Channels & Threaded Replies',
    availabilityStatus: 'AVAILABLE',
    featured: false,
    purchasesCount: 89,
    cosmeticSlot: 'sticker_pack',
    rarity: 'COMMON',
    previewTheme: {
      emotes: ['🚀', '⚡', '🧠', '🛠️', '✨', '🔥'],
    },
  },
  {
    id: 'prod-phy-mech-keyb',
    categoryId: 'cat-phy-tech',
    productKind: 'PHYSICAL',
    slug: 'keychron-v1-wireless-student-edition',
    name: 'Tactile 75% Hot-Swap Mechanical Keyboard',
    description: 'Programmable QMK/VIA 75% mechanical keyboard with pre-lubed tactile switches & Mac/Win/Linux keycaps.',
    imageUrl: 'images/posts/shader-desk.jpg',
    inrPrice: 4499,
    formattedPrice: '₹4,499',
    brand: 'ProtoKey Labs',
    sellerName: 'TeenStack Verified Campus Store',
    specs: { Layout: '75% Compact (81 Keys)', Connectivity: 'USB-C + Bluetooth 5.2', Warranty: '1 Year India Warranty' },
    deliveryEstimate: '3–5 business days across India',
    returnPolicy: '7-day replacement for manufacturing defects',
    warrantyInfo: '1-Year Manufacturer Warranty',
    availabilityStatus: 'AVAILABLE',
    stockQty: 18,
    availableStock: 18,
    sku: 'TS-KB-75PRO',
    featured: true,
    purchasesCount: 14,
  },
  {
    id: 'prod-phy-esp32-rover-kit',
    categoryId: 'cat-phy-stem',
    productKind: 'PHYSICAL',
    slug: 'esp32-s3-edge-ai-robotics-kit',
    name: 'ESP32-S3 Vision & Autonomous Rover STEM Kit',
    description: 'Dual-core ESP32-S3 camera board, ultrasonic + ToF sensors, motor driver shield, chassis & 6 guided labs.',
    imageUrl: 'images/posts/rover-lake.jpg',
    inrPrice: 2899,
    formattedPrice: '₹2,899',
    brand: ' BharatMaker Robotics',
    sellerName: 'TeenStack Verified Campus Store',
    specs: { MCU: 'ESP32-S3 8MB PSRAM + OV2640 Cam', Sensors: 'ToF Laser, Ultrasonic, IMU', Power: 'USB-C rechargeable' },
    deliveryEstimate: '2–4 business days across India',
    returnPolicy: '7-day DOA replacement policy',
    warrantyInfo: '6-Month Replacement Warranty',
    availabilityStatus: 'AVAILABLE',
    stockQty: 25,
    availableStock: 25,
    sku: 'TS-STEM-ESP32S3',
    featured: true,
    purchasesCount: 31,
  },
  {
    id: 'prod-phy-drawing-tablet',
    categoryId: 'cat-phy-creative',
    productKind: 'PHYSICAL',
    slug: 'battery-free-pen-tablet-pro',
    name: '8192-Level Tilt Graphic & Math Pen Tablet',
    description: 'Ultra-slim pen tablet for digital illustration, UI wireframing, and interactive LaTeX/whiteboard tutoring.',
    imageUrl: 'images/posts/braille-app.jpg',
    inrPrice: 3299,
    formattedPrice: '₹3,299',
    brand: 'CanvasArc',
    sellerName: 'TeenStack Verified Campus Store',
    specs: { Pressure: '8192 Levels + 60° Tilt', Area: '10 x 6.25 inches', OS: 'Windows, macOS, Linux, Android' },
    deliveryEstimate: '3–5 business days across India',
    returnPolicy: '7-day replacement guarantee',
    warrantyInfo: '1-Year India Warranty',
    availabilityStatus: 'AVAILABLE',
    stockQty: 14,
    availableStock: 14,
    sku: 'TS-PEN-1060',
    featured: false,
    purchasesCount: 19,
  },
];

export const ecosystemFallback = {
  getCommunities(uid: string): CommunitiesDashboardResponse {
    const list = loadJson<CommunitySummary[]>(STATIC_COMM_KEY, STATIC_SEED_COMMUNITIES);
    return {
      categories: COMMUNITY_CATEGORIES,
      joinedCommunities: list.filter((c) => c.membershipStatus === 'ACTIVE'),
      recommendedCommunities: list.filter((c) => c.membershipStatus === 'NONE'),
      trendingCommunities: list.filter((c) => c.isTrending),
      recentlyActiveCommunities: list.slice(0, 6),
      studentCreatedCommunities: list.filter((c) => c.isStudentCreated),
      allCommunities: list,
      totalUnreadCount: list.reduce((s, c) => s + (c.membershipStatus === 'ACTIVE' ? c.unreadCount : 0), 0),
    };
    void uid;
  },

  getCommunityDetail(idOrSlug: string, user: UserAccount): CommunityDetailResponse {
    const list = loadJson<CommunitySummary[]>(STATIC_COMM_KEY, STATIC_SEED_COMMUNITIES);
    const comm = list.find((c) => c.id === idOrSlug || c.slug === idOrSlug) || list[0];
    const channels = [
      { id: `${comm.id}:ch:announcements`, communityId: comm.id, name: 'announcements', slug: 'announcements', channelType: 'announcement' as const, topic: 'Official updates & milestones', sortOrder: 0, slowmodeSeconds: 0, unreadCount: 0 },
      { id: `${comm.id}:ch:general`, communityId: comm.id, name: 'general', slug: 'general', channelType: 'text' as const, topic: `Main builder lounge for ${comm.name}`, sortOrder: 1, slowmodeSeconds: 0, unreadCount: 0 },
      { id: `${comm.id}:ch:questions`, communityId: comm.id, name: 'questions', slug: 'questions', channelType: 'qa' as const, topic: 'Peer Q&A — helpful answers earn +10 Ƭ', sortOrder: 2, slowmodeSeconds: 0, unreadCount: 0 },
      { id: `${comm.id}:ch:showcase`, communityId: comm.id, name: 'showcase', slug: 'showcase', channelType: 'text' as const, topic: 'Demo videos, GitHub repos & feedback', sortOrder: 3, slowmodeSeconds: 0, unreadCount: 0 },
    ];
    return {
      community: comm,
      channels,
      roles: [
        { roleKey: 'owner', displayName: 'Founder', colorHex: '#743BFF', permissions: {} },
        { roleKey: 'admin', displayName: 'Administrator', colorHex: '#258BFF', permissions: {} },
        { roleKey: 'moderator', displayName: 'Moderator', colorHex: '#27D9D0', permissions: {} },
        { roleKey: 'member', displayName: 'Builder', colorHex: '#A5A9BC', permissions: {} },
      ],
      members: [
        { userId: user.id, fullName: user.fullName, username: user.username, avatar: user.profile.avatarUrl || user.profile.avatarPreset, role: comm.myRole || 'member', online: true, joinedAt: comm.createdAt },
        { userId: 'peer-zara', fullName: 'Zara Al-Mansoor', username: 'zara_ml', avatar: 'amber-innovator', role: 'owner', online: true, joinedAt: comm.createdAt },
        { userId: 'peer-rohan', fullName: 'Rohan Mehta', username: 'rohan_builds', avatar: 'blue-builder', role: 'moderator', online: true, joinedAt: comm.createdAt },
      ],
      pendingRequests: [],
      openReportsCount: 0,
    };
  },

  getChannelMessages(channelId: string): { messages: CommunityMessage[] } {
    const all = loadJson<Record<string, CommunityMessage[]>>(STATIC_CMSG_KEY, {});
    if (!all[channelId]) {
      const commId = channelId.split(':ch:')[0];
      all[channelId] = [
        {
          id: `cmsg-seed-${channelId}`,
          communityId: commId,
          channelId,
          senderId: 'peer-zara',
          senderName: 'Zara Al-Mansoor',
          senderHandle: '@zara_ml',
          senderAvatar: 'amber-innovator',
          senderRole: 'owner',
          threadRepliesCount: 0,
          content: 'Welcome builders! Drop what you are shipping this week or ask a question in #questions to collaborate.',
          isDeleted: false,
          codeLanguage: '',
          mentions: [],
          isPinned: true,
          isHelpfulAnswer: false,
          reactions: [{ emoji: '🚀', count: 4, userIds: ['peer-rohan'] }],
          attachments: [],
          createdAt: new Date(Date.now() - 1000 * 60 * 45).toISOString(),
        },
      ];
      saveJson(STATIC_CMSG_KEY, all);
    }
    return { messages: all[channelId] };
  },

  postChannelMessage(channelId: string, user: UserAccount, payload: { content: string; codeLanguage?: string; replyToId?: string }): { message: CommunityMessage } {
    const all = loadJson<Record<string, CommunityMessage[]>>(STATIC_CMSG_KEY, {});
    const list = all[channelId] || [];
    const msg: CommunityMessage = {
      id: `cmsg-${Date.now()}`,
      communityId: channelId.split(':ch:')[0],
      channelId,
      senderId: user.id,
      senderName: user.fullName,
      senderHandle: `@${user.username}`,
      senderAvatar: user.profile.avatarUrl || user.profile.avatarPreset,
      senderRole: 'member',
      replyToId: payload.replyToId || null,
      threadRepliesCount: 0,
      content: payload.content,
      isDeleted: false,
      codeLanguage: payload.codeLanguage || '',
      mentions: [],
      isPinned: false,
      isHelpfulAnswer: false,
      reactions: [],
      attachments: [],
      createdAt: new Date().toISOString(),
    };
    all[channelId] = [...list, msg];
    saveJson(STATIC_CMSG_KEY, all);
    return { message: msg };
  },

  getToinsTransactions(uid: string): ToinsTransaction[] {
    const key = `${STATIC_TOINS_TX_KEY}_${uid}`;
    const list = loadJson<ToinsTransaction[]>(key, []);
    if (list.length === 0) {
      const seeded: ToinsTransaction[] = [
        {
          id: 'ttx-seed-1',
          userId: uid,
          txType: 'CREDIT',
          category: 'learning_reward',
          amount: 260,
          direction: 1,
          signedAmount: 260,
          balanceAfter: 260,
          sourceEvent: 'Completed Verified TeenStack Foundations & Shader Modules',
          sourceRef: 'course-1:m1-m2',
          status: 'COMPLETED',
          idempotencyKey: 'seed-1',
          createdAt: new Date(Date.now() - 1000 * 60 * 60 * 48).toISOString(),
        },
        {
          id: 'ttx-seed-2',
          userId: uid,
          txType: 'CREDIT',
          category: 'project_contribution',
          amount: 255,
          direction: 1,
          signedAmount: 255,
          balanceAfter: 515,
          sourceEvent: 'National Teen Hackathon Finalist + Solaris Project Showcase',
          sourceRef: 'proj-1',
          status: 'COMPLETED',
          idempotencyKey: 'seed-2',
          createdAt: new Date(Date.now() - 1000 * 60 * 60 * 18).toISOString(),
        },
      ];
      saveJson(key, seeded);
      return seeded;
    }
    return list;
  },

  getToinsDashboard(user: UserAccount): ToinsWalletDashboard {
    const txs = this.getToinsTransactions(user.id);
    const earned = txs.filter((t) => t.direction === 1).reduce((s, t) => s + t.amount, 0);
    const spent = txs.filter((t) => t.direction === -1).reduce((s, t) => s + t.amount, 0);
    const avail = Math.max(0, earned - spent);
    const isAdult = user.verifiedAgeBand === 'VERIFIED_18_PLUS';
    return {
      currency: { name: 'Toins', symbol: 'Ƭ' },
      wallet: {
        userId: user.id,
        availableToins: avail,
        formattedBalance: `${avail.toLocaleString('en-IN')} Ƭ`,
        lifetimeEarned: earned,
        lifetimeSpent: spent,
        pendingRewards: 0,
        eligibilityStatus: 'ELIGIBLE',
        streakDays: 5,
        earnedToday: 20,
        dailyEarnCap: 300,
        earnedThisWeek: 120,
        weeklyEarnCap: 1500,
        promoMultiplier: 1,
        promoCampaignName: '',
      },
      advertisingEligibility: {
        eligible: Boolean(isAdult && user.marketingOptIn),
        reason: isAdult ? 'SPONSORED_REWARDS_OPT_OUT' : 'MINOR_PROTECTION_DPDP_UNDER_18',
        verifiedAgeBand: user.verifiedAgeBand || 'VERIFIED_13_17',
        currencySymbol: 'Ƭ',
      },
      rewardBreakdown: {
        learning_reward: 260,
        project_contribution: 255,
      },
      rewardRules: [
        { ruleCode: 'COMPLETE_HACKATHON', title: 'Complete an Approved Hackathon', description: 'Submit a verified hackathon build.', category: 'community_participation', toinsAmount: 100, baseAmount: 100, dailyLimitCount: 1, weeklyLimitCount: 2, claimedTodayCount: 0, claimedThisWeekCount: 0, cooldownSeconds: 86400, cooldownRemainingSeconds: 0, requiresVerification: true, canClaimNow: true },
        { ruleCode: 'WEEKLY_CHALLENGE', title: 'Complete Weekly Learning Challenge', description: 'Submit a verified engineering writeup or solution.', category: 'skill_challenge', toinsAmount: 30, baseAmount: 30, dailyLimitCount: 1, weeklyLimitCount: 1, claimedTodayCount: 0, claimedThisWeekCount: 0, cooldownSeconds: 86400, cooldownRemainingSeconds: 0, requiresVerification: true, canClaimNow: true },
        { ruleCode: 'PUBLISH_PROJECT', title: 'Publish an Approved Project', description: 'Add a live portfolio project on your TeenStack profile.', category: 'project_contribution', toinsAmount: 25, baseAmount: 25, dailyLimitCount: 2, weeklyLimitCount: 5, claimedTodayCount: 0, claimedThisWeekCount: 0, cooldownSeconds: 600, cooldownRemainingSeconds: 0, requiresVerification: true, canClaimNow: true },
        { ruleCode: 'COMPLETE_SKILL_LESSON', title: 'Complete a Verified Skill Lesson', description: 'Finish an interactive module in TeenStack Learn.', category: 'learning_reward', toinsAmount: 20, baseAmount: 20, dailyLimitCount: 5, weeklyLimitCount: 20, claimedTodayCount: 0, claimedThisWeekCount: 0, cooldownSeconds: 60, cooldownRemainingSeconds: 0, requiresVerification: true, canClaimNow: true },
        { ruleCode: 'COMPLETE_SKILL_QUIZ', title: 'Pass a Verified Skill Mastery Quiz', description: 'Score 3/3 on the CS & Systems mastery quiz.', category: 'skill_challenge', toinsAmount: 15, baseAmount: 15, dailyLimitCount: 3, weeklyLimitCount: 10, claimedTodayCount: 0, claimedThisWeekCount: 0, cooldownSeconds: 120, cooldownRemainingSeconds: 0, requiresVerification: true, canClaimNow: true },
        { ruleCode: 'COMMUNITY_EVENT', title: 'Active Community Participation', description: 'Contribute in a TeenStack Community channel today.', category: 'community_participation', toinsAmount: 15, baseAmount: 15, dailyLimitCount: 2, weeklyLimitCount: 5, claimedTodayCount: 0, claimedThisWeekCount: 0, cooldownSeconds: 3600, cooldownRemainingSeconds: 0, requiresVerification: true, canClaimNow: true },
        { ruleCode: 'HELP_STUDENT', title: 'Help Another Student (Q&A)', description: 'Have your answer marked helpful in a Q&A channel.', category: 'community_participation', toinsAmount: 10, baseAmount: 10, dailyLimitCount: 5, weeklyLimitCount: 20, claimedTodayCount: 0, claimedThisWeekCount: 0, cooldownSeconds: 120, cooldownRemainingSeconds: 0, requiresVerification: true, canClaimNow: true },
        { ruleCode: 'LEARNING_STREAK', title: 'Daily Learning Streak Check-In', description: 'Maintain your daily builder & learning momentum.', category: 'learning_reward', toinsAmount: 5, baseAmount: 5, dailyLimitCount: 1, weeklyLimitCount: 7, claimedTodayCount: 0, claimedThisWeekCount: 0, cooldownSeconds: 72000, cooldownRemainingSeconds: 0, requiresVerification: true, canClaimNow: true },
      ],
      transactions: txs,
    };
  },

  recordStaticTransaction(uid: string, tx: Omit<ToinsTransaction, 'id' | 'userId' | 'balanceAfter' | 'createdAt'>) {
    const txs = this.getToinsTransactions(uid);
    const currBal = txs.reduce((s, t) => s + t.signedAmount, 0);
    const nextBal = Math.max(0, currBal + tx.signedAmount);
    const created: ToinsTransaction = {
      ...tx,
      id: `ttx-${Date.now()}`,
      userId: uid,
      balanceAfter: nextBal,
      createdAt: new Date().toISOString(),
    };
    const next = [created, ...txs];
    saveJson(`${STATIC_TOINS_TX_KEY}_${uid}`, next);
    return { transaction: created, balanceAfter: nextBal };
  },

  getShopCatalog(uid: string, kind = '') {
    const inv = loadJson<string[]>(`${STATIC_INV_KEY}_${uid}`, []);
    const eq = loadJson<Record<string, EquippedCosmeticInfo>>(`${STATIC_EQ_KEY}_${uid}`, {});
    const eqIds = new Set(Object.values(eq).map((x) => x.productId));
    const filtered = STATIC_PRODUCTS.filter((p) => !kind || p.productKind === kind).map((p) => ({
      ...p,
      ownedByMe: inv.includes(p.id),
      equippedByMe: eqIds.has(p.id),
    }));
    return {
      categories: STATIC_CATEGORIES,
      digitalProducts: filtered.filter((p) => p.productKind === 'DIGITAL'),
      physicalProducts: filtered.filter((p) => p.productKind === 'PHYSICAL'),
      products: filtered,
    };
  },

  purchaseDigitalStatic(user: UserAccount, productId: string) {
    const prod = STATIC_PRODUCTS.find((p) => p.id === productId && p.productKind === 'DIGITAL');
    if (!prod) throw new Error('Digital product not found.');
    const invKey = `${STATIC_INV_KEY}_${user.id}`;
    const owned = loadJson<string[]>(invKey, []);
    if (owned.includes(productId)) {
      throw new Error('You already own this digital item in My Collection.');
    }
    const dash = this.getToinsDashboard(user);
    const price = prod.toinsPrice || 0;
    if (dash.wallet.availableToins < price) {
      throw new Error(`Insufficient Toins: requires ${price} Ƭ, available ${dash.wallet.availableToins} Ƭ.`);
    }
    const txRes = this.recordStaticTransaction(user.id, {
      txType: 'DEBIT',
      category: 'marketplace_purchase',
      amount: price,
      direction: -1,
      signedAmount: -price,
      sourceEvent: `Redeemed Digital Cosmetic: ${prod.name}`,
      sourceRef: prod.id,
      status: 'COMPLETED',
      idempotencyKey: `buy-${prod.id}`,
    });
    owned.push(productId);
    saveJson(invKey, owned);
    return {
      purchased: true,
      newBalance: txRes.balanceAfter,
      inventory: this.getDigitalInventoryStatic(user.id),
    };
  },

  getDigitalInventoryStatic(uid: string): {
    items: DigitalInventoryItem[];
    equippedBySlot: Record<string, EquippedCosmeticInfo>;
  } {
    const owned = loadJson<string[]>(`${STATIC_INV_KEY}_${uid}`, []);
    const eq = loadJson<Record<string, EquippedCosmeticInfo>>(`${STATIC_EQ_KEY}_${uid}`, {});
    const eqIds = new Set(Object.values(eq).map((x) => x.productId));
    const items: DigitalInventoryItem[] = owned
      .map((pid) => STATIC_PRODUCTS.find((p) => p.id === pid))
      .filter((p): p is ShopProduct => Boolean(p))
      .map((p) => ({
        inventoryId: `dinv-${p.id}`,
        productId: p.id,
        name: p.name,
        slug: p.slug,
        description: p.description,
        imageUrl: p.imageUrl,
        toinsPrice: p.toinsPrice || 0,
        compatibilityInfo: p.compatibilityInfo || 'TeenStack Profile',
        cosmeticSlot: p.cosmeticSlot || 'profile_frame',
        rarity: p.rarity || 'EPIC',
        previewTheme: p.previewTheme || {},
        acquiredAt: new Date().toISOString(),
        equipped: eqIds.has(p.id),
      }));
    return { items, equippedBySlot: eq };
  },

  equipCosmeticStatic(uid: string, productId: string, slot = '', equip = true) {
    const eqKey = `${STATIC_EQ_KEY}_${uid}`;
    const eq = loadJson<Record<string, EquippedCosmeticInfo>>(eqKey, {});
    const prod = STATIC_PRODUCTS.find((p) => p.id === productId);
    const targetSlot = slot || prod?.cosmeticSlot || 'profile_frame';
    if (!equip) {
      delete eq[targetSlot];
    } else if (prod) {
      eq[targetSlot] = {
        productId: prod.id,
        name: prod.name,
        imageUrl: prod.imageUrl,
        rarity: prod.rarity || 'EPIC',
        previewTheme: prod.previewTheme || {},
        equippedAt: new Date().toISOString(),
      };
    }
    saveJson(eqKey, eq);
    return this.getDigitalInventoryStatic(uid);
  },

  getOrdersStatic(uid: string): ShopOrder[] {
    return loadJson<ShopOrder[]>(`${STATIC_ORDERS_KEY}_${uid}`, []);
  },

  createOrderStatic(user: UserAccount, items: { productId: string; quantity: number }[], shippingAddress: string, guardianEmail: string): ShopOrder {
    let subtotal = 0;
    const lines = items.map((it) => {
      const p = STATIC_PRODUCTS.find((x) => x.id === it.productId) || STATIC_PRODUCTS[5];
      const unit = p.inrPrice || 2899;
      const line = unit * it.quantity;
      subtotal += line;
      return {
        productId: p.id,
        productTitle: p.name,
        quantity: it.quantity,
        unitPriceInr: unit,
        lineTotalInr: line,
      };
    });
    const shipping = subtotal >= 1999 ? 0 : 99;
    const total = subtotal + shipping;
    const requiresGuardian = user.verifiedAgeBand !== 'VERIFIED_18_PLUS';
    const order: ShopOrder = {
      id: `ord-${Date.now()}`,
      userId: user.id,
      orderStatus: requiresGuardian ? 'AWAITING_GUARDIAN_APPROVAL' : 'APPROVED_AWAITING_PAYMENT',
      subtotalInr: subtotal,
      shippingInr: shipping,
      totalInr: total,
      formattedTotal: `₹${total.toLocaleString('en-IN')}`,
      requiresGuardianApproval: requiresGuardian,
      guardianEmailMasked: guardianEmail ? `${guardianEmail.slice(0, 2)}•••@${guardianEmail.split('@')[1] || 'mail.com'}` : 'pa•••@example.com',
      devGuardianApprovalToken: requiresGuardian ? `gtok-${Date.now()}` : undefined,
      items: lines,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    void shippingAddress;
    const list = [order, ...this.getOrdersStatic(user.id)];
    saveJson(`${STATIC_ORDERS_KEY}_${user.id}`, list);
    return order;
  },

  updateOrderStatic(uid: string, orderId: string, patch: Partial<ShopOrder>): ShopOrder {
    const list = this.getOrdersStatic(uid);
    const idx = list.findIndex((o) => o.id === orderId);
    if (idx < 0) throw new Error('Order not found.');
    list[idx] = { ...list[idx], ...patch, updatedAt: new Date().toISOString() };
    saveJson(`${STATIC_ORDERS_KEY}_${uid}`, list);
    return list[idx];
  },
};
