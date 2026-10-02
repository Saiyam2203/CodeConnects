import { useState, useEffect } from 'react';
import { projectService } from '../services/dataService';
import { notify } from '../utils/toast';
import { useAuth } from '../hooks/useAuth';
import ProjectCard from '../components/ProjectCard';
import ProjectForm from '../components/ProjectForm';
import Modal from '../components/Modal';
import LoadingSpinner from '../components/LoadingSpinner';
import EmptyState from '../components/EmptyState';

const PROJECTS_PAGE_SIZE = 10;

export default function ProjectsPage() {
  const { user } = useAuth();
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [pagination, setPagination] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [editingProject, setEditingProject] = useState(null);
  const [formLoading, setFormLoading] = useState(false);
  const [activeTab, setActiveTab] = useState('all');

  useEffect(() => {
    loadProjects(1, false, activeTab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  const loadProjects = async (page = 1, append = false, tab = activeTab) => {
    if (append) {
      setLoadingMore(true);
    } else {
      setLoading(true);
    }
    try {
      // "My Projects" is fetched server-side per user so the tab stays
      // correct once the global list spans multiple pages.
      const res = tab === 'mine'
        ? await projectService.getProjectsByUser(user?.id, page, PROJECTS_PAGE_SIZE)
        : await projectService.getProjects(page, PROJECTS_PAGE_SIZE);
      const list = res.data.projects || [];
      setProjects((prev) => {
        if (!append) return list;
        const ids = new Set(prev.map((p) => p.id));
        return [...prev, ...list.filter((p) => !ids.has(p.id))];
      });
      setPagination(res.data.pagination || null);
    } catch (err) {
      console.error('Load projects error:', err);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  const loadMore = () => {
    if (loadingMore || !pagination?.hasNextPage) return;
    loadProjects(pagination.page + 1, true);
  };

  const handleCreate = async (data) => {
    setFormLoading(true);
    try {
      const res = await projectService.createProject(data);
      setProjects(prev => [res.data.project, ...prev]);
      setShowForm(false);
      notify.projectSaved(false);
    } catch (err) {
      notify.projectError(err);
    } finally {
      setFormLoading(false);
    }
  };

  const handleUpdate = async (data) => {
    setFormLoading(true);
    try {
      const res = await projectService.updateProject(editingProject.id, data);
      setProjects(prev => prev.map(p => p.id === editingProject.id ? res.data.project : p));
      setEditingProject(null);
      notify.projectSaved(true);
    } catch (err) {
      notify.projectError(err);
    } finally {
      setFormLoading(false);
    }
  };

  const handleDelete = async (projectId) => {
    if (!window.confirm('Are you sure you want to delete this project?')) return;
    try {
      await projectService.deleteProject(projectId);
      setProjects(prev => prev.filter(p => p.id !== projectId));
      notify.projectDeleted();
    } catch (err) {
      notify.projectError(err);
    }
  };

  if (loading) return <LoadingSpinner text="Loading projects..." />;

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">Project Showcase</h1>
          <p className="page-subtitle">Discover what the community is building.</p>
        </div>
        <button className="btn btn-primary" onClick={() => setShowForm(true)}>
          + Add Project
        </button>
      </div>

      <div className="tabs">
        <button className={`tab ${activeTab === 'all' ? 'active' : ''}`} onClick={() => setActiveTab('all')}>
          All Projects
        </button>
        <button className={`tab ${activeTab === 'mine' ? 'active' : ''}`} onClick={() => setActiveTab('mine')}>
          My Projects
        </button>
      </div>

      {projects.length === 0 ? (
        <EmptyState
          icon="💼"
          title={activeTab === 'mine' ? 'No projects yet' : 'No projects found'}
          description={activeTab === 'mine' ? 'Share your first project with the community!' : 'Be the first to share a project!'}
        />
      ) : (
        <>
          <div className="projects-grid">
            {projects.map(project => (
              <ProjectCard
                key={project.id}
                project={project}
                isOwner={project.user_id === user?.id}
                onEdit={(p) => setEditingProject(p)}
                onDelete={handleDelete}
              />
            ))}
          </div>
          {pagination?.hasNextPage && (
            <button className="btn btn-secondary btn-full" onClick={loadMore} disabled={loadingMore} style={{ marginTop: '16px' }}>
              {loadingMore ? 'Loading…' : 'Load more projects'}
            </button>
          )}
          {pagination && !pagination.hasNextPage && pagination.total > PROJECTS_PAGE_SIZE && (
            <div style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px', padding: '12px' }}>
              That&apos;s all projects 🎉
            </div>
          )}
        </>
      )}

      {/* Add Project Modal */}
      <Modal
        isOpen={showForm}
        onClose={() => setShowForm(false)}
        title="Add New Project"
      >
        <ProjectForm
          onSubmit={handleCreate}
          onCancel={() => setShowForm(false)}
          loading={formLoading}
        />
      </Modal>

      {/* Edit Project Modal */}
      <Modal
        isOpen={!!editingProject}
        onClose={() => setEditingProject(null)}
        title="Edit Project"
      >
        <ProjectForm
          project={editingProject}
          onSubmit={handleUpdate}
          onCancel={() => setEditingProject(null)}
          loading={formLoading}
        />
      </Modal>
    </div>
  );
}
