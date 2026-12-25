-- Admin-controlled anti-spoofing setting. One row only (id = 1).
CREATE TABLE IF NOT EXISTS anti_spoofing_settings (
    id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    enabled BOOLEAN NOT NULL DEFAULT FALSE,
    mode VARCHAR(20) NOT NULL DEFAULT 'adaptive' CHECK (mode IN ('adaptive', 'strict')),
    updated_by INTEGER,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO anti_spoofing_settings (id, enabled, mode)
VALUES (1, FALSE, 'adaptive')
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS anti_spoofing_settings_audit (
    id SERIAL PRIMARY KEY,
    enabled BOOLEAN NOT NULL,
    mode VARCHAR(20) NOT NULL,
    changed_by INTEGER,
    changed_by_name VARCHAR(200),
    changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_anti_spoof_audit_changed_at
    ON anti_spoofing_settings_audit(changed_at DESC);
