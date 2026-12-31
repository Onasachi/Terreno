-- Terreno schema. Money is integer kobo (1 NGN = 100 kobo) everywhere.
-- Idempotent: safe to run on every boot.

CREATE TABLE IF NOT EXISTS users (
  id            BIGSERIAL PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  verified      BOOLEAN NOT NULL DEFAULT FALSE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL
);

-- One naira wallet per user. balance_kobo is a cache of the wallet's ledger
-- entries and is only ever changed in the same transaction that writes them.
-- held_kobo is money reserved by in-flight requests; spendable = balance - held.
CREATE TABLE IF NOT EXISTS wallets (
  id           BIGSERIAL PRIMARY KEY,
  user_id      BIGINT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  balance_kobo BIGINT NOT NULL DEFAULT 0 CHECK (balance_kobo >= 0),
  held_kobo    BIGINT NOT NULL DEFAULT 0 CHECK (held_kobo >= 0),
  CHECK (held_kobo <= balance_kobo)
);

CREATE TABLE IF NOT EXISTS api_keys (
  id               BIGSERIAL PRIMARY KEY,
  user_id          BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key_hash         TEXT NOT NULL UNIQUE,
  prefix           TEXT NOT NULL,
  label            TEXT NOT NULL DEFAULT '',
  spend_limit_kobo BIGINT CHECK (spend_limit_kobo IS NULL OR spend_limit_kobo >= 0),
  spent_kobo       BIGINT NOT NULL DEFAULT 0,
  reserved_kobo    BIGINT NOT NULL DEFAULT 0 CHECK (reserved_kobo >= 0),
  revoked          BOOLEAN NOT NULL DEFAULT FALSE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_used_at     TIMESTAMPTZ
);

-- Double entry. Every txn_id's rows sum to zero. A row either belongs to a
-- user wallet (wallet_id set) or to a system account (account set).
CREATE TABLE IF NOT EXISTS ledger_entries (
  id          BIGSERIAL PRIMARY KEY,
  txn_id      UUID NOT NULL,
  wallet_id   BIGINT REFERENCES wallets(id),
  account     TEXT,
  amount_kobo BIGINT NOT NULL,
  kind        TEXT NOT NULL,
  ref         TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((wallet_id IS NULL) <> (account IS NULL))
);
CREATE INDEX IF NOT EXISTS ledger_wallet_idx ON ledger_entries (wallet_id, id);
CREATE INDEX IF NOT EXISTS ledger_txn_idx ON ledger_entries (txn_id);

CREATE OR REPLACE FUNCTION ledger_immutable() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'ledger_entries rows are immutable';
END $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS ledger_no_change ON ledger_entries;
CREATE TRIGGER ledger_no_change BEFORE UPDATE OR DELETE ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION ledger_immutable();

-- One row per USD/NGN refresh. Requests point at the row they were priced with.
CREATE TABLE IF NOT EXISTS fx_rates (
  id           BIGSERIAL PRIMARY KEY,
  kobo_per_usd BIGINT NOT NULL CHECK (kobo_per_usd > 0),
  margin_bps   INT NOT NULL,
  source       TEXT NOT NULL,
  fetched_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Upstream USD price per model, in micro-USD per million tokens.
CREATE TABLE IF NOT EXISTS prices (
  model               TEXT PRIMARY KEY,
  subnet              TEXT NOT NULL,
  input_musd_per_mtok BIGINT NOT NULL,
  output_musd_per_mtok BIGINT NOT NULL,
  context_length      INT,
  active              BOOLEAN NOT NULL DEFAULT TRUE,
  effective_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS requests (
  id            UUID PRIMARY KEY,
  user_id       BIGINT NOT NULL REFERENCES users(id),
  wallet_id     BIGINT NOT NULL REFERENCES wallets(id),
  api_key_id    BIGINT NOT NULL REFERENCES api_keys(id),
  endpoint      TEXT NOT NULL,
  model         TEXT,
  subnet        TEXT,
  failed_over   BOOLEAN NOT NULL DEFAULT FALSE,
  status        TEXT NOT NULL DEFAULT 'held',  -- held | settled | failed
  tokens_in     INT,
  tokens_out    INT,
  usage_estimated BOOLEAN NOT NULL DEFAULT FALSE,
  hold_kobo     BIGINT NOT NULL,
  charge_kobo   BIGINT,
  fx_rate_id    BIGINT REFERENCES fx_rates(id),
  latency_ms    INT,
  error         TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  settled_at    TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS requests_user_idx ON requests (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS requests_held_idx ON requests (created_at) WHERE status = 'held';

CREATE TABLE IF NOT EXISTS top_ups (
  id             BIGSERIAL PRIMARY KEY,
  user_id        BIGINT NOT NULL REFERENCES users(id),
  wallet_id      BIGINT NOT NULL REFERENCES wallets(id),
  method         TEXT NOT NULL,               -- bachs | stablecoin
  status         TEXT NOT NULL DEFAULT 'pending', -- pending | succeeded | expired
  requested_kobo BIGINT,
  credited_kobo  BIGINT,
  checkout_id    TEXT UNIQUE,
  checkout_url   TEXT,
  bachs_event_id TEXT UNIQUE,
  charge_id      TEXT,
  session_id     TEXT,
  chain_ref      TEXT UNIQUE,                 -- "<tx hash>:<log index>"
  token_symbol   TEXT,
  fx_rate_id     BIGINT REFERENCES fx_rates(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at   TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS top_ups_user_idx ON top_ups (user_id, created_at DESC);

-- Every webhook delivery we accepted, keyed by Bachs event id so a repeat is a no-op.
CREATE TABLE IF NOT EXISTS webhook_events (
  id          TEXT PRIMARY KEY,
  type        TEXT NOT NULL,
  outcome     TEXT NOT NULL,   -- credited | duplicate | unmatched | ignored
  payload     JSONB NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- A user's sending address for stablecoin deposits. One owner per address.
CREATE TABLE IF NOT EXISTS deposit_addresses (
  address    TEXT PRIMARY KEY,
  user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
