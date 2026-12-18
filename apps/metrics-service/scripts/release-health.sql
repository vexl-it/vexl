-- Read-only checks for the metrics database. Compare with the previous version
-- at comparable rollout size, on the same platform and distribution channel.
-- These are counts of operations that reached a service. Refresh can repeat,
-- and neither total refreshes nor report submissions measure unique people.
BEGIN READ ONLY;
SET LOCAL TIME ZONE 'UTC';
SET LOCAL statement_timeout = '30s';
SELECT "timestamp"::date AS day,
       attributes->>'appPlatform' AS platform,
       attributes->>'appVersion' AS version,
       attributes->>'appVersionCode' AS build,
       attributes->>'appSource' AS channel,
       coalesce(sum(value) FILTER (WHERE name = 'USER_REFRESH'), 0) AS refreshes,
       coalesce(sum(value) FILTER (WHERE name = 'USER_LOGGED_IN'), 0) AS logins,
       coalesce(sum(value) FILTER (WHERE name = 'OFFER_CREATED'), 0) AS offers,
       coalesce(sum(value) FILTER (WHERE name = 'REQUEST_SENT'), 0) AS requests,
       coalesce(sum(value) FILTER (WHERE name = 'MESSAGE_SENT'), 0) AS messages
FROM metrics
WHERE "timestamp" >= current_date - 6
  AND name IN ('USER_REFRESH','USER_LOGGED_IN','OFFER_CREATED','REQUEST_SENT','MESSAGE_SENT')
  AND attributes->>'appPlatform' IN ('IOS','ANDROID')
GROUP BY 1,2,3,4,5 ORDER BY 1 DESC,2,3,4,5;

-- After migration 0005 only. These are voluntary reports by receipt day.
-- Count a stack as partly mapped only when a raw position actually changed.
WITH reports AS (
 SELECT day, report->>'platform' AS platform, report->>'version' AS version,
        report->'stack' AS stack, locations, occurrences
 FROM diagnostic_reports WHERE day >= current_date - 6
)
SELECT day, platform, version, stack->>'kind' AS kind,
       CASE WHEN stack->'frames'->>0 LIKE 'jvm:%' THEN 'JVM'
            WHEN stack->>'kind'='native' THEN 'binary' ELSE 'JS' END AS source,
       sum(occurrences) AS submissions, count(DISTINCT stack) AS distinct_stacks,
       coalesce(sum(occurrences) FILTER (WHERE locations <> stack->'frames'), 0) AS partly_or_fully_mapped,
       coalesce(sum(occurrences) FILTER (WHERE stack->>'kind' <> 'native' AND stack->>'bundle' IS NULL), 0) AS missing_bundle
FROM reports GROUP BY 1,2,3,4,5 ORDER BY 1 DESC,2,3,4,5;
COMMIT;
