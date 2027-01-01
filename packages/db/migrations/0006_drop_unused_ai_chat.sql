-- ============================================================================
-- Migration 0006: Safe Forward Removal of Unused AI Chat Objects
-- Drops only unused chat tables added by 0005 without modifying any
-- financial, operational, authentication, RBAC, or audit tables.
-- ============================================================================

DROP TABLE IF EXISTS ai_chat_messages;
DROP TABLE IF EXISTS ai_chat_threads;
