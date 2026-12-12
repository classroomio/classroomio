UPDATE "assets" AS a
SET "thumbnail_url" = b."data" #>> '{metadata,thumbnailUrl}'
FROM "block" AS b
WHERE b."type" = 'video'
  AND a."id"::text = b."data" ->> 'assetId'
  AND (a."thumbnail_url" IS NULL OR a."thumbnail_url" = '')
  AND coalesce(b."data" #>> '{metadata,thumbnailUrl}', '') <> '';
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
