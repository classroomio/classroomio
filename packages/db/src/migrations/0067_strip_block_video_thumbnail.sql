UPDATE "block"
SET "data" = "data" #- '{metadata,thumbnailUrl}'
WHERE "type" = 'video'
  AND "data" #> '{metadata}' ? 'thumbnailUrl';
