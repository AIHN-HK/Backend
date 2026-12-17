-- Five-point answers: NULL means "Không rõ" (not scored).
ALTER TABLE "Answer" ALTER COLUMN "answerValue" DROP NOT NULL;

-- One chat per student: a chat session is no longer tied to an assessment attempt.
ALTER TABLE "ChatSession" ALTER COLUMN "attemptId" DROP NOT NULL;
-- Optional relation: Prisma's default for an optional relation is SET NULL.
ALTER TABLE "ChatSession" DROP CONSTRAINT "ChatSession_attemptId_fkey";
ALTER TABLE "ChatSession" ADD CONSTRAINT "ChatSession_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "Attempt"("id") ON DELETE SET NULL ON UPDATE CASCADE;
