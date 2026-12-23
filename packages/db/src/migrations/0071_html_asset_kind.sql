UPDATE "assets"
SET "kind" = 'html'
WHERE "kind" = 'document'
  AND "mime_type" = 'text/html'
  AND "metadata" ->> 'source' = 'html_block';
