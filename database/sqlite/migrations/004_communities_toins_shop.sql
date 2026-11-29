-- =============================================================================
-- TeenStack Migration 004: Communities, Toins Virtual Economy & Unified Shop
-- Reuses existing `users(id)` authentication & verification architecture.
-- =============================================================================

PRAGMA foreign_keys = ON;

-- -----------------------------------------------------------------------------
-- MODULE A: TEENSTACK COMMUNITIES (Discord-Inspired Student Servers & Channels)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS communities (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL,
  icon_url TEXT NOT NULL DEFAULT '',
  banner_url TEXT NOT NULL DEFAULT '',
  visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'private', 'verified_teens')),
  rules_text TEXT NOT NULL DEFAULT '',
  approval_required INTEGER NOT NULL DEFAULT 0,
  is_trending INTEGER NOT NULL DEFAULT 0,
  is_archived INTEGER NOT NULL DEFAULT 0,
  members_count INTEGER NOT NULL DEFAULT 1,
  last_activity_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_communities_category ON communities(category, is_archived);
CREATE INDEX IF NOT EXISTS idx_communities_activity ON communities(last_activity_at DESC);

CREATE TABLE IF NOT EXISTS community_roles (
  id TEXT PRIMARY KEY,
  community_id TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
  role_key TEXT NOT NULL CHECK (role_key IN ('owner', 'admin', 'moderator', 'member')),
  display_name TEXT NOT NULL,
  color_hex TEXT NOT NULL DEFAULT '#27D9D0',
  permissions_json TEXT NOT NULL DEFAULT '{}',
  priority INTEGER NOT NULL DEFAULT 0,
  UNIQUE (community_id, role_key)
);

CREATE TABLE IF NOT EXISTS community_members (
  community_id TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'admin', 'moderator', 'member')),
  membership_status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (membership_status IN ('ACTIVE', 'PENDING_APPROVAL', 'BANNED')),
  notifications_level TEXT NOT NULL DEFAULT 'all' CHECK (notifications_level IN ('all', 'mentions', 'muted')),
  channel_reads_json TEXT NOT NULL DEFAULT '{}',
  joined_at TEXT NOT NULL,
  PRIMARY KEY (community_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_community_members_user ON community_members(user_id, membership_status);

CREATE TABLE IF NOT EXISTS community_channels (
  id TEXT PRIMARY KEY,
  community_id TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  channel_type TEXT NOT NULL DEFAULT 'text' CHECK (channel_type IN ('text', 'announcement', 'forum', 'qa', 'voice')),
  topic TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_archived INTEGER NOT NULL DEFAULT 0,
  slowmode_seconds INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  UNIQUE (community_id, slug)
);

CREATE INDEX IF NOT EXISTS idx_community_channels_comm ON community_channels(community_id, is_archived, sort_order);

CREATE TABLE IF NOT EXISTS community_messages (
  id TEXT PRIMARY KEY,
  community_id TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
  channel_id TEXT NOT NULL REFERENCES community_channels(id) ON DELETE CASCADE,
  sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sender_name TEXT NOT NULL,
  sender_handle TEXT NOT NULL,
  sender_avatar TEXT NOT NULL,
  sender_role TEXT NOT NULL DEFAULT 'member',
  parent_message_id TEXT REFERENCES community_messages(id) ON DELETE SET NULL,
  reply_to_id TEXT REFERENCES community_messages(id) ON DELETE SET NULL,
  content TEXT NOT NULL,
  code_language TEXT NOT NULL DEFAULT '',
  mentions_json TEXT NOT NULL DEFAULT '[]',
  is_pinned INTEGER NOT NULL DEFAULT 0,
  is_helpful_answer INTEGER NOT NULL DEFAULT 0,
  edited_at TEXT,
  deleted_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_comm_messages_channel_time ON community_messages(channel_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_comm_messages_pinned ON community_messages(channel_id, is_pinned);
CREATE INDEX IF NOT EXISTS idx_comm_messages_thread ON community_messages(parent_message_id);

CREATE TABLE IF NOT EXISTS message_reactions (
  message_id TEXT NOT NULL REFERENCES community_messages(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  emoji TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (message_id, user_id, emoji)
);

CREATE TABLE IF NOT EXISTS message_attachments (
  id TEXT PRIMARY KEY,
  message_id TEXT NOT NULL REFERENCES community_messages(id) ON DELETE CASCADE,
  uploader_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  file_url TEXT NOT NULL,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  byte_size INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_message_attachments_msg ON message_attachments(message_id);

CREATE TABLE IF NOT EXISTS community_reports (
  id TEXT PRIMARY KEY,
  reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  community_id TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
  message_id TEXT REFERENCES community_messages(id) ON DELETE SET NULL,
  target_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  reason_category TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'ACTIONED', 'DISMISSED')),
  reviewed_by TEXT,
  resolution_note TEXT NOT NULL DEFAULT '',
  reviewed_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_community_reports_comm_status ON community_reports(community_id, status);

-- -----------------------------------------------------------------------------
-- MODULE B: TOINS VIRTUAL ECONOMY (Ƭ) — IMMUTABLE LEDGER & REWARDS ENGINE
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS toins_wallets (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  available_balance INTEGER NOT NULL DEFAULT 0 CHECK (available_balance >= 0),
  lifetime_earned INTEGER NOT NULL DEFAULT 0 CHECK (lifetime_earned >= 0),
  lifetime_spent INTEGER NOT NULL DEFAULT 0 CHECK (lifetime_spent >= 0),
  pending_balance INTEGER NOT NULL DEFAULT 0 CHECK (pending_balance >= 0),
  wallet_status TEXT NOT NULL DEFAULT 'ELIGIBLE' CHECK (wallet_status IN ('ELIGIBLE', 'UNDER_REVIEW', 'FROZEN')),
  streak_days INTEGER NOT NULL DEFAULT 0,
  last_streak_date TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS toins_transactions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tx_type TEXT NOT NULL CHECK (tx_type IN ('CREDIT', 'DEBIT', 'REVERSAL', 'REFUND', 'ADJUSTMENT')),
  category TEXT NOT NULL CHECK (category IN (
    'learning_reward',
    'skill_challenge',
    'community_participation',
    'project_contribution',
    'promotional_reward',
    'sponsored_reward',
    'marketplace_purchase',
    'refund',
    'admin_adjustment'
  )),
  amount INTEGER NOT NULL CHECK (amount > 0),
  direction INTEGER NOT NULL CHECK (direction IN (1, -1)),
  balance_after INTEGER NOT NULL CHECK (balance_after >= 0),
  source_event TEXT NOT NULL,
  source_ref TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'COMPLETED' CHECK (status IN ('PENDING', 'COMPLETED', 'REVERSED', 'FAILED')),
  idempotency_key TEXT UNIQUE NOT NULL,
  reversed_by_tx_id TEXT,
  audit_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_toins_tx_user_time ON toins_transactions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_toins_tx_category ON toins_transactions(category, created_at DESC);

CREATE TABLE IF NOT EXISTS reward_rules (
  rule_code TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  toins_amount INTEGER NOT NULL CHECK (toins_amount >= 0),
  daily_limit_count INTEGER NOT NULL DEFAULT 5,
  weekly_limit_count INTEGER NOT NULL DEFAULT 25,
  cooldown_seconds INTEGER NOT NULL DEFAULT 15,
  is_active INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS toins_economy_config (
  config_key TEXT PRIMARY KEY,
  daily_earn_cap INTEGER NOT NULL DEFAULT 300,
  weekly_earn_cap INTEGER NOT NULL DEFAULT 1500,
  max_wallet_balance INTEGER NOT NULL DEFAULT 50000,
  promo_multiplier REAL NOT NULL DEFAULT 1.0,
  promo_campaign_name TEXT NOT NULL DEFAULT '',
  reward_expiration_days INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reward_events (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rule_code TEXT NOT NULL REFERENCES reward_rules(rule_code),
  source_ref TEXT NOT NULL,
  verification_proof_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'VERIFIED',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reward_claims (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rule_code TEXT NOT NULL REFERENCES reward_rules(rule_code),
  source_ref TEXT NOT NULL,
  transaction_id TEXT NOT NULL REFERENCES toins_transactions(id),
  amount_awarded INTEGER NOT NULL,
  claimed_at TEXT NOT NULL,
  UNIQUE (user_id, rule_code, source_ref)
);

CREATE INDEX IF NOT EXISTS idx_reward_claims_user_time ON reward_claims(user_id, claimed_at DESC);

CREATE TABLE IF NOT EXISTS reward_verifications (
  id TEXT PRIMARY KEY,
  claim_id TEXT REFERENCES reward_claims(id) ON DELETE SET NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  verifier_type TEXT NOT NULL,
  verdict TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_reward_verif_verdict ON reward_verifications(verdict, created_at DESC);

CREATE TABLE IF NOT EXISTS advertising_eligibility (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  is_eligible INTEGER NOT NULL DEFAULT 0,
  ineligibility_reason TEXT NOT NULL DEFAULT 'MINOR_PROTECTION_DPDP',
  verified_age_band TEXT NOT NULL,
  country_code TEXT NOT NULL DEFAULT 'IN',
  sponsored_opt_in INTEGER NOT NULL DEFAULT 0,
  last_evaluated_at TEXT NOT NULL
);

-- -----------------------------------------------------------------------------
-- MODULE C: TEENSTACK SHOP — DIGITAL (TOINS) & PHYSICAL (INR ₹) MARKETPLACES
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS shop_categories (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  product_kind TEXT NOT NULL CHECK (product_kind IN ('DIGITAL', 'PHYSICAL')),
  description TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS shop_products (
  id TEXT PRIMARY KEY,
  category_id TEXT NOT NULL REFERENCES shop_categories(id),
  product_kind TEXT NOT NULL CHECK (product_kind IN ('DIGITAL', 'PHYSICAL')),
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  image_url TEXT NOT NULL DEFAULT '',
  gallery_json TEXT NOT NULL DEFAULT '[]',
  toins_price INTEGER CHECK (toins_price IS NULL OR toins_price > 0),
  inr_price INTEGER CHECK (inr_price IS NULL OR inr_price > 0),
  brand TEXT NOT NULL DEFAULT 'TeenStack Originals',
  seller_name TEXT NOT NULL DEFAULT 'TeenStack Verified Store',
  specs_json TEXT NOT NULL DEFAULT '{}',
  compatibility_info TEXT NOT NULL DEFAULT 'Compatible with all TeenStack Profiles & Communities',
  delivery_estimate TEXT NOT NULL DEFAULT '',
  return_policy TEXT NOT NULL DEFAULT '',
  warranty_info TEXT NOT NULL DEFAULT '',
  availability_status TEXT NOT NULL DEFAULT 'AVAILABLE' CHECK (availability_status IN ('AVAILABLE', 'LIMITED', 'OUT_OF_STOCK', 'ARCHIVED')),
  expires_at TEXT,
  featured INTEGER NOT NULL DEFAULT 0,
  purchases_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (
    (product_kind = 'DIGITAL' AND toins_price IS NOT NULL AND inr_price IS NULL) OR
    (product_kind = 'PHYSICAL' AND inr_price IS NOT NULL AND toins_price IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_shop_products_kind_status ON shop_products(product_kind, availability_status);

CREATE TABLE IF NOT EXISTS digital_product_assets (
  product_id TEXT PRIMARY KEY REFERENCES shop_products(id) ON DELETE CASCADE,
  cosmetic_slot TEXT NOT NULL CHECK (cosmetic_slot IN (
    'profile_frame',
    'profile_skin',
    'nameplate',
    'community_badge',
    'sticker_pack',
    'profile_effect'
  )),
  preview_theme_json TEXT NOT NULL DEFAULT '{}',
  rarity TEXT NOT NULL DEFAULT 'EPIC'
);

CREATE TABLE IF NOT EXISTS digital_inventory (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES shop_products(id),
  transaction_id TEXT NOT NULL REFERENCES toins_transactions(id),
  acquired_at TEXT NOT NULL,
  expires_at TEXT,
  UNIQUE (user_id, product_id)
);

CREATE INDEX IF NOT EXISTS idx_digital_inventory_user ON digital_inventory(user_id);

CREATE TABLE IF NOT EXISTS equipped_cosmetics (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cosmetic_slot TEXT NOT NULL CHECK (cosmetic_slot IN (
    'profile_frame',
    'profile_skin',
    'nameplate',
    'community_badge',
    'sticker_pack',
    'profile_effect'
  )),
  product_id TEXT NOT NULL REFERENCES shop_products(id) ON DELETE CASCADE,
  equipped_at TEXT NOT NULL,
  PRIMARY KEY (user_id, cosmetic_slot)
);

CREATE TABLE IF NOT EXISTS physical_inventory (
  product_id TEXT PRIMARY KEY REFERENCES shop_products(id) ON DELETE CASCADE,
  stock_qty INTEGER NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
  reserved_qty INTEGER NOT NULL DEFAULT 0 CHECK (reserved_qty >= 0),
  sku TEXT UNIQUE NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  order_status TEXT NOT NULL CHECK (order_status IN (
    'AWAITING_GUARDIAN_APPROVAL',
    'GUARDIAN_REJECTED',
    'APPROVED_AWAITING_PAYMENT',
    'PAID_CONFIRMED',
    'SHIPPED',
    'DELIVERED',
    'CANCELLED',
    'REFUNDED'
  )),
  subtotal_inr INTEGER NOT NULL CHECK (subtotal_inr > 0),
  shipping_inr INTEGER NOT NULL DEFAULT 0,
  total_inr INTEGER NOT NULL CHECK (total_inr > 0),
  requires_guardian_approval INTEGER NOT NULL DEFAULT 1,
  guardian_approval_token_hash TEXT UNIQUE,
  guardian_approved_at TEXT,
  guardian_email_masked TEXT NOT NULL DEFAULT '',
  shipping_address_enc TEXT NOT NULL DEFAULT '',
  checkout_session_id TEXT UNIQUE,
  idempotency_key TEXT UNIQUE NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_orders_user_time ON orders(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS order_items (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES shop_products(id),
  product_title TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price_inr INTEGER NOT NULL CHECK (unit_price_inr > 0),
  line_total_inr INTEGER NOT NULL CHECK (line_total_inr > 0)
);

CREATE TABLE IF NOT EXISTS payment_records (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  provider_name TEXT NOT NULL DEFAULT 'razorpay_teenstack_verified',
  provider_payment_ref TEXT UNIQUE NOT NULL,
  amount_inr INTEGER NOT NULL CHECK (amount_inr > 0),
  payment_status TEXT NOT NULL CHECK (payment_status IN (
    'PENDING',
    'CAPTURED_WEBHOOK_VERIFIED',
    'FAILED',
    'REFUNDED'
  )),
  webhook_signature_verified INTEGER NOT NULL DEFAULT 0,
  verified_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS shipment_records (
  id TEXT PRIMARY KEY,
  order_id TEXT UNIQUE NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  carrier_name TEXT NOT NULL DEFAULT 'BlueDart Student Express',
  tracking_number TEXT NOT NULL,
  shipment_status TEXT NOT NULL DEFAULT 'PREPARING' CHECK (shipment_status IN (
    'PREPARING',
    'IN_TRANSIT',
    'OUT_FOR_DELIVERY',
    'DELIVERED'
  )),
  estimated_delivery TEXT NOT NULL,
  timeline_json TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS refunds (
  id TEXT PRIMARY KEY,
  order_id TEXT REFERENCES orders(id) ON DELETE SET NULL,
  toins_tx_id TEXT REFERENCES toins_transactions(id) ON DELETE SET NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  refund_kind TEXT NOT NULL CHECK (refund_kind IN ('PHYSICAL_INR', 'DIGITAL_TOINS')),
  amount_value INTEGER NOT NULL CHECK (amount_value > 0),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'APPROVED' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  processed_by TEXT NOT NULL DEFAULT 'compliance_admin',
  created_at TEXT NOT NULL
);

-- -----------------------------------------------------------------------------
-- MODULE D: ADMIN MODERATION & GOVERNANCE AUDIT ACTIONS
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS moderation_actions (
  id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  action_type TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_moderation_actions_time ON moderation_actions(created_at DESC);
