CREATE TABLE IF NOT EXISTS wheel_spins (
  request_id uuid PRIMARY KEY,
  email text NOT NULL,
  phone text NOT NULL,
  prize_index smallint NOT NULL CHECK (prize_index IN (0, 1, 3, 4, 5)),
  prize_name text NOT NULL,
  reward_code text UNIQUE,
  spun_at timestamptz NOT NULL,
  eligible_at timestamptz NOT NULL,
  CHECK ((prize_index = 5) = (reward_code IS NULL))
);
CREATE INDEX IF NOT EXISTS wheel_spins_email_idx ON wheel_spins (email, eligible_at DESC);
CREATE INDEX IF NOT EXISTS wheel_spins_phone_idx ON wheel_spins (phone, eligible_at DESC);
CREATE INDEX IF NOT EXISTS wheel_spins_time_idx ON wheel_spins (spun_at DESC);
ALTER TABLE wheel_spins ADD COLUMN IF NOT EXISTS redeemed_at timestamptz;
CREATE INDEX IF NOT EXISTS wheel_spins_redeemed_idx ON wheel_spins (redeemed_at DESC) WHERE redeemed_at IS NOT NULL;

ALTER TABLE wheel_spins ADD COLUMN IF NOT EXISTS birth_date date;
