ALTER TABLE "History" ADD COLUMN "completionPending" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "History" ADD COLUMN "completionOpenedAt" DATETIME;
