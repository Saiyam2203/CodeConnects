import { parseSkills } from '../utils/helpers';
import { resolveMediaUrl } from '../utils/helpers';
import { safeHref } from '../utils/safeUrl';
import MarkdownContent from './MarkdownContent';
import { useState } from 'react';

export default function ProjectCard({ project, isOwner, onEdit, onDelete }) {
  const technologies = parseSkills(project.technologies);
  const [expanded, setExpanded] = useState(false);
  const needsTruncate = (project.description || '').length > 300;

  return (
    <div className="project-card" id={`project-${project.id}`}>
      {project.image_url && (
        <img
          className="project-image"
          src={resolveMediaUrl(project.image_url)}
          alt={project.title}
          loading="lazy"
          onError={(e) => { e.target.style.display = 'none'; }}
        />
      )}
      <div className="project-info">
        <h3 className="project-title">{project.title}</h3>
        {project.description && (
          <div className={`project-description ${expanded ? '' : 'clamped'}`}>
            <MarkdownContent content={expanded || !needsTruncate ? project.description : `${project.description.slice(0, 300).trim()}...`} />
            {needsTruncate && (
              <button className="link-blue project-more" onClick={() => setExpanded((v) => !v)}>
                {expanded ? 'Show less' : 'Show more'}
              </button>
            )}
          </div>
        )}
        {technologies.length > 0 && (
          <div className="project-tech">
            {technologies.map((tech, i) => (
              <span key={i} className="project-tech-tag">{tech}</span>
            ))}
          </div>
        )}
        <div className="project-links">
          {project.github_url && (
            <a href={safeHref(project.github_url)} target="_blank" rel="noopener noreferrer" className="btn btn-secondary btn-sm">
              🔗 GitHub
            </a>
          )}
          {project.live_url && (
            <a href={safeHref(project.live_url)} target="_blank" rel="noopener noreferrer" className="btn btn-secondary btn-sm">
              🌐 Live Demo
            </a>
          )}
          {isOwner && (
            <>
              <button className="btn btn-ghost btn-sm" onClick={() => onEdit?.(project)}>✏️ Edit</button>
              <button className="btn btn-ghost btn-sm" style={{ color: 'var(--error)' }} onClick={() => onDelete?.(project.id)}>🗑️</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
