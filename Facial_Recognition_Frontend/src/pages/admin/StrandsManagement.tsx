import { useState, useEffect } from 'react';
import { Plus, Edit, Trash2, Power, Search, RefreshCw } from 'lucide-react';
import { metadataService } from '../../services/metadataService';
import type { Strand } from '../../types';
import './MetadataManagement.css';

const StrandsManagement = () => {
  const [strands, setStrands] = useState<Strand[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editingStrand, setEditingStrand] = useState<Strand | null>(null);
  const [formData, setFormData] = useState({ name: '', acronym: '' });
  const [includeInactive, setIncludeInactive] = useState(true);

  useEffect(() => {
    fetchStrands();
  }, [includeInactive]);

  const fetchStrands = async () => {
    setLoading(true);
    try {
      const data = await metadataService.getStrands(includeInactive);
      setStrands(data);
    } catch (error) {
      console.error('Error fetching strands:', error);
      alert('Failed to fetch strands');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      alert('Strand name is required');
      return;
    }

    try {
      if (editingStrand) {
        await metadataService.updateStrand(editingStrand.id, formData.name, formData.acronym);
        alert('Strand updated successfully');
      } else {
        await metadataService.createStrand(formData.name, formData.acronym);
        alert('Strand created successfully');
      }
      setShowModal(false);
      setFormData({ name: '', acronym: '' });
      setEditingStrand(null);
      fetchStrands();
    } catch (error) {
      console.error('Error saving strand:', error);
      alert('Failed to save strand');
    }
  };

  const handleEdit = (strand: Strand) => {
    setEditingStrand(strand);
    setFormData({ name: strand.name, acronym: strand.acronym || '' });
    setShowModal(true);
  };

  const handleToggleStatus = async (id: number) => {
    if (!confirm('Are you sure you want to toggle the status of this strand?')) return;
    
    try {
      await metadataService.toggleStrandStatus(id);
      fetchStrands();
    } catch (error) {
      console.error('Error toggling strand status:', error);
      alert('Failed to toggle strand status');
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('Are you sure you want to delete this strand? This action cannot be undone.')) return;
    
    try {
      await metadataService.deleteStrand(id);
      alert('Strand deleted successfully');
      fetchStrands();
    } catch (error) {
      console.error('Error deleting strand:', error);
      alert('Failed to delete strand. It may be in use.');
    }
  };

  const filteredStrands = strands.filter(strand =>
    strand.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    strand.acronym?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="metadata-management">
      <div className="page-header">
        <div className="page-title-block">
          <h2>SHS strands</h2>
          <p className="page-subtitle">Manage senior high strands and their acronyms.</p>
        </div>
        <div className="page-header-actions">
          <button
            className="btn btn-primary btn-sm"
            onClick={() => {
              setShowModal(true);
              setEditingStrand(null);
              setFormData({ name: '', acronym: '' });
            }}
          >
            <Plus size={15} />
            <span>Add strand</span>
          </button>
        </div>
      </div>

      <div className="data-card">
        <div className="data-toolbar">
          <div className="data-toolbar-search">
            <Search size={15} className="search-icon" aria-hidden="true" />
            <input
              type="text"
              placeholder="Search strands"
              aria-label="Search strands"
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
            onClick={fetchStrands}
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
                <th>Strand</th>
                <th>Acronym</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredStrands.length === 0 ? (
                <tr>
                  <td colSpan={5} className="data-table-empty">
                    {loading ? 'Loading strands…' : 'No strands found'}
                  </td>
                </tr>
              ) : (
                filteredStrands.map((strand) => (
                  <tr key={strand.id} className={!strand.is_active ? 'inactive-row' : ''}>
                    <td className="cell-muted cell-mono">{strand.id}</td>
                    <td className="cell-strong">{strand.name}</td>
                    <td className="cell-muted">{strand.acronym || '—'}</td>
                    <td>
                      <span className={`badge ${strand.is_active ? 'badge-success' : 'badge-secondary'}`}>
                        {strand.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td>
                      <div className="action-buttons">
                        <button
                          className="btn-icon btn-edit"
                          onClick={() => handleEdit(strand)}
                          title="Edit"
                          aria-label="Edit strand"
                        >
                          <Edit size={15} />
                        </button>
                        <button
                          className="btn-icon btn-toggle"
                          onClick={() => handleToggleStatus(strand.id)}
                          title={strand.is_active ? 'Deactivate' : 'Activate'}
                          aria-label={strand.is_active ? 'Deactivate strand' : 'Activate strand'}
                        >
                          <Power size={15} />
                        </button>
                        <button
                          className="btn-icon btn-delete"
                          onClick={() => handleDelete(strand.id)}
                          title="Delete"
                          aria-label="Delete strand"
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
            {loading ? 'Loading strands…' : `${filteredStrands.length} of ${strands.length} strands`}
          </span>
        </div>
      </div>

      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <h2>{editingStrand ? 'Edit strand' : 'Add strand'}</h2>
            <form onSubmit={handleSubmit}>
              <div className="form-group">
                <label htmlFor="strand-name">Strand name *</label>
                <input
                  id="strand-name"
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="e.g., Science, Technology, Engineering and Mathematics"
                  required
                  autoFocus
                />
              </div>
              <div className="form-group">
                <label htmlFor="strand-acronym">Acronym</label>
                <input
                  id="strand-acronym"
                  type="text"
                  value={formData.acronym}
                  onChange={(e) => setFormData({ ...formData, acronym: e.target.value })}
                  placeholder="e.g., STEM"
                />
              </div>
              <div className="modal-actions">
                <button type="button" className="btn btn-ghost" onClick={() => setShowModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  {editingStrand ? 'Save changes' : 'Create strand'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default StrandsManagement;
