-- =============================================================================
-- TEENSTACK — POSTGRESQL EXTENSION: COMMUNITIES, TOINS (Ƭ), SHOP & ADMIN (28 TABLES)
-- File: database/postgresql/003_communities_toins_shop_postgres.sql
-- Extends existing 38-table PostgreSQL database to 66 normalized relational tables!
-- =============================================================================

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
  approval_required BOOLEAN NOT NULL DEFAULT FALSE,
  is_trending BOOLEAN NOT NULL DEFAULT FALSE,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  members_count INTEGER NOT NULL DEFAULT 1,
  last_activity_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS community_roles (
  id TEXT PRIMARY KEY,
  community_id TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
  role_key TEXT NOT NULL CHECK (role_key IN ('owner', 'admin', 'moderator', 'member')),
  display_name TEXT NOT NULL,
  color_hex TEXT NOT NULL DEFAULT '#27D9D0',
  permissions JSONB NOT NULL DEFAULT '{}'::jsonb,
  priority SMALLINT NOT NULL DEFAULT 0,
  UNIQUE (community_id, role_key)
);

CREATE TABLE IF NOT EXISTS community_members (
  community_id TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'admin', 'moderator', 'member')),
  membership_status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (membership_status IN ('ACTIVE', 'PENDING_APPROVAL', 'BANNED')),
  notifications_level TEXT NOT NULL DEFAULT 'all' CHECK (notifications_level IN ('all', 'mentions', 'muted')),
  channel_reads JSONB NOT NULL DEFAULT '{}'::jsonb,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (community_id, user_id)
);

CREATE TABLE IF NOT EXISTS community_channels (
  id TEXT PRIMARY KEY,
  community_id TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  channel_type TEXT NOT NULL DEFAULT 'text' CHECK (channel_type IN ('text', 'announcement', 'forum', 'qa', 'voice')),
  topic TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  slowmode_seconds INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (community_id, slug)
);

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
  mentions TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
  is_helpful_answer BOOLEAN NOT NULL DEFAULT FALSE,
  edited_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS message_reactions (
  message_id TEXT NOT NULL REFERENCES community_messages(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  emoji TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (message_id, user_id, emoji)
);

CREATE TABLE IF NOT EXISTS message_attachments (
  id TEXT PRIMARY KEY,
  message_id TEXT NOT NULL REFERENCES community_messages(id) ON DELETE CASCADE,
  uploader_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  file_url TEXT NOT NULL,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  byte_size BIGINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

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
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- TOINS ECONOMY (Ƭ)
CREATE TABLE IF NOT EXISTS toins_wallets (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  available_balance INTEGER NOT NULL DEFAULT 0 CHECK (available_balance >= 0),
  lifetime_earned INTEGER NOT NULL DEFAULT 0 CHECK (lifetime_earned >= 0),
  lifetime_spent INTEGER NOT NULL DEFAULT 0 CHECK (lifetime_spent >= 0),
  pending_balance INTEGER NOT NULL DEFAULT 0 CHECK (pending_balance >= 0),
  wallet_status TEXT NOT NULL DEFAULT 'ELIGIBLE' CHECK (wallet_status IN ('ELIGIBLE', 'UNDER_REVIEW', 'FROZEN')),
  streak_days INTEGER NOT NULL DEFAULT 0,
  last_streak_date TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS toins_transactions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tx_type TEXT NOT NULL CHECK (tx_type IN ('CREDIT', 'DEBIT', 'REVERSAL', 'REFUND', 'ADJUSTMENT')),
  category TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  direction SMALLINT NOT NULL CHECK (direction IN (1, -1)),
  balance_after INTEGER NOT NULL CHECK (balance_after >= 0),
  source_event TEXT NOT NULL,
  source_ref TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'COMPLETED',
  idempotency_key TEXT UNIQUE NOT NULL,
  reversed_by_tx_id TEXT,
  audit JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS reward_rules (
  rule_code TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  toins_amount INTEGER NOT NULL CHECK (toins_amount >= 0),
  daily_limit_count INTEGER NOT NULL DEFAULT 5,
  weekly_limit_count INTEGER NOT NULL DEFAULT 25,
  cooldown_seconds INTEGER NOT NULL DEFAULT 15,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS toins_economy_config (
  config_key TEXT PRIMARY KEY,
  daily_earn_cap INTEGER NOT NULL DEFAULT 300,
  weekly_earn_cap INTEGER NOT NULL DEFAULT 1500,
  max_wallet_balance INTEGER NOT NULL DEFAULT 50000,
  promo_multiplier DOUBLE PRECISION NOT NULL DEFAULT 1.0,
  promo_campaign_name TEXT NOT NULL DEFAULT '',
  reward_expiration_days INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS reward_events (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rule_code TEXT NOT NULL REFERENCES reward_rules(rule_code),
  source_ref TEXT NOT NULL,
  verification_proof JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'VERIFIED',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS reward_claims (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rule_code TEXT NOT NULL REFERENCES reward_rules(rule_code),
  source_ref TEXT NOT NULL,
  transaction_id TEXT NOT NULL REFERENCES toins_transactions(id),
  amount_awarded INTEGER NOT NULL,
  claimed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, rule_code, source_ref)
);

CREATE TABLE IF NOT EXISTS reward_verifications (
  id TEXT PRIMARY KEY,
  claim_id TEXT REFERENCES reward_claims(id) ON DELETE SET NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  verifier_type TEXT NOT NULL,
  verdict TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS advertising_eligibility (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  is_eligible BOOLEAN NOT NULL DEFAULT FALSE,
  ineligibility_reason TEXT NOT NULL DEFAULT 'MINOR_PROTECTION_DPDP',
  verified_age_band TEXT NOT NULL,
  country_code TEXT NOT NULL DEFAULT 'IN',
  sponsored_opt_in BOOLEAN NOT NULL DEFAULT FALSE,
  last_evaluated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- TEENSTACK SHOP (DIGITAL + PHYSICAL)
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
  gallery JSONB NOT NULL DEFAULT '[]'::jsonb,
  toins_price INTEGER,
  inr_price INTEGER,
  brand TEXT NOT NULL DEFAULT 'TeenStack Originals',
  seller_name TEXT NOT NULL DEFAULT 'TeenStack Verified Store',
  specs JSONB NOT NULL DEFAULT '{}'::jsonb,
  compatibility_info TEXT NOT NULL DEFAULT 'Compatible with all TeenStack Profiles & Communities',
  delivery_estimate TEXT NOT NULL DEFAULT '',
  return_policy TEXT NOT NULL DEFAULT '',
  warranty_info TEXT NOT NULL DEFAULT '',
  availability_status TEXT NOT NULL DEFAULT 'AVAILABLE',
  expires_at TIMESTAMPTZ,
  featured BOOLEAN NOT NULL DEFAULT FALSE,
  purchases_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (
    (product_kind = 'DIGITAL' AND toins_price IS NOT NULL AND inr_price IS NULL) OR
    (product_kind = 'PHYSICAL' AND inr_price IS NOT NULL AND toins_price IS NULL)
  )
);

CREATE TABLE IF NOT EXISTS digital_product_assets (
  product_id TEXT PRIMARY KEY REFERENCES shop_products(id) ON DELETE CASCADE,
  cosmetic_slot TEXT NOT NULL,
  preview_theme JSONB NOT NULL DEFAULT '{}'::jsonb,
  rarity TEXT NOT NULL DEFAULT 'EPIC'
);

CREATE TABLE IF NOT EXISTS digital_inventory (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES shop_products(id),
  transaction_id TEXT NOT NULL REFERENCES toins_transactions(id),
  acquired_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ,
  UNIQUE (user_id, product_id)
);

CREATE TABLE IF NOT EXISTS equipped_cosmetics (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cosmetic_slot TEXT NOT NULL,
  product_id TEXT NOT NULL REFERENCES shop_products(id) ON DELETE CASCADE,
  equipped_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, cosmetic_slot)
);

CREATE TABLE IF NOT EXISTS physical_inventory (
  product_id TEXT PRIMARY KEY REFERENCES shop_products(id) ON DELETE CASCADE,
  stock_qty INTEGER NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
  reserved_qty INTEGER NOT NULL DEFAULT 0 CHECK (reserved_qty >= 0),
  sku TEXT UNIQUE NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  order_status TEXT NOT NULL,
  subtotal_inr INTEGER NOT NULL CHECK (subtotal_inr > 0),
  shipping_inr INTEGER NOT NULL DEFAULT 0,
  total_inr INTEGER NOT NULL CHECK (total_inr > 0),
  requires_guardian_approval BOOLEAN NOT NULL DEFAULT TRUE,
  guardian_approval_token_hash TEXT UNIQUE,
  guardian_approved_at TIMESTAMPTZ,
  guardian_email_masked TEXT NOT NULL DEFAULT '',
  shipping_address_enc TEXT NOT NULL DEFAULT '',
  checkout_session_id TEXT UNIQUE,
  idempotency_key TEXT UNIQUE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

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
  payment_status TEXT NOT NULL,
  webhook_signature_verified BOOLEAN NOT NULL DEFAULT FALSE,
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS shipment_records (
  id TEXT PRIMARY KEY,
  order_id TEXT UNIQUE NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  carrier_name TEXT NOT NULL DEFAULT 'BlueDart Student Express',
  tracking_number TEXT NOT NULL,
  shipment_status TEXT NOT NULL DEFAULT 'PREPARING',
  estimated_delivery TEXT NOT NULL,
  timeline JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS refunds (
  id TEXT PRIMARY KEY,
  order_id TEXT REFERENCES orders(id) ON DELETE SET NULL,
  toins_tx_id TEXT REFERENCES toins_transactions(id) ON DELETE SET NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  refund_kind TEXT NOT NULL CHECK (refund_kind IN ('PHYSICAL_INR', 'DIGITAL_TOINS')),
  amount_value INTEGER NOT NULL CHECK (amount_value > 0),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'APPROVED',
  processed_by TEXT NOT NULL DEFAULT 'compliance_admin',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS moderation_actions (
  id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  action_type TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
