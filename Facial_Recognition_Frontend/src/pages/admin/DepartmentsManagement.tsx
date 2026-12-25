import { useState, useEffect } from 'react';
import { Plus, Edit, Trash2, Power, Search, RefreshCw } from 'lucide-react';
import { metadataService } from '../../services/metadataService';
import type { Department } from '../../types';
import './MetadataManagement.css';

const DepartmentsManagement = () => {
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editingDepartment, setEditingDepartment] = useState<Department | null>(null);
  const [formData, setFormData] = useState({ department_name: '' });
  const [includeInactive, setIncludeInactive] = useState(true);

  useEffect(() => {
    fetchDepartments();
  }, [includeInactive]);

  const fetchDepartments = async () => {
    setLoading(true);
    try {
      const data = await metadataService.getDepartments(includeInactive);
      setDepartments(data);
    } catch (error) {
      console.error('Error fetching departments:', error);
      alert('Failed to fetch departments');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.department_name.trim()) {
      alert('Department name is required');
      return;
    }

    try {
      if (editingDepartment) {
        await metadataService.updateDepartment(editingDepartment.id, formData.department_name);
        alert('Department updated successfully');
      } else {
        await metadataService.createDepartment(formData.department_name);
        alert('Department created successfully');
      }
      setShowModal(false);
      setFormData({ department_name: '' });
      setEditingDepartment(null);
      fetchDepartments();
    } catch (error) {
      console.error('Error saving department:', error);
      alert('Failed to save department');
    }
  };

  const handleEdit = (department: Department) => {
    setEditingDepartment(department);
    setFormData({ department_name: department.department_name });
    setShowModal(true);
  };

  const handleToggleStatus = async (id: number) => {
    if (!confirm('Are you sure you want to toggle the status of this department?')) return;
    
    try {
      await metadataService.toggleDepartmentStatus(id);
      fetchDepartments();
    } catch (error) {
      console.error('Error toggling department status:', error);
      alert('Failed to toggle department status');
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('Are you sure you want to delete this department? This action cannot be undone.')) return;
    
    try {
      await metadataService.deleteDepartment(id);
      alert('Department deleted successfully');
      fetchDepartments();
    } catch (error) {
      console.error('Error deleting department:', error);
      alert('Failed to delete department. It may be in use.');
    }
  };

  const filteredDepartments = departments.filter(dept =>
    dept.department_name.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="metadata-management">
      <div className="page-header">
        <div className="page-title-block">
          <h2>Faculty departments</h2>
          <p className="page-subtitle">Manage faculty departments for staff classification.</p>
        </div>
        <div className="page-header-actions">
          <button
            className="btn btn-primary btn-sm"
            onClick={() => {
              setShowModal(true);
              setEditingDepartment(null);
              setFormData({ department_name: '' });
            }}
          >
            <Plus size={15} />
            <span>Add department</span>
          </button>
        </div>
      </div>

      <div className="data-card">
        <div className="data-toolbar">
          <div className="data-toolbar-search">
            <Search size={15} className="search-icon" aria-hidden="true" />
            <input
              type="text"
              placeholder="Search departments"
              aria-label="Search departments"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="form-input"
            />
          </div>

          <label className="data-toolbar-check">
            <input
              type="checkbox"
              checked={includeInactive}
              onChange={(e) => setIncludeInactive(e.target.checked)}
            />
            Show inactive
          </label>

          <button
            type="button"
            className="btn btn-ghost btn-sm data-toolbar-reset"
            onClick={fetchDepartments}
            disabled={loading}
          >
            <RefreshCw size={15} className={loading ? 'spinning' : ''} />
            Refresh
          </button>
        </div>

        <div className="data-table-scroll">
          <table className="data-table metadata-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Department</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredDepartments.length === 0 ? (
                <tr>
                  <td colSpan={4} className="data-table-empty">
                    {loading ? 'Loading departments…' : 'No departments found'}
                  </td>
                </tr>
              ) : (
                filteredDepartments.map((dept) => (
                  <tr key={dept.id} className={!dept.is_active ? 'inactive-row' : ''}>
                    <td className="cell-muted cell-mono">{dept.id}</td>
                    <td className="cell-strong">{dept.department_name}</td>
                    <td>
                      <span className={`badge ${dept.is_active ? 'badge-success' : 'badge-secondary'}`}>
                        {dept.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td>
                      <div className="action-buttons">
                        <button
                          className="btn-icon btn-edit"
                          onClick={() => handleEdit(dept)}
                          title="Edit"
                          aria-label="Edit department"
                        >
                          <Edit size={15} />
                        </button>
                        <button
                          className="btn-icon btn-toggle"
                          onClick={() => handleToggleStatus(dept.id)}
                          title={dept.is_active ? 'Deactivate' : 'Activate'}
                          aria-label={dept.is_active ? 'Deactivate department' : 'Activate department'}
                        >
                          <Power size={15} />
                        </button>
                        <button
                          className="btn-icon btn-delete"
                          onClick={() => handleDelete(dept.id)}
                          title="Delete"
                          aria-label="Delete department"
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
          <span className="data-footer-info">
            {loading ? 'Loading departments…' : `${filteredDepartments.length} of ${departments.length} departments`}
          </span>
        </div>
      </div>

      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <h2>{editingDepartment ? 'Edit department' : 'Add department'}</h2>
            <form onSubmit={handleSubmit}>
              <div className="form-group">
                <label htmlFor="department-name">Department name *</label>
                <input
                  id="department-name"
                  type="text"
                  value={formData.department_name}
                  onChange={(e) => setFormData({ department_name: e.target.value })}
                  placeholder="e.g., Computer Studies Department"
                  required
                  autoFocus
                />
              </div>
              <div className="modal-actions">
                <button type="button" className="btn btn-ghost" onClick={() => setShowModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  {editingDepartment ? 'Save changes' : 'Create department'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default DepartmentsManagement;
