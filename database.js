const { Pool } = require("pg");

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is missing. Check EthioDeploy PostgreSQL attachment.");
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 5,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000
});

pool.on("error", err => {
  console.error("[DATABASE] Pool error:", err.message);
});

async function initDatabase() {
  const client = await pool.connect();

  try {
    await client.query("SELECT 1");

    await client.query(`
      CREATE TABLE IF NOT EXISTS gph_advertisers (
        telegram_user_id BIGINT PRIMARY KEY,
        username TEXT,
        display_name TEXT NOT NULL DEFAULT '',
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS gph_ad_campaigns (
        id BIGSERIAL PRIMARY KEY,
        advertiser_user_id BIGINT NOT NULL
          REFERENCES gph_advertisers(telegram_user_id)
          ON DELETE CASCADE,
        ad_text TEXT NOT NULL
          CHECK (char_length(trim(ad_text)) BETWEEN 1 AND 3000),
        status TEXT NOT NULL DEFAULT 'draft'
          CHECK (status IN ('draft', 'active', 'paused', 'rejected')),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS gph_public_groups (
        chat_id BIGINT PRIMARY KEY,
        title TEXT NOT NULL DEFAULT '',
        username TEXT,
        added_by BIGINT,
        is_approved BOOLEAN NOT NULL DEFAULT FALSE,
        last_ad_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS gph_ad_deliveries (
        id BIGSERIAL PRIMARY KEY,
        campaign_id BIGINT REFERENCES gph_ad_campaigns(id)
          ON DELETE SET NULL,
        group_chat_id BIGINT REFERENCES gph_public_groups(chat_id)
          ON DELETE SET NULL,
        status TEXT NOT NULL
          CHECK (status IN ('sent', 'failed')),
        error_message TEXT,
        sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS gph_ad_payments (
        id BIGSERIAL PRIMARY KEY,
        advertiser_user_id BIGINT NOT NULL
          REFERENCES gph_advertisers(telegram_user_id)
          ON DELETE CASCADE,
        campaign_id BIGINT REFERENCES gph_ad_campaigns(id)
          ON DELETE SET NULL,
        provider_payment_id TEXT UNIQUE,
        amount NUMERIC(12, 2),
        currency TEXT,
        status TEXT NOT NULL DEFAULT 'pending'
          CHECK (status IN ('pending', 'confirmed', 'failed', 'expired')),
        invoice_url TEXT,
        ipn_payload JSONB,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        confirmed_at TIMESTAMPTZ
      );

      CREATE TABLE IF NOT EXISTS gph_ad_subscriptions (
        telegram_user_id BIGINT PRIMARY KEY,
        activated_at TIMESTAMPTZ NOT NULL,
        expires_at TIMESTAMPTZ NOT NULL,
        activated_by BIGINT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CHECK (expires_at > activated_at)
      );


      CREATE TABLE IF NOT EXISTS gph_users (
        telegram_user_id BIGINT PRIMARY KEY,
        username TEXT,
        display_name TEXT NOT NULL DEFAULT '',
        is_banned BOOLEAN NOT NULL DEFAULT FALSE,
        ads_enabled BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      ALTER TABLE gph_users
        ADD COLUMN IF NOT EXISTS is_banned BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE gph_users
        ADD COLUMN IF NOT EXISTS ads_enabled BOOLEAN NOT NULL DEFAULT TRUE;

      CREATE TABLE IF NOT EXISTS gph_support_requests (
        id BIGSERIAL PRIMARY KEY,
        telegram_user_id BIGINT NOT NULL,
        username TEXT,
        display_name TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'open'
          CHECK (status IN ('open', 'closed')),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS gph_support_messages (
        id BIGSERIAL PRIMARY KEY,
        request_id BIGINT NOT NULL
          REFERENCES gph_support_requests(id) ON DELETE CASCADE,
        sender_role TEXT NOT NULL
          CHECK (sender_role IN ('user', 'admin')),
        sender_user_id BIGINT NOT NULL,
        message TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS gph_tool_settings (
        chat_id BIGINT NOT NULL,
        tool_key TEXT NOT NULL,
        enabled BOOLEAN NOT NULL DEFAULT FALSE,
        updated_by BIGINT,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (chat_id, tool_key)
      );

      CREATE TABLE IF NOT EXISTS gph_tool_sessions (
        user_id BIGINT PRIMARY KEY,
        private_chat_id BIGINT NOT NULL,
        message_id BIGINT NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS gph_support_status_idx
        ON gph_support_requests(status, updated_at DESC);

      CREATE INDEX IF NOT EXISTS gph_support_user_idx
        ON gph_support_requests(telegram_user_id, updated_at DESC);

      CREATE INDEX IF NOT EXISTS gph_support_messages_request_idx
        ON gph_support_messages(request_id, created_at);

      INSERT INTO gph_users (telegram_user_id, username, display_name)
      SELECT telegram_user_id, username, display_name
      FROM gph_advertisers
      ON CONFLICT (telegram_user_id) DO NOTHING;

      INSERT INTO gph_users (telegram_user_id)
      SELECT telegram_user_id
      FROM gph_ad_subscriptions
      ON CONFLICT (telegram_user_id) DO NOTHING;

      CREATE INDEX IF NOT EXISTS gph_subscription_expiry_idx
        ON gph_ad_subscriptions(expires_at);

      CREATE INDEX IF NOT EXISTS gph_campaign_status_idx
        ON gph_ad_campaigns(status);

      CREATE INDEX IF NOT EXISTS gph_group_schedule_idx
        ON gph_public_groups(is_approved, last_ad_at);

      CREATE INDEX IF NOT EXISTS gph_delivery_time_idx
        ON gph_ad_deliveries(sent_at);
    `);

    console.log("[DATABASE] PostgreSQL connected.");
    console.log("[DATABASE] Advertising tables ready.");
  } finally {
    client.release();
  }
}

module.exports = { pool, initDatabase };
