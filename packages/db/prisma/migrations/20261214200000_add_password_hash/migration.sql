-- Add optional password_hash column for local (email/password) authentication.
-- Nullable so existing Google-SSO users are unaffected.
ALTER TABLE "users" ADD COLUMN "password_hash" TEXT;
