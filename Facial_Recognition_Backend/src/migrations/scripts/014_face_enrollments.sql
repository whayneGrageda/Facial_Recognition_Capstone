-- Enrollment status for new subject-key based face profiles.
-- Existing legacy known_faces/is_active folders are not migrated.
CREATE TABLE IF NOT EXISTS face_enrollments (
    subject_key VARCHAR(80) PRIMARY KEY,
    user_type VARCHAR(20) NOT NULL,
    user_id INTEGER NOT NULL,
    full_name VARCHAR(200),
    status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'processing', 'accepted', 'rejected')),
    message TEXT,
    template_count INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_face_enrollments_user
    ON face_enrollments(user_type, user_id);
