-- Enforce valid values on new writes without altering legacy answers.
ALTER TABLE "Answer" ADD CONSTRAINT "Answer_value_range"
  CHECK ("answerValue" IS NULL OR ("answerValue" >= 0 AND "answerValue" <= 4)) NOT VALID;
-- Operator: review out-of-range legacy values before a separate forward migration:
-- ALTER TABLE "Answer" VALIDATE CONSTRAINT "Answer_value_range";
