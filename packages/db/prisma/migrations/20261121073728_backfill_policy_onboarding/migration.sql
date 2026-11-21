-- Every existing institution gets the default placement policy: one offer, no tiers,
-- blocked after accepting, upgrades to a higher tier allowed.
INSERT INTO "placement_policies" ("id", "institutionId", "updatedAt")
SELECT 'pp_' || md5("id"), "id", CURRENT_TIMESTAMP
FROM "institutions"
WHERE "id" NOT IN (SELECT "institutionId" FROM "placement_policies");

-- Institutions that exist already were set up without the wizard.
UPDATE "institutions"
SET "onboardingCompletedAt" = CURRENT_TIMESTAMP, "onboardingStep" = 6
WHERE "onboardingCompletedAt" IS NULL;
