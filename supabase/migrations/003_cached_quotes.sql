CREATE TABLE IF NOT EXISTS cached_quotes (
  symbol TEXT PRIMARY KEY,
  price DOUBLE PRECISION,
  change DOUBLE PRECISION,
  change_percent DOUBLE PRECISION,
  high DOUBLE PRECISION,
  low DOUBLE PRECISION,
  open DOUBLE PRECISION,
  previous_close DOUBLE PRECISION,
  updated_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE cached_quotes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow read write for all" ON cached_quotes FOR ALL USING (true) WITH CHECK (true);
