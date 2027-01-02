-- Keep one incident firing for ten minutes after the last qualifying window.
WITH decisions AS (
  SELECT
    "timestamp" AS last_at,
    lag("timestamp", 19) OVER (ORDER BY "timestamp") AS first_at
  FROM metrics
  WHERE name = 'VERIFICATION_CREATE'
    AND attributes ->> 'outcome' = 'suspicious'
    AND "timestamp" > (now() AT TIME ZONE 'UTC') - interval '11 minutes'
    AND "timestamp" <= (now() AT TIME ZONE 'UTC')
)
SELECT EXISTS (
  SELECT 1 FROM decisions
  WHERE last_at > (now() AT TIME ZONE 'UTC') - interval '10 minutes'
    AND last_at - first_at < interval '1 minute'
)::int AS firing;
