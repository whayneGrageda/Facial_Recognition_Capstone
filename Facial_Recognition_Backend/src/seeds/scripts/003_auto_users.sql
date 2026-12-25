-- ============================================================
-- AUTO-GENERATED USER SEED
-- Generated: 2026-12-25T21:16:28.913Z
-- DO NOT EDIT MANUALLY — regenerated on every user registration
-- Run this file to restore all users after a database wipe.
-- ============================================================

-- Requires pgcrypto for password hashing
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- College Users
INSERT INTO users (first_name, middle_initial, last_name, name, email, contact_number, student_id, password, course_id, year_id, role, status, registered_at) VALUES ('Mateo', 'F', 'Andrada', 'Mateo F Andrada', 'andradamf@students.nu-dasma.edu.ph', '09198682735', '2022-172427', '$2a$10$LJLIJuDR5vGBdoqho2XtC.N4oGAmDRtlehGhASKkamR4zYL3yxdui', 2, 4, 'student', 'active', NOW()) ON CONFLICT (student_id) DO UPDATE SET name = EXCLUDED.name, email = EXCLUDED.email, password = EXCLUDED.password;
INSERT INTO users (first_name, middle_initial, last_name, name, email, contact_number, student_id, password, course_id, year_id, role, status, registered_at) VALUES ('Whayne', 'B', 'Grageda', 'Whayne B Grageda', 'gragedawb@students.nu-dasma.edu.ph', '09770071720', '2022-173477', '$2a$10$y8emZQ7qs4koDnUgUgv7N.qyRMOuUD3MntDJ3PeReGB8hlOhaSJPC', 2, 4, 'student', 'active', NOW()) ON CONFLICT (student_id) DO UPDATE SET name = EXCLUDED.name, email = EXCLUDED.email, password = EXCLUDED.password;
INSERT INTO users (first_name, middle_initial, last_name, name, email, contact_number, student_id, password, course_id, year_id, role, status, registered_at) VALUES ('Pogi', 'P', 'Pogi123', 'Pogi P Pogi123', 'santoskq@students.nu-dasma.edu.ph', '09999999999', '2022-153421', '$2a$10$O1Y6CYdmelOjn2fgbBnLHO.spTEcVCc/tiXlQ2bbxTCUekIaHTJBu', 4, 1, 'student', 'active', NOW()) ON CONFLICT (student_id) DO UPDATE SET name = EXCLUDED.name, email = EXCLUDED.email, password = EXCLUDED.password;
INSERT INTO users (first_name, middle_initial, last_name, name, email, contact_number, student_id, password, course_id, year_id, role, status, registered_at) VALUES ('Kristel', 'V', 'Siray', 'Kristel V Siray', 'siray@students.nu-dasma.edu.ph', '09551112222', '2022-1112233', '$2a$10$SQl0L7kOZJoUmwGeRH/nGuUL3zgb5FwmTiSAbQ8gHJ1clux9fJuyu', 2, 4, 'student', 'active', NOW()) ON CONFLICT (student_id) DO UPDATE SET name = EXCLUDED.name, email = EXCLUDED.email, password = EXCLUDED.password;
INSERT INTO users (first_name, middle_initial, last_name, name, email, contact_number, student_id, password, course_id, year_id, role, status, registered_at) VALUES ('Pogi', 'A', 'Talaga', 'Pogi A Talaga', 'pogitalaga@students.nu-dasma.edu.ph', '09664013117', '2022-644566', '$2a$10$oqnqJH6WPcQ6l4P3pEFZb.RIqRN/2tmrg3RugA7g8NtXhQNaMI/3S', 2, 4, 'student', 'active', NOW()) ON CONFLICT (student_id) DO UPDATE SET name = EXCLUDED.name, email = EXCLUDED.email, password = EXCLUDED.password;

-- Moderators
INSERT INTO moderators (username, email, password, role, status) VALUES ('moderato', 'moderator@gmail.com', '$2a$10$JJl7UPRxXyUsNhcP4eRTge5DcFkbI/nZq.pEeHC.DyuVxa49Em9au', 'moderator', 'active') ON CONFLICT (username) DO UPDATE SET email = EXCLUDED.email, password = EXCLUDED.password;
INSERT INTO moderators (username, email, password, role, status) VALUES ('modera', 'modera@gmail.com', '$2a$10$Pu4y4blqoH1WVlx5pF9EgeEJpu5Vl4JmO3ApZzyrSnkT3lQ9FogyO', 'moderator', 'active') ON CONFLICT (username) DO UPDATE SET email = EXCLUDED.email, password = EXCLUDED.password;
INSERT INTO moderators (username, email, password, role, status) VALUES ('moderator123', 'moderator123@gmail.com', '$2a$10$vfsEsZIBC0Ak9TJmhrso4eVvM8SoWh18kakNVB2AJU/3vgd1N0YlC', 'moderator', 'active') ON CONFLICT (username) DO UPDATE SET email = EXCLUDED.email, password = EXCLUDED.password;
INSERT INTO moderators (username, email, password, role, status) VALUES ('moderator2', 'moderator2@gmail.com', '$2a$10$Lhq.tQpIul4nNQYLQq8MR.1oLTWAXt8tw5BbkT5wBWRq4cqfsy.xm', 'moderator', 'active') ON CONFLICT (username) DO UPDATE SET email = EXCLUDED.email, password = EXCLUDED.password;
