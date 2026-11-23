ALTER TABLE "Career"
  ALTER COLUMN "sourceUrl" DROP NOT NULL,
  ADD COLUMN "sourceKind" TEXT NOT NULL DEFAULT 'external',
  ADD COLUMN "tasks" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "education" TEXT,
  ADD COLUMN "imageKey" TEXT,
  ADD COLUMN "imageAlt" TEXT;

ALTER TABLE "Career" ADD CONSTRAINT "Career_source_kind_check"
  CHECK ("sourceKind" IN ('external', 'internal'));
ALTER TABLE "Career" ADD CONSTRAINT "Career_external_source_check"
  CHECK ("sourceKind" <> 'external' OR "sourceUrl" IS NOT NULL);
