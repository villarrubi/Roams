ALTER TABLE staff_accounts
ADD COLUMN passwordVerifier TEXT;

UPDATE staff_accounts
SET
  invitation = NULL,
  inviteUntil = NULL,
  generation = generation + 1;
