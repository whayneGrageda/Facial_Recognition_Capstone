import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, RefreshCw, Search, X } from 'lucide-react';
import { attendanceService } from '../../services/attendanceService';
import type { Attendance } from '../../types';
import '../admin/AttendanceLogs.css';

const AttendanceLogsPage = () => {
  const [loading, setLoading] = useState(false);
  const [attendanceList, setAttendanceList] = useState<Attendance[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [coursesStrandsDepts, setCoursesStrandsDepts] = useState<string[]>([]);

  const [filterYear, setFilterYear] = useState('');
  const [filterMonth, setFilterMonth] = useState('');
  const [filterDay, setFilterDay] = useState('');
  const [filterUserType, setFilterUserType] = useState('');
  const [filterCourseStrandDept, setFilterCourseStrandDept] = useState('');
  const [filterAttendanceType, setFilterAttendanceType] = useState('');

  const [currentPage, setCurrentPage] = useState(1);
  const recordsPerPage = 10;

  const fetchMetadata = async () => {
    try {
      const [courses, strands, departments] = await Promise.all([
        fetch(`${import.meta.env.VITE_API_URL}/metadata/courses`).then((response) => response.json()),
        fetch(`${import.meta.env.VITE_API_URL}/metadata/shs-strands`).then((response) => response.json()),
        fetch(`${import.meta.env.VITE_API_URL}/metadata/faculty-departments`).then((response) => response.json()),
      ]);

      const allOptions = [
        ...(courses.data || []).map((course: any) => course.name),
        ...(strands.data || []).map((strand: any) => strand.acronym),
        ...(departments.data || []).map((department: any) => department.department_name),
      ].filter(Boolean);

      setCoursesStrandsDepts(Array.from(new Set(allOptions)));
    } catch (error) {
      console.error('Error fetching metadata:', error);
    }
  };

  const buildDateFilter = () => {
    if (filterYear) {
      let dateFilter = filterYear;
      if (filterMonth) {
        const monthNum =
          ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'].indexOf(filterMonth) + 1;
        dateFilter += `-${String(monthNum).padStart(2, '0')}`;
        if (filterDay) {
          dateFilter += `-${String(filterDay).padStart(2, '0')}`;
        }
      }
      return dateFilter;
    }

    if (filterMonth) {
      const monthNum =
        ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'].indexOf(filterMonth) + 1;
      const monthStr = String(monthNum).padStart(2, '0');
      if (filterDay) {
        return `%-${monthStr}-${String(filterDay).padStart(2, '0')}`;
      }
      return `%-${monthStr}`;
    }

    if (filterDay) {
      return `%-%-${String(filterDay).padStart(2, '0')}`;
    }

    return undefined;
  };

  const buildFilters = () => ({
    user_type: filterUserType || undefined,
    date: buildDateFilter(),
    course_strand_dept: filterCourseStrandDept || undefined,
    attendance_type: filterAttendanceType || undefined,
    search: searchQuery || undefined,
  });

  const fetchAttendanceLogs = async () => {
    setLoading(true);
    try {
      const offset = (currentPage - 1) * recordsPerPage;
      const response = await attendanceService.getAll(recordsPerPage, offset, buildFilters());
      setAttendanceList(response.attendance || response.items || []);
      setTotalCount(response.totalCount || 0);
    } catch (error) {
      console.error('Error fetching attendance logs:', error);
      setAttendanceList([]);
      setTotalCount(0);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMetadata();
  }, []);

  useEffect(() => {
    fetchAttendanceLogs();
  }, [currentPage, filterYear, filterMonth, filterDay, filterUserType, filterCourseStrandDept, filterAttendanceType, searchQuery]);

  const downloadReports = async () => {
    try {
      setLoading(true);
      await attendanceService.getReport(buildFilters());
    } catch (error) {
      console.error('Error downloading report:', error);
      window.alert('Failed to download report. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const clearFilters = () => {
    setFilterYear('');
    setFilterMonth('');
    setFilterDay('');
    setFilterUserType('');
    setFilterCourseStrandDept('');
    setFilterAttendanceType('');
    setSearchQuery('');
    setCurrentPage(1);
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / recordsPerPage));
  const startIndex = (currentPage - 1) * recordsPerPage;
  const endIndex = Math.min(startIndex + recordsPerPage, totalCount);
  const hasActiveFilters = Boolean(
    searchQuery || filterYear || filterMonth || filterDay || filterUserType || filterCourseStrandDept || filterAttendanceType
  );

  const goToPage = (page: number) => {
    setCurrentPage(Math.max(1, Math.min(page, totalPages)));
  };

  const formatTimestamp = (timestamp: Date | string) => {
    const date = new Date(timestamp);
    return date.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
  };

  const getUserTypeLabel = (type: string) => {
    const labels: Record<string, string> = {
      college: 'College',
      shs: 'SHS',
      faculty: 'Faculty',
      guest: 'Guest',
    };
    return labels[type] || type;
  };

  const getStatusBadgeClass = (type: string) => {
    const classes: Record<string, string> = {
      'time-in': 'badge-success',
      'time-out': 'badge-primary',
    };
    return classes[type] || 'badge-secondary';
  };

  const getAttendanceTypeLabel = (type?: string) => {
    if (type === 'time-in') return 'Time In';
    if (type === 'time-out') return 'Time Out';
    return 'N/A';
  };

  return (
    <div className="attendance-logs">
      <div className="page-header">
        <div className="page-title-block">
          <h2>Attendance logs</h2>
          <p className="page-subtitle">Review and filter every check in and check out across campus.</p>
        </div>
        <div className="page-header-actions">
          <button
            type="button"
            onClick={fetchAttendanceLogs}
            className="btn btn-secondary btn-sm"
            disabled={loading}
          >
            <RefreshCw size={15} className={loading ? 'spinning' : ''} />
            Refresh
          </button>
          <button type="button" onClick={downloadReports} className="btn btn-primary btn-sm" disabled={loading}>
            <Download size={15} />
            Download reports
          </button>
        </div>
      </div>

      <div className="data-card">
        <div className="data-toolbar">
          <div className="data-toolbar-search">
            <Search size={15} className="search-icon" aria-hidden="true" />
            <input
              type="text"
              placeholder="Search by ID or name"
              aria-label="Search attendance logs"
              value={searchQuery}
              onChange={(event) => {
                setSearchQuery(event.target.value);
                setCurrentPage(1);
              }}
              className="form-input"
            />
          </div>

          <select
            value={filterYear}
            onChange={(event) => {
              setFilterYear(event.target.value);
              setCurrentPage(1);
            }}
            className="form-select"
            aria-label="Filter by year"
          >
            <option value="">All years</option>
            {Array.from({ length: 9 }, (_, index) => 2022 + index).map((year) => (
              <option key={year} value={year}>{year}</option>
            ))}
          </select>

          <select
            value={filterMonth}
            onChange={(event) => {
              setFilterMonth(event.target.value);
              setCurrentPage(1);
            }}
            className="form-select"
            aria-label="Filter by month"
          >
            <option value="">All months</option>
            {['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'].map((month) => (
              <option key={month} value={month}>{month}</option>
            ))}
          </select>

          <select
            value={filterDay}
            onChange={(event) => {
              setFilterDay(event.target.value);
              setCurrentPage(1);
            }}
            className="form-select"
            aria-label="Filter by day"
          >
            <option value="">All days</option>
            {Array.from({ length: 31 }, (_, index) => index + 1).map((day) => (
              <option key={day} value={day}>{day}</option>
            ))}
          </select>

          <select
            value={filterUserType}
            onChange={(event) => {
              setFilterUserType(event.target.value);
              setCurrentPage(1);
            }}
            className="form-select"
            aria-label="Filter by user type"
          >
            <option value="">All user types</option>
            <option value="college">College</option>
            <option value="shs">SHS</option>
            <option value="faculty">Faculty</option>
            <option value="guest">Guest</option>
          </select>

          <select
            value={filterCourseStrandDept}
            onChange={(event) => {
              setFilterCourseStrandDept(event.target.value);
              setCurrentPage(1);
            }}
            className="form-select"
            aria-label="Filter by group"
          >
            <option value="">All groups</option>
            {coursesStrandsDepts.map((option) => (
              <option key={option} value={option}>{option}</option>
            ))}
          </select>

          <select
            value={filterAttendanceType}
            onChange={(event) => {
              setFilterAttendanceType(event.target.value);
              setCurrentPage(1);
            }}
            className="form-select"
            aria-label="Filter by attendance type"
          >
            <option value="">All types</option>
            <option value="time-in">Time In</option>
            <option value="time-out">Time Out</option>
          </select>

          <button
            type="button"
            onClick={clearFilters}
            className="btn btn-ghost btn-sm data-toolbar-reset"
            disabled={!hasActiveFilters}
          >
            <X size={15} />
            Reset
          </button>
        </div>

        <div className="data-table-scroll">
          <table className="data-table attendance-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Name</th>
                <th>Email</th>
                <th>User type</th>
                <th>Group</th>
                <th>Timestamp</th>
                <th>Type</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} className="data-table-empty">Loading records…</td>
                </tr>
              ) : attendanceList.length === 0 ? (
                <tr>
                  <td colSpan={7} className="data-table-empty">No attendance records found</td>
                </tr>
              ) : (
                attendanceList.map((record) => (
                  <tr key={record.id}>
                    <td className="cell-muted cell-mono">{record.id}</td>
                    <td className="cell-strong">{record.user_name || 'N/A'}</td>
                    <td className="cell-muted">{record.user_email || 'N/A'}</td>
                    <td>
                      <span className="badge badge-primary">{getUserTypeLabel(record.user_type)}</span>
                    </td>
                    <td>{(record as any).course_strand_dept || 'N/A'}</td>
                    <td className="cell-mono cell-muted">{formatTimestamp(record.timestamp)}</td>
                    <td>
                      <span className={`badge ${getStatusBadgeClass(record.attendance_type || '')}`}>
                        {getAttendanceTypeLabel(record.attendance_type)}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="data-footer">
          <span className="data-footer-info" aria-live="polite">
            {totalCount === 0
              ? 'No records to display'
              : `Showing ${startIndex + 1}–${endIndex} of ${totalCount} records`}
          </span>

          {totalCount > 0 && (
            <div className="data-pagination">
              <button
                type="button"
                onClick={() => goToPage(currentPage - 1)}
                disabled={currentPage === 1}
                className="btn btn-secondary btn-sm"
              >
                <ChevronLeft size={14} />
                Previous
              </button>
              <span className="page-info">
                Page {currentPage} of {totalPages}
              </span>
              <button
                type="button"
                onClick={() => goToPage(currentPage + 1)}
                disabled={currentPage === totalPages}
                className="btn btn-secondary btn-sm"
              >
                Next
                <ChevronRight size={14} />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default AttendanceLogsPage;
