import React, { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Edit3,
  Plus,
  Power,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import type { Department } from '../../lib/supabase';
import { DepartmentServiceIcon } from '../common/DepartmentServiceIcon';

export interface EditableDepartment {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  icon?: string | null;
  color?: string | null;
  is_active?: boolean | null;
  is_custom?: boolean | null;
}

const COLOR_OPTIONS = [
  '#146C94',
  '#0284c7',
  '#059669',
  '#d97706',
  '#b91c1c',
  '#7c3aed',
  '#0f766e',
  '#475569',
];

const ICON_SUGGESTIONS = [
  { key: 'water', label: 'Water' },
  { key: 'roads', label: 'Roads' },
  { key: 'clean', label: 'Cleanliness' },
  { key: 'streetlight', label: 'Streetlight' },
  { key: 'green', label: 'Green City' },
  { key: 'rainwater', label: 'Rainwater' },
  { key: 'sewage', label: 'Sewage' },
  { key: 'electricity', label: 'Electricity' },
  { key: 'cnd', label: 'C&D Debris' },
  { key: 'noise', label: 'Noise' },
  { key: 'apartment', label: 'General' },
];

export async function toggleDepartmentActive(
  dept: EditableDepartment,
  nextActive: boolean
): Promise<{ error: string | null }> {
  const { error } = await supabase
    .from('departments')
    .update({ is_active: nextActive })
    .eq('id', dept.id);
  return { error: error ? error.message : null };
}

interface DepartmentFormModalProps {
  department?: EditableDepartment | null;
  onClose: () => void;
  onSaved: () => void;
}

export const DepartmentFormModal: React.FC<DepartmentFormModalProps> = ({
  department = null,
  onClose,
  onSaved,
}) => {
  const isEditing = Boolean(department?.id);
  const [name, setName] = useState(department?.name || '');
  const [slug, setSlug] = useState(department?.slug || '');
  const [slugTouched, setSlugTouched] = useState(Boolean(department?.slug));
  const [icon, setIcon] = useState(department?.icon || 'apartment');
  const [color, setColor] = useState(department?.color || '#146C94');
  const [description, setDescription] = useState(department?.description || '');
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const handleNameChange = (val: string) => {
    setName(val);
    if (!isEditing && !slugTouched) {
      const autoSlug = val
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      setSlug(autoSlug);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErr('Department name is required.');
      return;
    }
    const cleanSlug = (slug || name.toLowerCase())
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-|-$/g, '');

    if (!cleanSlug) {
      setErr('A valid lowercase slug is required (letters, numbers, hyphens).');
      return;
    }

    setSubmitting(true);
    setErr(null);
    try {
      if (isEditing && department) {
        const { error: updErr } = await supabase
          .from('departments')
          .update({
            name: name.trim(),
            slug: cleanSlug,
            icon: icon.trim() || 'apartment',
            color,
            description: description.trim() || null,
          })
          .eq('id', department.id);
        if (updErr) throw updErr;
      } else {
        const { error: insErr } = await supabase.from('departments').insert({
          name: name.trim(),
          slug: cleanSlug,
          icon: icon.trim() || 'apartment',
          color,
          description: description.trim() || null,
          is_active: true,
          is_custom: true,
        });
        if (insErr) throw insErr;
      }
      onSaved();
      onClose();
    } catch (error: any) {
      setErr(error?.message || 'Could not save department.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1200,
        background: 'rgba(15, 37, 49, 0.55)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 520,
          background: '#ffffff',
          borderRadius: 18,
          border: '1px solid #e2e8f0',
          boxShadow: '0 24px 60px rgba(15, 37, 49, 0.25)',
          overflow: 'hidden',
          maxHeight: '90vh',
          overflowY: 'auto',
        }}
      >
        <div
          style={{
            background: 'linear-gradient(135deg, #0E526F, #146C94)',
            padding: '16px 20px',
            color: '#fff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <DepartmentServiceIcon slugOrName={slug || icon || name} size={36} iconSize={18} />
            <div>
              <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 900 }}>
                {isEditing ? `Edit Department: ${department?.name}` : 'Create New Department'}
              </h3>
              <p style={{ margin: '2px 0 0', fontSize: '0.74rem', color: 'rgba(255,255,255,0.82)' }}>
                Configure municipal portfolio details, slug routing, and badge icon
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              width: 32,
              height: 32,
              borderRadius: '50%',
              border: 'none',
              background: 'rgba(255,255,255,0.18)',
              color: '#fff',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
            aria-label="Close modal"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
          {err && (
            <div
              role="alert"
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                background: '#fef2f2',
                border: '1px solid #fecaca',
                color: '#b91c1c',
                fontSize: '0.8rem',
                fontWeight: 700,
              }}
            >
              {err}
            </div>
          )}

          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#334155', marginBottom: 5 }}>
              Department Name *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => handleNameChange(e.target.value)}
              placeholder="e.g. Water Supply & Pipeline"
              style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: '10px 12px',
                borderRadius: 10,
                border: '1px solid #cbd5e1',
                fontSize: '0.88rem',
              }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#334155', marginBottom: 5 }}>
              System Slug (Routing ID) *
            </label>
            <input
              type="text"
              required
              value={slug}
              onChange={(e) => {
                setSlugTouched(true);
                setSlug(e.target.value);
              }}
              placeholder="e.g. water"
              style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: '10px 12px',
                borderRadius: 10,
                border: '1px solid #cbd5e1',
                fontSize: '0.86rem',
                fontFamily: 'monospace',
              }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#334155', marginBottom: 6 }}>
              Service Icon Preset
            </label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {ICON_SUGGESTIONS.map((item) => {
                const selected = icon === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setIcon(item.key)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '5px 9px',
                      borderRadius: 10,
                      border: selected ? '1.5px solid #146C94' : '1px solid #e2e8f0',
                      background: selected ? '#f0f7f9' : '#f8fafc',
                      color: '#0f2531',
                      fontSize: '0.74rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    <DepartmentServiceIcon slugOrName={item.key} size={22} iconSize={12} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#334155', marginBottom: 6 }}>
              Accent Color
            </label>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {COLOR_OPTIONS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  aria-label={`Color ${c}`}
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: '50%',
                    background: c,
                    border: color === c ? '3px solid #ffffff' : '1px solid rgba(0,0,0,0.1)',
                    boxShadow: color === c ? '0 0 0 2px #146C94' : 'none',
                    cursor: 'pointer',
                  }}
                />
              ))}
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#334155', marginBottom: 5 }}>
              Description
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief overview of complaints handled by this department"
              style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: '10px 12px',
                borderRadius: 10,
                border: '1px solid #cbd5e1',
                fontSize: '0.84rem',
                resize: 'vertical',
              }}
            />
          </div>

          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 4 }}>
            <button
              type="button"
              onClick={onClose}
              style={{
                padding: '9px 16px',
                borderRadius: 10,
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                color: '#475569',
                fontWeight: 700,
                fontSize: '0.84rem',
                cursor: 'pointer',
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              style={{
                padding: '9px 18px',
                borderRadius: 10,
                border: 'none',
                background: '#146C94',
                color: '#ffffff',
                fontWeight: 800,
                fontSize: '0.84rem',
                cursor: submitting ? 'not-allowed' : 'pointer',
                opacity: submitting ? 0.65 : 1,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <CheckCircle2 size={15} />
              <span>{submitting ? 'Saving…' : isEditing ? 'Save Changes' : 'Create Department'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface DepartmentManagerPanelProps {
  onChanged?: () => void;
}

export const DepartmentManagerPanel: React.FC<DepartmentManagerPanelProps> = ({ onChanged }) => {
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'disabled'>('all');
  const [query, setQuery] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingDept, setEditingDept] = useState<EditableDepartment | null>(null);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadDepartments = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('departments')
      .select('*')
      .order('name', { ascending: true });
    if (error) {
      setFeedback({ type: 'err', text: error.message });
    } else {
      setDepartments((data || []) as Department[]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadDepartments();
  }, [loadDepartments]);

  const handleToggleActive = async (dept: Department) => {
    const nextActive = dept.is_active === false;
    if (
      !nextActive &&
      !window.confirm(`Disable "${dept.name}"? Citizens will not see it on new complaint forms until re-enabled.`)
    ) {
      return;
    }
    setActionBusyId(dept.id);
    setFeedback(null);
    const { error } = await toggleDepartmentActive(dept, nextActive);
    setActionBusyId(null);
    if (error) {
      setFeedback({ type: 'err', text: error });
      return;
    }
    setFeedback({
      type: 'ok',
      text: nextActive ? `"${dept.name}" enabled.` : `"${dept.name}" disabled.`,
    });
    await loadDepartments();
    onChanged?.();
  };

  const activeCount = departments.filter((d) => d.is_active !== false).length;
  const disabledCount = departments.filter((d) => d.is_active === false).length;

  const filtered = departments.filter((d) => {
    const isActive = d.is_active !== false;
    if (statusFilter === 'active' && !isActive) return false;
    if (statusFilter === 'disabled' && isActive) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      d.name.toLowerCase().includes(q) ||
      d.slug.toLowerCase().includes(q) ||
      (d.description || '').toLowerCase().includes(q)
    );
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div
        style={{
          background: '#ffffff',
          border: '1px solid #e6e2d8',
          borderRadius: 16,
          padding: '16px 20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 12,
              background: '#f0f7f9',
              border: '1px solid #b7dae4',
              color: '#146C94',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Building2 size={20} />
          </div>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 900, color: '#0f2531' }}>
              Municipal Departments Registry
            </h3>
            <p style={{ margin: '2px 0 0', fontSize: '0.76rem', color: '#64748b' }}>
              {activeCount} active · {disabledCount} disabled — Create, edit, or toggle citizen-facing portfolios
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => void loadDepartments()}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '8px 12px',
              borderRadius: 10,
              border: '1px solid #e2e8f0',
              background: '#f8fafc',
              color: '#334155',
              fontSize: '0.78rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingDept(null);
              setModalOpen(true);
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '8px 14px',
              borderRadius: 10,
              border: 'none',
              background: '#146C94',
              color: '#ffffff',
              fontSize: '0.8rem',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            <Plus size={15} />
            <span>Add Department</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          style={{
            padding: '10px 14px',
            borderRadius: 10,
            border: feedback.type === 'ok' ? '1px solid #bbf7d0' : '1px solid #fecaca',
            background: feedback.type === 'ok' ? '#f0fdf4' : '#fef2f2',
            color: feedback.type === 'ok' ? '#166534' : '#b91c1c',
            fontSize: '0.82rem',
            fontWeight: 700,
          }}
        >
          {feedback.text}
        </div>
      )}

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <div style={{ flex: '1 1 240px', position: 'relative' }}>
          <Search size={15} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search department name, slug, or description…"
            style={{
              width: '100%',
              boxSizing: 'border-box',
              padding: '9px 12px 9px 34px',
              borderRadius: 10,
              border: '1px solid #e2e8f0',
              background: '#ffffff',
              fontSize: '0.84rem',
            }}
          />
        </div>

        <div style={{ display: 'flex', gap: 6 }}>
          {(['all', 'active', 'disabled'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              style={{
                padding: '7px 12px',
                borderRadius: 999,
                border: statusFilter === tab ? '1.5px solid #146C94' : '1px solid #e2e8f0',
                background: statusFilter === tab ? '#146C94' : '#ffffff',
                color: statusFilter === tab ? '#ffffff' : '#475569',
                fontSize: '0.76rem',
                fontWeight: 800,
                cursor: 'pointer',
                textTransform: 'capitalize',
              }}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 12 }}>
        {filtered.map((d) => {
          const isActive = d.is_active !== false;
          const busy = actionBusyId === d.id;
          return (
            <div
              key={d.id}
              style={{
                background: '#ffffff',
                border: isActive ? '1px solid #e6e2d8' : '1px dashed #cbd5e1',
                borderRadius: 14,
                padding: '14px 16px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: 10,
                opacity: isActive ? 1 : 0.78,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                  <DepartmentServiceIcon slugOrName={d.slug || d.icon || d.name} size={36} iconSize={18} />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 800, fontSize: '0.92rem', color: '#0f2531' }}>{d.name}</div>
                    <div style={{ fontSize: '0.72rem', fontFamily: 'monospace', color: '#64748b' }}>slug: {d.slug}</div>
                  </div>
                </div>
                <span
                  style={{
                    fontSize: '0.66rem',
                    fontWeight: 800,
                    padding: '2px 8px',
                    borderRadius: 999,
                    background: isActive ? '#dcfce7' : '#f1f5f9',
                    color: isActive ? '#166534' : '#64748b',
                    border: isActive ? '1px solid #bbf7d0' : '1px solid #cbd5e1',
                    textTransform: 'uppercase',
                  }}
                >
                  {isActive ? 'Active' : 'Disabled'}
                </span>
              </div>

              {d.description && (
                <p style={{ margin: 0, fontSize: '0.76rem', color: '#475569', lineHeight: 1.45 }}>
                  {d.description}
                </p>
              )}

              <div style={{ display: 'flex', gap: 8, paddingTop: 8, borderTop: '1px solid #f1f5f9' }}>
                <button
                  type="button"
                  onClick={() => {
                    setEditingDept(d);
                    setModalOpen(true);
                  }}
                  style={{
                    flex: 1,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 5,
                    padding: '6px 10px',
                    borderRadius: 8,
                    border: '1px solid #cbd5e1',
                    background: '#f8fafc',
                    color: '#0f2531',
                    fontSize: '0.74rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  <Edit3 size={13} />
                  <span>Edit</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleToggleActive(d)}
                  style={{
                    flex: 1,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 5,
                    padding: '6px 10px',
                    borderRadius: 8,
                    border: isActive ? '1px solid #fecaca' : '1px solid #bbf7d0',
                    background: isActive ? '#fef2f2' : '#f0fdf4',
                    color: isActive ? '#b91c1c' : '#166534',
                    fontSize: '0.74rem',
                    fontWeight: 800,
                    cursor: busy ? 'not-allowed' : 'pointer',
                    opacity: busy ? 0.6 : 1,
                  }}
                >
                  <Power size={13} />
                  <span>{isActive ? 'Disable' : 'Enable'}</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {!loading && filtered.length === 0 && (
        <div
          style={{
            padding: 32,
            textAlign: 'center',
            background: '#ffffff',
            borderRadius: 14,
            border: '1px solid #e2e8f0',
            color: '#64748b',
            fontSize: '0.84rem',
          }}
        >
          No departments match the current filter.
        </div>
      )}

      {modalOpen && (
        <DepartmentFormModal
          department={editingDept}
          onClose={() => {
            setModalOpen(false);
            setEditingDept(null);
          }}
          onSaved={() => {
            setFeedback({
              type: 'ok',
              text: editingDept ? 'Department updated.' : 'New department created.',
            });
            void loadDepartments();
            onChanged?.();
          }}
        />
      )}
    </div>
  );
};
