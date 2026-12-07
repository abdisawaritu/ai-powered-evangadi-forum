-- Admin and moderator report lifecycle hardening

ALTER TABLE reports
  MODIFY COLUMN status ENUM('pending','under_review','resolved','dismissed') NOT NULL DEFAULT 'pending',
  ADD COLUMN under_review_by INT NULL AFTER status,
  ADD COLUMN under_review_at TIMESTAMP NULL AFTER under_review_by,
  ADD INDEX idx_reports_target_status (target_type, target_id, status);

ALTER TABLE reports
  ADD CONSTRAINT fk_reports_under_review_by
  FOREIGN KEY (under_review_by) REFERENCES users(user_id) ON DELETE SET NULL;

ALTER TABLE moderation_audit_logs
  ADD INDEX idx_moderation_audit_actor_created (actor_id, created_at);

ALTER TABLE users
  ADD INDEX idx_users_role_status (role, account_status);
