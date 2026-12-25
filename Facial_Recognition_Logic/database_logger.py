"""Database Logger for Attendance System."""

import psycopg2
from psycopg2 import pool
import requests
from typing import Optional, Tuple


USER_TABLES = {
    'college': 'users',
    'shs': 'shs_users',
    'faculty': 'faculty_users',
    'guest': 'guests',
}


class DatabaseLogger:
    """Logs attendance records to PostgreSQL database and/or Backend API."""

    def __init__(self, config):
        self.config = config
        self.connection_pool = None
        self._initialize_pool()

        self.api_base_url = getattr(config, 'API_BASE_URL', 'http://localhost:3002/api')
        self.use_api = getattr(config, 'USE_API_FOR_ATTENDANCE', True)

    def _initialize_pool(self):
        try:
            self.connection_pool = psycopg2.pool.ThreadedConnectionPool(
                1, 5,
                host=self.config.DB_HOST,
                port=self.config.DB_PORT,
                database=self.config.DB_NAME,
                user=self.config.DB_USER,
                password=self.config.DB_PASSWORD,
            )
            print(f"[DB] Connected: {self.config.DB_NAME}@{self.config.DB_HOST}")
        except Exception as exc:
            print(f"[DB] Connection failed: {exc}")
            self.connection_pool = None

    @staticmethod
    def parse_subject_key(subject_key: Optional[str]):
        if not subject_key or ':' not in subject_key:
            return None
        user_type, raw_id = subject_key.split(':', 1)
        if user_type not in USER_TABLES:
            return None
        try:
            return user_type, int(raw_id)
        except ValueError:
            return None

    def _find_user_by_subject(self, cursor, subject_key: str) -> Optional[tuple]:
        parsed = self.parse_subject_key(subject_key)
        if not parsed:
            return None
        user_type, user_id = parsed
        table = USER_TABLES[user_type]
        status_clause = "" if user_type == 'guest' else " AND status = 'active'"
        cursor.execute(
            f"SELECT id, %s::varchar AS user_type, name FROM {table} "
            f"WHERE id = %s{status_clause} LIMIT 1",
            (user_type, user_id),
        )
        result = cursor.fetchone()
        return result if result else None

    def _get_last_status_for_user(self, cursor, user_id: int, user_type: str) -> Optional[str]:
        cursor.execute("""
            SELECT attendance_type
            FROM attendance
            WHERE user_id = %s AND user_type = %s AND DATE(timestamp) = CURRENT_DATE
            ORDER BY timestamp DESC
            LIMIT 1
        """, (user_id, user_type))
        result = cursor.fetchone()
        return result[0] if result else None

    def get_last_attendance_status(self, user_identifier: str, subject_key: Optional[str] = None) -> Optional[str]:
        if self.connection_pool is None:
            return None
        conn = None
        try:
            conn = self.connection_pool.getconn()
            cursor = conn.cursor()
            user_info = (
                self._find_user_by_subject(cursor, subject_key)
                if subject_key else self._find_user(cursor, user_identifier)
            )
            if user_info is None:
                return None
            user_id, user_type, _ = user_info
            return self._get_last_status_for_user(cursor, user_id, user_type)
        except Exception as exc:
            print(f"ERROR getting last attendance status: {exc}")
            return None
        finally:
            if conn:
                conn.rollback()
                self.connection_pool.putconn(conn)

    def log_attendance(
        self,
        user_identifier: str,
        confidence: float,
        attendance_type: str = 'time-in',
        subject_key: Optional[str] = None,
    ) -> Tuple[bool, str]:
        """Log attendance for a recognized legacy user name or new subject key."""
        if self.connection_pool is None:
            return False, "NO_DB"

        conn = None
        try:
            conn = self.connection_pool.getconn()
            cursor = conn.cursor()

            user_info = (
                self._find_user_by_subject(cursor, subject_key)
                if subject_key else self._find_user(cursor, user_identifier)
            )
            if user_info is None:
                print(f"WARNING: User not found in database: {subject_key or user_identifier}")
                conn.rollback()
                return False, "USER_NOT_FOUND"

            user_id, user_type, full_name = user_info
            last_status = self._get_last_status_for_user(cursor, user_id, user_type)
            conn.rollback()

            if last_status == attendance_type:
                return False, f"ALREADY_{attendance_type.upper()}"

            if self.use_api:
                api_status, api_reason = self._log_via_api_with_user(
                    user_id, user_type, full_name, attendance_type
                )
                if api_status:
                    return True, "LOGGED_API"
                if api_reason.startswith("ALREADY_"):
                    return False, api_reason
                print("WARNING: API logging failed, falling back to direct database")

            success, reason = self._log_via_database_with_user(
                conn, user_id, user_type, full_name, attendance_type
            )
            if success:
                return True, "LOGGED_DB"
            return False, reason

        except Exception as exc:
            print(f"ERROR in log_attendance: {exc}")
            try:
                if conn:
                    conn.rollback()
            except Exception:
                pass
            return False, "ERROR"
        finally:
            if conn:
                self.connection_pool.putconn(conn)

    def _log_via_api_with_user(
        self, user_id: int, user_type: str, full_name: str, attendance_type: str
    ) -> Tuple[bool, str]:
        try:
            response = requests.post(
                f"{self.api_base_url}/attendance/record-from-camera",
                json={
                    'user_id': user_id,
                    'user_type': user_type,
                    'name': full_name,
                    'attendance_type': attendance_type,
                },
                headers={
                    'Content-Type': 'application/json',
                    'X-Camera-Key': getattr(self.config, 'CAMERA_API_KEY', ''),
                },
                timeout=5,
            )
            if response.status_code in (200, 201):
                return True, "LOGGED_API"
            if response.status_code == 409:
                try:
                    reason = response.json().get('data', {}).get('reason', f"ALREADY_{attendance_type.upper()}")
                except Exception:
                    reason = f"ALREADY_{attendance_type.upper()}"
                return False, reason
            print(f"API Error: {response.status_code} - {response.text[:200]}")
            return False, "API_FAILED"
        except requests.exceptions.RequestException as exc:
            print(f"API Request failed: {exc}")
            return False, "API_FAILED"
        except Exception as exc:
            print(f"ERROR in API logging: {exc}")
            return False, "API_FAILED"

    def _log_via_database_with_user(
        self, conn, user_id: int, user_type: str, full_name: str, attendance_type: str
    ) -> Tuple[bool, str]:
        try:
            cursor = conn.cursor()
            cursor.execute(
                'SELECT pg_advisory_xact_lock(hashtext(%s))',
                (f"attendance:{user_type}:{user_id}",),
            )
            last_status = self._get_last_status_for_user(cursor, user_id, user_type)
            if last_status == attendance_type:
                conn.rollback()
                return False, f"ALREADY_{attendance_type.upper()}"
            cursor.execute("""
                INSERT INTO attendance (user_id, user_type, name, timestamp, attendance_type)
                VALUES (%s, %s, %s, NOW(), %s)
                RETURNING id
            """, (user_id, user_type, full_name, attendance_type))
            cursor.fetchone()
            conn.commit()
            return True, "LOGGED_DB"
        except Exception as exc:
            conn.rollback()
            print(f"ERROR logging attendance: {exc}")
            return False, "ERROR"

    def _find_user(self, cursor, identifier: str) -> Optional[tuple]:
        """Find a legacy user by full name across active tables."""
        cursor.execute("""
            SELECT id, 'college' as user_type, name FROM users
            WHERE LOWER(regexp_replace(TRIM(name), '\\s+', ' ', 'g')) = LOWER(regexp_replace(TRIM(%s), '\\s+', ' ', 'g')) AND status = 'active'
            UNION ALL
            SELECT id, 'shs', name FROM shs_users
            WHERE LOWER(regexp_replace(TRIM(name), '\\s+', ' ', 'g')) = LOWER(regexp_replace(TRIM(%s), '\\s+', ' ', 'g')) AND status = 'active'
            UNION ALL
            SELECT id, 'faculty', name FROM faculty_users
            WHERE LOWER(regexp_replace(TRIM(name), '\\s+', ' ', 'g')) = LOWER(regexp_replace(TRIM(%s), '\\s+', ' ', 'g')) AND status = 'active'
            UNION ALL
            SELECT id, 'guest', name FROM guests
            WHERE LOWER(regexp_replace(TRIM(name), '\\s+', ' ', 'g')) = LOWER(regexp_replace(TRIM(%s), '\\s+', ' ', 'g'))
            LIMIT 1
        """, (identifier, identifier, identifier, identifier))
        result = cursor.fetchone()
        return result if result else None

    def get_today_attendance_count(self) -> int:
        if self.connection_pool is None:
            return 0
        conn = None
        try:
            conn = self.connection_pool.getconn()
            cursor = conn.cursor()
            cursor.execute("SELECT COUNT(*) FROM attendance WHERE DATE(timestamp) = CURRENT_DATE")
            count = cursor.fetchone()[0]
            conn.rollback()
            return count
        except Exception as exc:
            print(f"ERROR getting attendance count: {exc}")
            return 0
        finally:
            if conn:
                self.connection_pool.putconn(conn)

    def close(self):
        if self.connection_pool:
            self.connection_pool.closeall()
            print("Database connections closed")
