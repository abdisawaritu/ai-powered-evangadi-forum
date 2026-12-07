-- Make moderation audit history append-only through database triggers.

DROP TRIGGER IF EXISTS trg_moderation_audit_no_update;
CREATE TRIGGER trg_moderation_audit_no_update
BEFORE UPDATE ON moderation_audit_logs
FOR EACH ROW
SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Moderation audit records are append-only';

DROP TRIGGER IF EXISTS trg_moderation_audit_no_delete;
CREATE TRIGGER trg_moderation_audit_no_delete
BEFORE DELETE ON moderation_audit_logs
FOR EACH ROW
SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Moderation audit records are append-only';
