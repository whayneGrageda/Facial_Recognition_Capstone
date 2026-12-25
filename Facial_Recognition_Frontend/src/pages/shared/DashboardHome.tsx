import {
  AlertTriangle,
  ArrowRight,
  CalendarCheck,
  Clock,
  LogIn,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { securityAlertService, SecurityAlert } from '../../services/securityAlertService';
import { attendanceService } from '../../services/attendanceService';
import type { Attendance } from '../../types';
import '../admin/Dashboard.css';

interface AttendanceStats {
  total: number;
  timeIn: number;
  timeOut: number;
  byUserType: { college: number; shs: number; faculty: number; guest: number };
}

const getInitials = (name?: string) => {
  if (!name) return '?';
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
};

const getAlertTitle = (alert: SecurityAlert) =>
  alert.alert_type === 'SPOOF' ? 'Suspicious scan detected' : 'Unrecognized face detected';

const DashboardHome = () => {
  const { user } = useAuth();
  const [securityAlerts, setSecurityAlerts] = useState<SecurityAlert[]>([]);
  const [recentAttendance, setRecentAttendance] = useState<Attendance[]>([]);
  const [stats, setStats] = useState<AttendanceStats | null>(null);
  const [newRecordIds, setNewRecordIds] = useState<Set<number>>(new Set());
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedAlert, setSelectedAlert] = useState<SecurityAlert | null>(null);
  const previousIdsRef = useRef<Set<number>>(new Set());

  const basePath =
    user?.role === 'moderator' ? '/moderator' : user?.role === 'admin' ? '/admin' : '/user';
  const logsPath = `${basePath}/attendance-logs`;

  const fetchDashboardData = useCallback(async () => {
    try {
      const [alertsResult, recentResult, statsResult] = await Promise.allSettled([
        securityAlertService.getRecentUnresolved(5),
        attendanceService.getTodayAttendance(),
        attendanceService.getStats(),
      ]);

      if (alertsResult.status === 'fulfilled') setSecurityAlerts(alertsResult.value || []);
      else setSecurityAlerts([]);

      if (statsResult.status === 'fulfilled') setStats(statsResult.value);

      if (recentResult.status === 'fulfilled') {
        const newData = recentResult.value || [];

        if (previousIdsRef.current.size > 0) {
          const newIds = new Set<number>();
          newData.forEach((record: Attendance) => {
            if (!previousIdsRef.current.has(record.id)) newIds.add(record.id);
          });
          if (newIds.size > 0) {
            setNewRecordIds(newIds);
            window.setTimeout(() => setNewRecordIds(new Set()), 1200);
          }
        }

        previousIdsRef.current = new Set(newData.map((record: Attendance) => record.id));
        const sorted = [...newData].sort(
          (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
        );
        setRecentAttendance(sorted);
      } else {
        setRecentAttendance([]);
      }
    } catch (error) {
      console.error('Error fetching dashboard data:', error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboardData();
    const interval = window.setInterval(fetchDashboardData, 5000);
    return () => window.clearInterval(interval);
  }, [fetchDashboardData]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await fetchDashboardData();
    setRefreshing(false);
  };

  const handleResolveAlert = async (id: number) => {
    try {
      await securityAlertService.resolve(id);
      fetchDashboardData();
    } catch (error) {
      console.error('Error resolving alert:', error);
    }
  };

  const formatTime = (timestamp: Date | string) =>
    new Date(timestamp).toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });

  const getTimeAgo = (timestamp: Date | string) => {
    const diff = Date.now() - new Date(timestamp).getTime();
    const minutes = Math.floor(diff / 60000);
    if (minutes < 1) return 'Just now';
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    return `${Math.floor(hours / 24)}d ago`;
  };

  const attendanceRate = stats
    ? stats.total > 0
      ? Math.round((stats.timeIn / stats.total) * 100)
      : 0
    : 0;

  const totalUsers = stats
    ? stats.byUserType.college +
      stats.byUserType.shs +
      stats.byUserType.faculty +
      stats.byUserType.guest
    : 0;

  const unresolvedAlerts = securityAlerts.length;

  return (
    <div className="dashboard-page">
      <div className="page-header">
        <div className="page-title-block">
          <h2>Dashboard</h2>
          <p className="page-subtitle">
            Today&apos;s attendance, live activity, and security alerts in one view.
          </p>
        </div>
        <div className="page-header-actions">
          <span className="status-indicator">
            <span className="status-dot" />
            Live · updates every 5s
          </span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleRefresh}
            disabled={refreshing}
          >
            <RefreshCw size={15} className={refreshing ? 'spinning' : ''} />
            Refresh
          </button>
        </div>
      </div>

      {/* KPI row: one shared surface, one hierarchy */}
      <div className="stat-cards-row">
        <div className="stat-card">
          <div className="stat-card-top">
            <p className="stat-card-label">Total active today</p>
            <span className="stat-card-icon stat-icon-brand">
              <Users size={18} />
            </span>
          </div>
          <h3 className="stat-card-value">{loading ? '—' : (stats?.total ?? 0).toLocaleString()}</h3>
          <div className="stat-card-foot">
            <span className="stat-chip stat-chip-brand">
              <LogIn size={13} />
              {loading ? '—' : `${stats?.timeIn ?? 0} Time In`}
            </span>
            <span className="stat-chip stat-chip-success">
              <LogOut size={13} />
              {loading ? '—' : `${stats?.timeOut ?? 0} Time Out`}
            </span>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-card-top">
            <p className="stat-card-label">Attendance rate</p>
            <span className="stat-card-icon stat-icon-success">
              <CalendarCheck size={18} />
            </span>
          </div>
          <h3 className="stat-card-value">{loading ? '—' : `${attendanceRate}%`}</h3>
          <div className="stat-card-foot">
            <span className="stat-meta">
              {loading ? '—' : `${totalUsers} unique users today`}
            </span>
            <span className="stat-mini-meter" aria-hidden="true">
              <i style={{ width: `${attendanceRate}%` }} />
            </span>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-card-top">
            <p className="stat-card-label">Security status</p>
            <span className="stat-card-icon stat-icon-action">
              <ShieldCheck size={18} />
            </span>
          </div>
          <h3 className={`stat-card-value ${unresolvedAlerts > 0 ? 'is-action' : ''}`}>
            {loading ? '—' : unresolvedAlerts > 0 ? 'Alert' : 'Secure'}
          </h3>
          <div className="stat-card-foot">
            <span className="stat-meta">
              {loading
                ? '—'
                : unresolvedAlerts > 0
                  ? `${unresolvedAlerts} active alert${unresolvedAlerts > 1 ? 's' : ''}`
                  : 'No active alerts'}
            </span>
            <span className="stat-live-note">
              <i />
              Liveness checks active
            </span>
          </div>
        </div>
      </div>

      {/* Bento: live table + alert queue */}
      <div className="bento-grid">
        <section className="content-card card-feed" aria-labelledby="live-attendance-title">
          <div className="card-header">
            <div>
              <div className="card-title">
                <h3 id="live-attendance-title">Live attendance</h3>
                <span className="live-badge">
                  <span className="pulse-dot" />
                  Live
                </span>
              </div>
              <p className="card-description">Latest check-ins from the Time In and Time Out cameras.</p>
            </div>
            <Link to={logsPath} className="btn btn-ghost btn-sm">
              View all
              <ArrowRight size={15} />
            </Link>
          </div>

          <div className="card-table-wrap">
            {loading ? (
              <div className="empty-state">
                <span className="empty-state-icon">
                  <Clock size={20} />
                </span>
                <p>Loading attendance…</p>
              </div>
            ) : recentAttendance.length === 0 ? (
              <div className="empty-state">
                <span className="empty-state-icon">
                  <Clock size={20} />
                </span>
                <p>No records yet today</p>
                <span>Attendance will appear here as soon as a camera logs a check in.</span>
              </div>
            ) : (
              <table className="data-table live-table">
                <thead>
                  <tr>
                    <th>Student / staff</th>
                    <th>Group</th>
                    <th>Time</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {recentAttendance.slice(0, 6).map((record) => (
                    <tr key={record.id} className={newRecordIds.has(record.id) ? 'new-record' : ''}>
                      <td>
                        <div className="live-user">
                          <span className="live-avatar">{getInitials(record.user_name)}</span>
                          <div>
                            <p className="live-name">{record.user_name || 'Unknown'}</p>
                            <p className="live-id">{record.user_type}</p>
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className="group-chip">
                          {record.course_strand_dept || record.user_type || '—'}
                        </span>
                      </td>
                      <td className="cell-mono">{formatTime(record.timestamp)}</td>
                      <td>
                        <span
                          className={`status-pill ${
                            record.attendance_type === 'time-in' ? 'pill-in' : 'pill-out'
                          }`}
                        >
                          {record.attendance_type === 'time-in' ? (
                            <>
                              <LogIn size={12} /> Time In
                            </>
                          ) : (
                            <>
                              <LogOut size={12} /> Time Out
                            </>
                          )}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>

        <section className="content-card card-alerts" aria-labelledby="security-alerts-title">
          <div className="card-header">
            <div>
              <div className="card-title">
                <h3 id="security-alerts-title">Security alerts</h3>
                {unresolvedAlerts > 0 && (
                  <span className="alert-count-badge">{unresolvedAlerts}</span>
                )}
              </div>
              <p className="card-description">Unresolved scans that need a review.</p>
            </div>
          </div>

          <div className="card-body-alerts">
            {loading ? (
              <div className="empty-state">
                <span className="empty-state-icon">
                  <ShieldCheck size={20} />
                </span>
                <p>Loading alerts…</p>
              </div>
            ) : unresolvedAlerts === 0 ? (
              <div className="empty-state empty-secure">
                <span className="empty-state-icon">
                  <ShieldCheck size={20} />
                </span>
                <p>No active alerts</p>
                <span>Flagged scans will appear here for review.</span>
              </div>
            ) : (
              <div className="alerts-list">
                {securityAlerts.map((alert) => (
                  <article key={alert.id} className={`alert-item severity-${alert.severity}`}>
                    <div className="alert-item-head">
                      <span className="alert-item-icon">
                        <AlertTriangle size={15} />
                      </span>
                      <div className="alert-item-copy">
                        <p className="alert-title-text">{getAlertTitle(alert)}</p>
                        <p className="alert-time">
                          {getTimeAgo(alert.created_at)} · {alert.camera_type.toUpperCase()} camera
                        </p>
                      </div>
                      <span className="alert-type-badge">{alert.alert_type}</span>
                    </div>

                    <p className="alert-desc" onClick={() => setSelectedAlert(alert)}>
                      {alert.analysis || alert.ai_analysis || 'No analysis available'}
                    </p>

                    <div className="alert-actions">
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setSelectedAlert(alert)}
                      >
                        View analysis
                      </button>
                      <button
                        type="button"
                        className="btn-resolve"
                        onClick={() => handleResolveAlert(alert.id)}
                      >
                        Resolve
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Analysis modal */}
      {selectedAlert && (
        <div className="alert-modal-overlay" onClick={() => setSelectedAlert(null)}>
          <div
            className="alert-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="alert-modal-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="alert-modal-header">
              <div className="alert-modal-title">
                <AlertTriangle size={16} />
                <span id="alert-modal-title">{getAlertTitle(selectedAlert)}</span>
                <span className="alert-type-badge">{selectedAlert.alert_type}</span>
              </div>
              <button
                type="button"
                className="alert-modal-close"
                onClick={() => setSelectedAlert(null)}
                aria-label="Close analysis"
              >
                <X size={18} />
              </button>
            </div>

            {selectedAlert.image_path && (
              <div className="alert-modal-img">
                <img
                  src={`${import.meta.env.VITE_API_URL?.replace('/api', '')}/security-alert-images/${selectedAlert.image_path}`}
                  alt="Flagged camera capture"
                  onError={(event) => {
                    (event.target as HTMLImageElement).style.display = 'none';
                  }}
                />
                <div className="alert-img-label">
                  {selectedAlert.camera_type.toUpperCase()} Camera
                </div>
              </div>
            )}

            <div className="alert-modal-body">
              <p className="alert-modal-meta">
                <span className="camera-chip">
                  {selectedAlert.camera_type.toUpperCase()} camera
                </span>
                <span className="alert-time">{getTimeAgo(selectedAlert.created_at)}</span>
              </p>
              <p className="alert-modal-analysis">{selectedAlert.analysis || selectedAlert.ai_analysis || 'No analysis available'}</p>
            </div>

            <div className="alert-modal-footer">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setSelectedAlert(null)}
              >
                Dismiss
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  handleResolveAlert(selectedAlert.id);
                  setSelectedAlert(null);
                }}
              >
                Mark as resolved
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default DashboardHome;
