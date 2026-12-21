-- Run against blog_preview. Expiry checks also run on each request.
BEGIN;
DELETE FROM blog_auth.admin_sessions WHERE expires_at <= now();
DELETE FROM blog_auth.login_limits WHERE reset_at <= now();
COMMIT;
