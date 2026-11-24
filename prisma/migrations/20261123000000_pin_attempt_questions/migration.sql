BEGIN;

ALTER TABLE "Attempt" ADD COLUMN "questionSet" JSONB;

-- The previous question lock kept the current bank stable while these attempts were open.
WITH catalog AS (
  SELECT count(*) AS total,
         jsonb_agg(jsonb_build_object('id', id, 'content', content, 'type', type,
                                    'dimension', dimension) ORDER BY id) AS questions
  FROM "Question"
)
UPDATE "Attempt" AS a
SET "questionSet" = catalog.questions
FROM catalog
WHERE a."finishAt" IS NULL AND a."totalQuestions" = catalog.total;

-- Keep attempts opened by the previous API after the backfill resumable.
-- ponytail: Remove this trigger once all deployed API versions write questionSet.
CREATE FUNCTION pin_legacy_attempt_questions() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."questionSet" IS NULL AND NEW."finishAt" IS NULL THEN
    SELECT jsonb_agg(jsonb_build_object('id', id, 'content', content, 'type', type,
                                        'dimension', dimension) ORDER BY id)
    INTO NEW."questionSet"
    FROM "Question"
    HAVING count(*) = NEW."totalQuestions";
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER pin_legacy_attempt_questions
BEFORE INSERT ON "Attempt"
FOR EACH ROW EXECUTE FUNCTION pin_legacy_attempt_questions();

COMMIT;
