import { useState, useEffect } from 'react';
import { ChevronLeft, ChevronRight, RefreshCw, RotateCcw, Trash2, Search, X } from 'lucide-react';
import { userService } from '../../services/userService';
import { guestService } from '../../services/guestService';
import { moderatorService } from '../../services/moderatorService';
import type { CollegeUser, ShsUser, FacultyUser, Guest, Moderator } from '../../types';
import './Archives.css';

type ArchivedUser = (CollegeUser | ShsUser | FacultyUser | Guest | Moderator) & {
  archived_date?: string;
  archived_at?: string;
};

type UserType = 'college' | 'shs' | 'faculty' | 'guests' | 'moderators';

const Archives = () => {
  const [activeTab, setActiveTab] = useState<UserType>('college');
  const [loading, setLoading] = useState(false);
  const [archivedUsers, setArchivedUsers] = useState<ArchivedUser[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCourse, setSelectedCourse] = useState('');
  const [selectedYear, setSelectedYear] = useState('');
  const [selectedUsers, setSelectedUsers] = useState<number[]>([]);
  
  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const recordsPerPage = 10;

  const tabs = [
    { id: 'college' as UserType, label: 'College users', count: 0 },
    { id: 'shs' as UserType, label: 'SHS users', count: 0 },
    { id: 'faculty' as UserType, label: 'Faculty users', count: 0 },
    { id: 'guests' as UserType, label: 'Guests', count: 0 },
    { id: 'moderators' as UserType, label: 'Moderators', count: 0 },
  ];

  const fetchArchivedUsers = async () => {
    setLoading(true);
    try {
      const offset = (currentPage - 1) * recordsPerPage;
      const filters = {
        search: searchQuery || undefined,
        course_id: selectedCourse ? parseInt(selectedCourse) : undefined,
        strand_id: selectedCourse ? parseInt(selectedCourse) : undefined,
        department_id: selectedCourse ? parseInt(selectedCourse) : undefined,
        year_id: selectedYear ? parseInt(selectedYear) : undefined,
      };

      let data: any[] = [];
      let total = 0;
      
      if (activeTab === 'college') {
        const response = await userService.college.getArchived(recordsPerPage, offset, filters);
        data = response.users || [];
        total = response.totalCount || 0;
      } else if (activeTab === 'shs') {
        const response = await userService.shs.getArchived(recordsPerPage, offset, filters);
        data = response.users || [];
        total = response.totalCount || 0;
      } else if (activeTab === 'faculty') {
        const response = await userService.faculty.getArchived(recordsPerPage, offset, filters);
        data = response.users || [];
        total = response.totalCount || 0;
      } else if (activeTab === 'guests') {
        const response = await guestService.getArchived(recordsPerPage, offset, filters);
        data = response.guests || [];
        total = response.totalCount || 0;
      } else if (activeTab === 'moderators') {
        const response = await moderatorService.getArchived(recordsPerPage, offset, filters);
        data = response.moderators || [];
        total = response.totalCount || 0;
      }

      setArchivedUsers(data);
      setTotalCount(total);
    } catch (error) {
      console.error('Error fetching archived users:', error);
      setArchivedUsers([]);
      setTotalCount(0);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchArchivedUsers();
    setCurrentPage(1);
    setSelectedUsers([]);
  }, [activeTab]);

  useEffect(() => {
    fetchArchivedUsers();
  }, [currentPage, searchQuery, selectedCourse, selectedYear]);

  const clearFilters = () => {
    setSelectedCourse('');
    setSelectedYear('');
    setSearchQuery('');
    setCurrentPage(1);
  };

  const toggleSelectUser = (id: number) => {
    setSelectedUsers(prev =>
      prev.includes(id) ? prev.filter(userId => userId !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    if (selectedUsers.length === archivedUsers.length) {
      setSelectedUsers([]);
    } else {
      setSelectedUsers(archivedUsers.map(u => u.id));
    }
  };

  // Pagination
  const totalPages = Math.max(1, Math.ceil(totalCount / recordsPerPage));
  const startIndex = (currentPage - 1) * recordsPerPage;
  const endIndex = Math.min(startIndex + recordsPerPage, totalCount);
  const hasActiveFilters = Boolean(searchQuery || selectedCourse || selectedYear);

  const goToPage = (page: number) => {
    setCurrentPage(Math.max(1, Math.min(page, totalPages)));
  };

  const getFilterLabel = () => {
    switch (activeTab) {
      case 'college': return 'Course';
      case 'shs': return 'Strand';
      case 'faculty': return 'Department';
      default: return 'Filter';
    }
  };

  const handleRestore = async (userId: number) => {
    if (!confirm('Are you sure you want to restore this user?')) return;
    
    try {
      if (activeTab === 'college') {
        await userService.college.restore(userId);
      } else if (activeTab === 'shs') {
        await userService.shs.restore(userId);
      } else if (activeTab === 'faculty') {
        await userService.faculty.restore(userId);
      } else if (activeTab === 'guests') {
        await guestService.restore(userId);
      } else if (activeTab === 'moderators') {
        await moderatorService.restore(userId);
      }
      
      fetchArchivedUsers();
    } catch (error) {
      console.error('Error restoring user:', error);
      alert('Failed to restore user');
    }
  };

  const handleDelete = async (userId: number) => {
    if (!confirm('Are you sure you want to permanently delete this user? This action cannot be undone.')) return;
    
    try {
      if (activeTab === 'college') {
        await userService.college.permanentDelete(userId);
      } else if (activeTab === 'shs') {
        await userService.shs.permanentDelete(userId);
      } else if (activeTab === 'faculty') {
        await userService.faculty.permanentDelete(userId);
      } else if (activeTab === 'guests') {
        await guestService.permanentDelete(userId);
      } else if (activeTab === 'moderators') {
        await moderatorService.permanentDelete(userId);
      }
      
      fetchArchivedUsers();
    } catch (error) {
      console.error('Error deleting user:', error);
      alert('Failed to delete user');
    }
  };

  const handleBulkRestore = async () => {
    if (!confirm(`Are you sure you want to restore ${selectedUsers.length} user(s)?`)) return;
    
    try {
      if (activeTab === 'college') {
        await userService.college.bulkRestore(selectedUsers);
      } else if (activeTab === 'shs') {
        await userService.shs.bulkRestore(selectedUsers);
      } else if (activeTab === 'faculty') {
        await userService.faculty.bulkRestore(selectedUsers);
      } else if (activeTab === 'guests') {
        await guestService.bulkRestore(selectedUsers);
      } else if (activeTab === 'moderators') {
        await moderatorService.bulkRestore(selectedUsers);
      }
      
      setSelectedUsers([]);
      fetchArchivedUsers();
    } catch (error) {
      console.error('Error bulk restoring users:', error);
      alert('Failed to restore users');
    }
  };

  const handleBulkDelete = async () => {
    if (!confirm(`Are you sure you want to permanently delete ${selectedUsers.length} user(s)? This action cannot be undone.`)) return;
    
    try {
      if (activeTab === 'college') {
        await userService.college.bulkDelete(selectedUsers);
      } else if (activeTab === 'shs') {
        await userService.shs.bulkDelete(selectedUsers);
      } else if (activeTab === 'faculty') {
        await userService.faculty.bulkDelete(selectedUsers);
      } else if (activeTab === 'guests') {
        await guestService.bulkDelete(selectedUsers);
      } else if (activeTab === 'moderators') {
        await moderatorService.bulkDelete(selectedUsers);
      }
      
      setSelectedUsers([]);
      fetchArchivedUsers();
    } catch (error) {
      console.error('Error bulk deleting users:', error);
      alert('Failed to delete users');
    }
  };

  return (
    <div className="archives-page">
      <div className="page-header">
        <div className="page-title-block">
          <h2>Archives</h2>
          <p className="page-subtitle">Review archived users and choose who to restore or delete.</p>
        </div>
        <div className="page-header-actions">
          <button className="btn btn-secondary btn-sm" onClick={fetchArchivedUsers}>
            <RefreshCw size={15} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      <div className="data-card">
        <div className="data-tabs" role="tablist" aria-label="Archived user groups">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              className={`data-tab ${activeTab === tab.id ? 'is-active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
              {tab.count > 0 && <span className="tab-badge">{tab.count}</span>}
            </button>
          ))}
        </div>

        <div className="data-toolbar">
          <div className="data-toolbar-search">
            <Search size={15} className="search-icon" aria-hidden="true" />
            <input
              type="text"
              placeholder="Search archived users"
              aria-label="Search archived users"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="form-input"
            />
          </div>

          {activeTab !== 'moderators' && activeTab !== 'guests' && (
            <select
              value={selectedCourse}
              onChange={(e) => setSelectedCourse(e.target.value)}
              className="form-select"
              aria-label={`Filter by ${getFilterLabel().toLowerCase()}`}
            >
              <option value="">All {getFilterLabel().toLowerCase()}s</option>
              <option value="Information Technology">Information Technology</option>
              <option value="Computer Science">Computer Science</option>
            </select>
          )}

          {(activeTab === 'college' || activeTab === 'shs') && (
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              className="form-select"
              aria-label="Filter by year"
            >
              <option value="">All years</option>
              <option value="1st Year">1st Year</option>
              <option value="2nd Year">2nd Year</option>
              <option value="3rd Year">3rd Year</option>
              <option value="4th Year">4th Year</option>
            </select>
          )}

          <button
            onClick={clearFilters}
            className="btn btn-ghost btn-sm data-toolbar-reset"
            disabled={!hasActiveFilters}
          >
            <X size={15} />
            <span>Reset</span>
          </button>
        </div>

        {selectedUsers.length > 0 && (
          <div className="data-bulkbar">
            <span className="data-bulk-count">
              {selectedUsers.length} {selectedUsers.length === 1 ? 'user' : 'users'} selected
            </span>
            <div className="data-bulk-actions">
              <button className="btn btn-sm btn-ghost" onClick={handleBulkRestore}>
                <RotateCcw size={15} />
                <span>Restore</span>
              </button>
              <button className="btn btn-sm btn-danger-soft" onClick={handleBulkDelete}>
                <Trash2 size={15} />
                <span>Delete</span>
              </button>
            </div>
          </div>
        )}

        <div className="data-table-scroll">
          <table className="data-table archives-table">
            <thead>
              <tr>
                <th>
                  <input
                    type="checkbox"
                    checked={selectedUsers.length === archivedUsers.length && archivedUsers.length > 0}
                    onChange={toggleSelectAll}
                    className="checkbox"
                    aria-label="Select all archived users on this page"
                  />
                </th>
                <th>ID</th>
                <th>Name</th>
                <th>Email</th>
                {activeTab === 'college' && <th>Course</th>}
                {activeTab === 'shs' && <th>Strand</th>}
                {activeTab === 'faculty' && <th>Department</th>}
                {(activeTab === 'college' || activeTab === 'shs') && <th>Year</th>}
                <th>Archived date</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={9} className="data-table-empty">Loading archived users…</td>
                </tr>
              ) : archivedUsers.length === 0 ? (
                <tr>
                  <td colSpan={9} className="data-table-empty">No archived users found</td>
                </tr>
              ) : (
                archivedUsers.map((user) => (
                  <tr key={user.id}>
                    <td>
                      <input
                        type="checkbox"
                        checked={selectedUsers.includes(user.id)}
                        onChange={() => toggleSelectUser(user.id)}
                        className="checkbox"
                        aria-label="Select archived user"
                      />
                    </td>
                    <td className="cell-muted cell-mono">{user.id}</td>
                    <td className="cell-strong">
                      {'name' in user ? user.name : 'username' in user ? user.username : 'N/A'}
                    </td>
                    <td className="cell-muted">{'email' in user ? user.email : 'N/A'}</td>
                    {activeTab === 'college' && <td>{'course_name' in user ? user.course_name : 'N/A'}</td>}
                    {activeTab === 'shs' && <td>{'strand_name' in user ? user.strand_name : 'N/A'}</td>}
                    {activeTab === 'faculty' && <td>{'department_name' in user ? user.department_name : 'N/A'}</td>}
                    {(activeTab === 'college' || activeTab === 'shs') && (
                      <td>{'year_name' in user ? user.year_name : 'grade_name' in user ? user.grade_name : 'N/A'}</td>
                    )}
                    <td className="cell-mono cell-muted">{user.archived_date || user.archived_at || 'N/A'}</td>
                    <td>
                      <div className="action-buttons">
                        <button
                          className="btn-icon btn-icon-success"
                          title="Restore"
                          aria-label="Restore archived user"
                          onClick={() => handleRestore(user.id)}
                        >
                          <RotateCcw size={15} />
                        </button>
                        <button
                          className="btn-icon btn-icon-error"
                          title="Delete"
                          aria-label="Delete archived user"
                          onClick={() => handleDelete(user.id)}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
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
              ? 'No archived users to display'
              : `Showing ${startIndex + 1}–${endIndex} of ${totalCount} archived users`}
          </span>

          {totalCount > 0 && (
            <div className="data-pagination">
              <button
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

export default Archives;
