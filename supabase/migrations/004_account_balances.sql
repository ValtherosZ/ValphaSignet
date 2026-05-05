CREATE TABLE IF NOT EXISTS balance_entries (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL,
  date DATE NOT NULL DEFAULT CURRENT_DATE,
  balance NUMERIC(18, 4) NOT NULL,
  type TEXT NOT NULL DEFAULT 'manual' CHECK (type IN ('deposit', 'withdrawal', 'trade_pnl', 'manual', 'adjustment')),
  amount NUMERIC(18, 4),
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_balance_entries_user_date ON balance_entries(user_id, date DESC);

ALTER TABLE balance_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow all for anon" ON balance_entries FOR ALL USING (true) WITH CHECK (true);
