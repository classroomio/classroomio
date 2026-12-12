UPDATE "assets" AS a
SET "thumbnail_url" = block_posters."poster_url"
FROM (
  SELECT b."data" ->> 'assetId' AS "asset_id", min(b."data" #>> '{metadata,thumbnailUrl}') AS "poster_url"
  FROM "block" AS b
  WHERE b."type" = 'video'
    AND coalesce(b."data" #>> '{metadata,thumbnailUrl}', '') <> ''
  GROUP BY b."data" ->> 'assetId'
) AS block_posters
WHERE a."id"::text = block_posters."asset_id"
  AND (a."thumbnail_url" IS NULL OR a."thumbnail_url" = '');
--> statement-breakpoint
UPDATE "block" AS b
SET "data" = b."data" #- '{metadata,thumbnailUrl}'
WHERE b."type" = 'video'
  AND b."data" #> '{metadata}' ? 'thumbnailUrl'
  AND (
    EXISTS (
      SELECT 1 FROM "assets" AS a
      WHERE a."id"::text = b."data" ->> 'assetId' AND coalesce(a."thumbnail_url", '') <> ''
    )
    OR (
      b."data" ->> 'link' ~* '^\s*(https?://)?(www\.)?(youtu\.be/[a-z0-9_-]{11}([/?#]|$)|((m\.|music\.)?youtube\.com|youtube-nocookie\.com)/((embed|shorts|live)/[a-z0-9_-]{11}([/?#]|$)|watch\?([^#]*&)?v=[a-z0-9_-]{11}([&#]|$)))'
      AND b."data" #>> '{metadata,thumbnailUrl}' ~* '^https://(i\.ytimg\.com|img\.youtube\.com)/'
    )
  );
