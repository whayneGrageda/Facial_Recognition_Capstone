-- Deterministic alert analysis and structured evidence.
-- Keep ai_analysis for backward compatibility with existing rows and clients.
ALTER TABLE security_alerts ADD COLUMN IF NOT EXISTS analysis TEXT;
ALTER TABLE security_alerts ADD COLUMN IF NOT EXISTS evidence JSONB;

UPDATE security_alerts
SET analysis = ai_analysis
WHERE analysis IS NULL AND ai_analysis IS NOT NULL;

ALTER TABLE security_alerts ALTER COLUMN ai_analysis DROP NOT NULL;
