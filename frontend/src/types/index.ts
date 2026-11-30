export type AppRoute =
  | 'landing'
  | 'login'
  | 'signup'
  | 'terms'
  | 'privacy'
  | 'verification'
  | 'parent-portal'
  | 'parent-consent-reply'
  | 'onboarding'
  | 'home'
  | 'posts'
  | 'opportunities'
  | 'communities'
  | 'toins'
  | 'shop'
  | 'admin'
  | 'chats'
  | 'create'
  | 'learn'
  | 'profile';

export type NavSection =
  | 'home'
  | 'posts'
  | 'opportunities'
  | 'communities'
  | 'toins'
  | 'shop'
  | 'admin'
  | 'chats'
  | 'create'
  | 'learn'
  | 'profile';

export type VerifiedAgeBand =
  | 'UNVERIFIED'
  | 'UNDER_13'
  | 'VERIFIED_13_17'
  | 'VERIFIED_18_PLUS';

export type AccountStatus =
  | 'PENDING_VERIFICATION'
  | 'AGE_VERIFIED_AWAITING_PARENT'
  | 'ACTIVE'
  | 'REJECTED_UNDER_13'
  | 'PARENT_REJECTED'
  | 'VERIFICATION_FAILED'
  | 'MANUAL_REVIEW'
  | 'CONSENT_WITHDRAWN_RESTRICTED';

export interface EquippedCosmeticInfo {
  productId: string;
  name: string;
  imageUrl?: string;
  rarity: string;
  previewTheme: {
    ringGradient?: string;
    glowShadow?: string;
    cardGradient?: string;
    bannerGradient?: string;
    accentColor?: string;
    badgeBg?: string;
    badgeBorder?: string;
    textGradient?: string;
    icon?: string;
    label?: string;
    color?: string;
    emotes?: string[];
    stickers?: string[];
  };
  equippedAt?: string;
}

export interface StudentVerificationOverview {
  accountStatus: AccountStatus;
  verifiedAgeBand: VerifiedAgeBand;
  environmentMode: 'live' | 'sandbox_mock';
  productionActivationDisabled: boolean;
  ageVerification: {
    status:
      | 'PENDING'
      | 'VERIFIED_13_17'
      | 'VERIFIED_18_PLUS'
      | 'UNDER_13'
      | 'VERIFICATION_FAILED'
      | 'MANUAL_REVIEW';
    verifiedAgeBand: VerifiedAgeBand;
    hostedUrl: string;
    expiresAt: string;
    completedAt?: string | null;
    isSandboxMock: boolean;
  } | null;
  parentVerification: {
    initiated: boolean;
    maskedParentMobile: string;
    relationshipType: string;
    inviteConsumed: boolean;
    inviteExpired: boolean;
    adultVerificationStatus: string;
    authorityVerificationStatus: string;
  } | null;
  parentalConsent: {
    consentTransactionId: string;
    status: 'APPROVED' | 'REJECTED' | 'WITHDRAWN';
    consentVersion: string;
    consentTimestamp: string;
    withdrawalTimestamp?: string | null;
  } | null;
}

export interface ParentPortalState {
  consentVersion: string;
  environmentMode: 'live' | 'sandbox_mock';
  productionActivationDisabled: boolean;
  student: {
    fullName: string;
    username: string;
    verifiedAgeBand: VerifiedAgeBand;
    accountStatus: AccountStatus;
  };
  parentVerification: {
    id: string;
    parentName: string;
    parentEmail: string;
    parentMobile: string;
    relationshipType: string;
    adultVerificationStatus: string;
    authorityVerificationStatus: string;
  };
  consent: {
    consentTransactionId: string;
    consentStatus: 'APPROVED' | 'REJECTED' | 'WITHDRAWN';
    consentVersion: string;
    consentTimestamp: string;
    withdrawalTimestamp?: string | null;
  } | null;
}

export interface PortfolioProject {
  id: string;
  title: string;
  summary: string;
  link: string;
  tag: string;
}

export interface PrivacySettings {
  profileVisibility: 'students_only' | 'connections' | 'public_mentors';
  dmPermission: 'connections_only' | 'verified_students';
  hideContactInfo: boolean;
  guardianEmail: string;
  contentSafetyFilter: boolean;
}

export interface StudentProfileData {
  subjects: string[];
  educationLevel: string;
  school: string;
  careerInterests: string[];
  skills: string[];
  generatedTags: string[];
  experienceYears: number;
  projectsCompleted: number;
  ratePerProject: string;
  targetClients: string;
  achievements: string[];
  competitions: string[];
  careerAim: string;
  desiredField: string;
  skillsToLearn: string[];
  avatarUrl: string;
  avatarPreset: string;
  bio: string;
  portfolioUrl: string;
  portfolioProjects: PortfolioProject[];
  privacy: PrivacySettings;
}

export interface UserAccount {
  id: string;
  fullName: string;
  username: string;
  email: string;
  phone: string;
  rawPhone?: string;
  dob: string;
  declaredDob?: string;
  verifiedAgeBand?: VerifiedAgeBand;
  accountStatus?: AccountStatus;
  role?: 'student' | 'parent' | 'compliance_admin';
  verificationOverview?: StudentVerificationOverview;
  toinsBalance?: number;
  equippedCosmetics?: Record<string, EquippedCosmeticInfo>;
  age: number;
  marketingOptIn: boolean;
  onboardingStep: number;
  onboardingCompleted: boolean;
  profile: StudentProfileData;
  createdAt: string;
}

export interface PostComment {
  id: string;
  authorId?: string;
  author: string;
  avatar: string;
  text: string;
  time: string;
}

export interface FeedPost {
  id: string;
  authorId: string;
  authorName: string;
  authorHandle: string;
  authorSchool: string;
  authorAvatar: string;
  category:
    | 'story'
    | 'post'
    | 'reel'
    | 'project'
    | 'achievement'
    | 'tutorial'
    | 'video'
    | 'certificate';
  title: string;
  content: string;
  mediaType:
    | 'none'
    | 'landscape_illustration'
    | 'code_preview'
    | 'certificate_card'
    | 'video_showcase'
    | 'image';
  mediaMeta: Record<string, any>;
  skillTags: string[];
  likesCount: number;
  comments: PostComment[];
  sharesCount: number;
  createdAt: string;
}

export interface PeerStudent {
  id: string;
  name: string;
  handle: string;
  age: number;
  school: string;
  avatarPreset: string;
  headline: string;
  bio: string;
  skills: string[];
  tags: string[];
  mutualConnections: number;
  projects: PortfolioProject[];
  achievements: string[];
  online: boolean;
  equippedCosmetics?: Record<string, EquippedCosmeticInfo>;
}

export interface OpportunityItem {
  id: string;
  title: string;
  organization: string;
  type: 'Hackathon' | 'Competition' | 'Internship' | 'Workshop' | 'Student Bounty';
  deadline: string;
  Mode: 'Remote' | 'Hybrid' | 'In-Person';
  reward: string;
  ageRange: string;
  skills: string[];
  description: string;
  featured?: boolean;
}

export interface CourseItem {
  id: string;
  title: string;
  track: string;
  level: 'Beginner' | 'Intermediate' | 'Advanced';
  duration: string;
  lessonsCount: number;
  completedLessons: number;
  mentor: string;
  skills: string[];
  summary: string;
  modules: { id: string; title: string; duration: string }[];
}

export interface ChatThread {
  id: string;
  name: string;
  handle: string;
  roleBadge: string;
  avatarPreset: string;
  online: boolean;
  unread: number;
  isGroup?: boolean;
}

export interface ChatMessage {
  id: string;
  threadId: string;
  senderId: string;
  senderName: string;
  text: string;
  createdAt: string;
}

export interface UserInteraction {
  target_type: string;
  target_id: string;
  meta_json?: string;
}

// =============================================================================
// MODULE A: TEENSTACK COMMUNITIES TYPES
// =============================================================================
export type CommunityRoleKey = 'owner' | 'admin' | 'moderator' | 'member';
export type CommunityChannelType = 'text' | 'announcement' | 'forum' | 'qa' | 'voice';

export interface CommunitySummary {
  id: string;
  ownerId: string;
  name: string;
  slug: string;
  description: string;
  category: string;
  iconUrl: string;
  bannerUrl: string;
  visibility: 'public' | 'private' | 'verified_teens';
  rulesText: string;
  approvalRequired: boolean;
  isTrending: boolean;
  membersCount: number;
  myRole: CommunityRoleKey | null;
  membershipStatus: 'ACTIVE' | 'PENDING_APPROVAL' | 'BANNED' | 'NONE';
  unreadCount: number;
  isStudentCreated: boolean;
  lastActivityAt: string;
  createdAt: string;
}

export interface CommunityChannel {
  id: string;
  communityId: string;
  name: string;
  slug: string;
  channelType: CommunityChannelType;
  topic: string;
  sortOrder: number;
  slowmodeSeconds: number;
  unreadCount: number;
}

export interface CommunityRoleDef {
  roleKey: CommunityRoleKey;
  displayName: string;
  colorHex: string;
  permissions: Record<string, boolean>;
}

export interface CommunityMemberInfo {
  userId: string;
  fullName: string;
  username: string;
  avatar: string;
  role: CommunityRoleKey;
  online: boolean;
  communityBadge?: {
    name: string;
    icon: string;
    label: string;
    color: string;
  } | null;
  joinedAt: string;
}

export interface CommunityMessage {
  id: string;
  communityId: string;
  channelId: string;
  senderId: string;
  senderName: string;
  senderHandle: string;
  senderAvatar: string;
  senderRole: CommunityRoleKey;
  senderBadge?: {
    name: string;
    icon: string;
    label: string;
    color: string;
  } | null;
  parentMessageId?: string | null;
  replyToId?: string | null;
  replyPreview?: {
    id: string;
    senderName: string;
    content: string;
  } | null;
  threadRepliesCount: number;
  content: string;
  isDeleted: boolean;
  codeLanguage: string;
  mentions: string[];
  isPinned: boolean;
  isHelpfulAnswer: boolean;
  reactions: {
    emoji: string;
    count: number;
    userIds: string[];
  }[];
  attachments: {
    id: string;
    url: string;
    fileName: string;
    mimeType: string;
    byteSize: number;
  }[];
  editedAt?: string | null;
  createdAt: string;
}

export interface CommunitiesDashboardResponse {
  categories: string[];
  joinedCommunities: CommunitySummary[];
  recommendedCommunities: CommunitySummary[];
  trendingCommunities: CommunitySummary[];
  recentlyActiveCommunities: CommunitySummary[];
  studentCreatedCommunities: CommunitySummary[];
  allCommunities: CommunitySummary[];
  totalUnreadCount: number;
}

export interface CommunityDetailResponse {
  community: CommunitySummary;
  channels: CommunityChannel[];
  roles: CommunityRoleDef[];
  members: CommunityMemberInfo[];
  pendingRequests: {
    userId: string;
    fullName: string;
    username: string;
    requestedAt: string;
  }[];
  openReportsCount: number;
}

export interface CommunityReportItem {
  id: string;
  reporter_id: string;
  reporter_username?: string;
  community_id: string;
  community_name?: string;
  message_id?: string | null;
  target_user_id?: string | null;
  reason_category: string;
  details: string;
  status: 'OPEN' | 'UNDER_REVIEW' | 'ACTIONED' | 'DISMISSED';
  message_excerpt?: string | null;
  created_at: string;
}

// =============================================================================
// MODULE B: TOINS VIRTUAL ECONOMY TYPES
// =============================================================================
export interface RewardRuleItem {
  ruleCode: string;
  title: string;
  description: string;
  category: string;
  toinsAmount: number;
  baseAmount: number;
  dailyLimitCount: number;
  weeklyLimitCount: number;
  claimedTodayCount: number;
  claimedThisWeekCount: number;
  cooldownSeconds: number;
  cooldownRemainingSeconds: number;
  requiresVerification: boolean;
  canClaimNow: boolean;
}

export interface ToinsTransaction {
  id: string;
  userId: string;
  txType: 'CREDIT' | 'DEBIT' | 'REFUND' | 'REVERSAL' | 'ADJUSTMENT';
  category: string;
  amount: number;
  direction: 1 | -1;
  signedAmount: number;
  balanceAfter: number;
  sourceEvent: string;
  sourceRef: string;
  status: 'COMPLETED' | 'PENDING' | 'REVERSED' | 'FAILED';
  idempotencyKey: string;
  createdAt: string;
}

export interface ToinsWalletDashboard {
  currency: { name: string; symbol: string };
  wallet: {
    userId: string;
    availableToins: number;
    formattedBalance: string;
    lifetimeEarned: number;
    lifetimeSpent: number;
    pendingRewards: number;
    eligibilityStatus: 'ELIGIBLE' | 'FROZEN_REVIEW' | 'SUSPENDED';
    streakDays: number;
    earnedToday: number;
    dailyEarnCap: number;
    earnedThisWeek: number;
    weeklyEarnCap: number;
    promoMultiplier: number;
    promoCampaignName: string;
  };
  advertisingEligibility: {
    eligible: boolean;
    reason: string;
    verifiedAgeBand: string;
    currencySymbol: string;
  };
  rewardBreakdown: Record<string, number>;
  rewardRules: RewardRuleItem[];
  transactions: ToinsTransaction[];
}

// =============================================================================
// MODULE C: TEENSTACK SHOP (DIGITAL Ƭ + PHYSICAL ₹ INR) TYPES
// =============================================================================
export interface ShopCategory {
  id: string;
  slug: string;
  name: string;
  productKind: 'DIGITAL' | 'PHYSICAL';
}

export interface ShopProduct {
  id: string;
  categoryId: string;
  productKind: 'DIGITAL' | 'PHYSICAL';
  slug: string;
  name: string;
  description: string;
  imageUrl: string;
  toinsPrice?: number | null;
  inrPrice?: number | null;
  formattedPrice: string;
  brand: string;
  sellerName?: string;
  compatibilityInfo?: string;
  specs?: Record<string, string>;
  deliveryEstimate?: string;
  returnPolicy?: string;
  warrantyInfo?: string;
  availabilityStatus: 'AVAILABLE' | 'LIMITED' | 'OUT_OF_STOCK' | 'ARCHIVED';
  expiresAt?: string | null;
  featured: boolean;
  purchasesCount: number;
  // Digital-specific
  cosmeticSlot?: string;
  rarity?: string;
  previewTheme?: EquippedCosmeticInfo['previewTheme'];
  ownedByMe?: boolean;
  equippedByMe?: boolean;
  // Physical-specific
  stockQty?: number;
  availableStock?: number;
  sku?: string;
}

export interface DigitalInventoryItem {
  inventoryId: string;
  productId: string;
  name: string;
  slug: string;
  description: string;
  imageUrl: string;
  toinsPrice: number;
  compatibilityInfo: string;
  cosmeticSlot: string;
  rarity: string;
  previewTheme: EquippedCosmeticInfo['previewTheme'];
  acquiredAt: string;
  expiresAt?: string | null;
  equipped: boolean;
}

export interface ShopOrder {
  id: string;
  userId: string;
  orderStatus:
    | 'AWAITING_GUARDIAN_APPROVAL'
    | 'APPROVED_AWAITING_PAYMENT'
    | 'PAID_CONFIRMED'
    | 'PROCESSING'
    | 'SHIPPED'
    | 'DELIVERED'
    | 'PAYMENT_FAILED'
    | 'CANCELLED'
    | 'REFUNDED';
  subtotalInr: number;
  shippingInr: number;
  totalInr: number;
  formattedTotal: string;
  requiresGuardianApproval: boolean;
  guardianApprovedAt?: string | null;
  guardianEmailMasked?: string;
  checkoutSessionId?: string | null;
  devGuardianApprovalToken?: string;
  items: {
    productId: string;
    productTitle: string;
    quantity: number;
    unitPriceInr: number;
    lineTotalInr: number;
  }[];
  payment?: {
    status: string;
    providerRef: string;
    webhookVerified: boolean;
    verifiedAt?: string | null;
  } | null;
  shipment?: {
    carrierName: string;
    trackingNumber: string;
    status: string;
    estimatedDelivery: string;
    timeline: { status: string; note: string; at: string }[];
  } | null;
  createdAt: string;
  updatedAt: string;
  // Admin extras
  studentUsername?: string;
  studentFullName?: string;
  verifiedAgeBand?: string;
}

// =============================================================================
// MODULE D: RBAC ADMIN DASHBOARD TYPES
// =============================================================================
export interface AdminOverviewData {
  metrics: {
    totalUsers: number;
    dailyActiveUsers: number;
    activeCommunities: number;
    communityMessagesCount: number;
    learningCompletionRate: number;
    totalToinsIssued: number;
    totalToinsSpent: number;
    totalOrders: number;
    paidOrders: number;
    marketplaceConversion: number;
    openReportsTotal: number;
    fraudAlertsCount: number;
  };
  popularDigital: { id: string; name: string; toins_price: number; purchases_count: number }[];
  popularPhysical: {
    id: string;
    name: string;
    inr_price: number;
    purchases_count: number;
    stock_qty: number;
    reserved_qty: number;
  }[];
  fraudAlerts: {
    id: string;
    user_id: string;
    username?: string;
    full_name?: string;
    rule_code: string;
    verdict: string;
    risk_score: number;
    reason: string;
    created_at: string;
  }[];
  economyConfig: {
    dailyEarnCap: number;
    weeklyEarnCap: number;
    maxWalletBalance: number;
    promoMultiplier: number;
    promoCampaignName: string;
    rewardExpirationDays: number;
  };
  rewardRules: {
    rule_code: string;
    title: string;
    description: string;
    category: string;
    toins_amount: number;
    daily_limit_count: number;
    weekly_limit_count: number;
    cooldown_seconds: number;
    is_active: number;
  }[];
  recentModerationActions: {
    id: string;
    actor_id: string;
    target_type: string;
    target_id: string;
    action_type: string;
    reason: string;
    created_at: string;
  }[];
}

export interface AdminUserRow {
  id: string;
  fullName: string;
  username: string;
  email: string;
  role: string;
  verifiedAgeBand: string;
  accountStatus: string;
  toinsBalance: number;
  walletStatus: string;
  createdAt: string;
}
