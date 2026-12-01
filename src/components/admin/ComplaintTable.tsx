import React, { useState, useMemo, useEffect } from 'react';
import type { Complaint, ComplaintStatus } from '../../lib/supabase';
import { useComplaints } from '../../hooks/useComplaints';
import { useAuth } from '../../contexts/AuthContext';
import { ComplaintCard } from '../common/ComplaintCard';
import { ResolutionForm } from './ResolutionForm';
import { Search, X, Navigation, ChevronLeft, ChevronRight } from 'lucide-react';

const STATUS_FILTERS: { en: string; hi: string; value: ComplaintStatus | 'all' }[] = [
  { en: 'All', hi: 'सभी', value: 'all' },
  { en: 'Pending', hi: 'लंबित', value: 'pending' },
  { en: 'In Progress', hi: 'प्रगति में', value: 'in_progress' },
  { en: 'Resolved', hi: 'हल किए', value: 'resolved' },
  { en: 'Verified', hi: 'सत्यापित', value: 'verified' },
  { en: 'Rejected', hi: 'अस्वीकृत', value: 'rejected' },
];

interface ComplaintTableProps {
  departmentSlug?: string;
}

export const ComplaintTable: React.FC<ComplaintTableProps> = ({ departmentSlug }) => {
  const { language } = useAuth();
  const hi = language === 'hi';
  const t = (en: string, hiText: string) => (hi ? hiText : en);
  const { complaints, loading, refetch } = useComplaints(departmentSlug);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<ComplaintStatus | 'all'>('all');
  const [selected, setSelected] = useState<Complaint | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const PAGE_SIZE = 15;

  useEffect(() => {
    setCurrentPage(1);
  }, [search, statusFilter]);

  const stats = useMemo(() => {
    let pending = 0;
    let in_progress = 0;
    let resolved = 0;
    let verified = 0;
    for (let i = 0; i < complaints.length; i++) {
      const s = complaints[i].status;
      if (s === 'pending') pending++;
      else if (s === 'in_progress') in_progress++;
      else if (s === 'resolved') resolved++;
      else if (s === 'verified') verified++;
    }
    return {
      total: complaints.length,
      pending,
      in_progress,
      resolved,
      verified,
    };
  }, [complaints]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return complaints.filter((c) => {
      const matchesStatus = statusFilter === 'all' || c.status === statusFilter;
      if (!matchesStatus) return false;
      if (!q) return true;
      return (
        (c.ticket_number && c.ticket_number.toLowerCase().includes(q)) ||
        (c.description && c.description.toLowerCase().includes(q)) ||
        (c.citizen_name && c.citizen_name.toLowerCase().includes(q))
      );
    });
  }, [complaints, search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginatedComplaints = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, currentPage]);

  return (
    <div>
      <style>{`
        .complaint-stats-row {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
          gap: 12px;
          margin-bottom: 20px;
        }
        .complaint-stat-card {
          padding: 12px 14px;
        }
        .complaint-stat-val {
          font-size: 1.5rem;
        }
        .complaint-stat-lbl {
          font-size: 0.75rem;
          color: var(--gray-600);
          font-weight: 600;
          margin-top: 4px;
        }
        .complaint-filter-btn {
          padding: 6px 14px;
          font-size: 0.78rem;
        }
        .complaint-search-box {
          padding: 10px 12px 10px 38px;
          font-size: 0.88rem;
        }
        @media (max-width: 768px) {
          .complaint-stats-row {
            grid-template-columns: repeat(3, 1fr) !important;
            gap: 6px !important;
            margin-bottom: 10px !important;
          }
          .complaint-stat-card {
            padding: 6px 8px !important;
            border-radius: 8px !important;
          }
          .complaint-stat-val {
            font-size: 1.05rem !important;
          }
          .complaint-stat-lbl {
            font-size: 0.62rem !important;
            margin-top: 2px !important;
          }
          .complaint-filter-btn {
            padding: 4px 9px !important;
            font-size: 0.7rem !important;
          }
          .complaint-search-box {
            padding: 7px 10px 7px 32px !important;
            font-size: 0.78rem !important;
          }
        }
      `}</style>

      <div className="complaint-stats-row">
        {[
          { label: t('Total', 'कुल'), value: stats.total, color: 'var(--indigo-600)' },
          { label: t('Pending', 'लंबित'), value: stats.pending, color: 'var(--amber-500)' },
          { label: t('In Progress', 'प्रगति में'), value: stats.in_progress, color: 'var(--blue-600)' },
          { label: t('Resolved', 'हल किए'), value: stats.resolved, color: '#7c3aed' },
          { label: t('Verified', 'सत्यापित'), value: stats.verified, color: 'var(--green-600)' },
        ].map((s) => (
          <div
            key={s.label}
            className="card-hover complaint-stat-card"
            style={{
              background: 'var(--theme-component, #d9d9d9)',
              border: '1.5px solid var(--theme-component-border, #bfbfbf)',
              borderRadius: 'var(--radius-md)',
              textAlign: 'center',
              borderTop: `3px solid ${s.color}`,
              boxShadow: 'var(--shadow-sm)',
            }}
          >
            <div className="complaint-stat-val" style={{ fontWeight: 900, color: s.color, lineHeight: 1.1 }}>{s.value}</div>
            <div className="complaint-stat-lbl">
              {s.label}
            </div>
          </div>
        ))}
      </div>

      <div
        style={{
          display: 'flex',
          gap: 8,
          marginBottom: 12,
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ position: 'relative', flex: '1 1 200px', minWidth: 160 }}>
          <Search
            size={14}
            color="var(--gray-400)"
            style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }}
          />
          <input
            placeholder={t('Search ticket, name, location…', 'टिकट, नाम या स्थान खोजें…')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="complaint-search-box"
            style={{
              width: '100%',
              borderRadius: 'var(--radius-md)',
              border: '1.5px solid var(--theme-component-border, #bfbfbf)',
              outline: 'none',
              background: 'var(--theme-bg, #F6F1F1)',
              boxSizing: 'border-box',
            }}
          />
        </div>

        <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
          {STATUS_FILTERS.map((f) => {
            const isActive = statusFilter === f.value;
            return (
              <button
                key={f.value}
                onClick={() => setStatusFilter(f.value)}
                className="complaint-filter-btn"
                style={{
                  borderRadius: 'var(--radius-full)',
                  fontWeight: 700,
                  border: '1.5px solid',
                  borderColor: isActive ? 'var(--theme-primary, #146C94)' : 'var(--theme-component-border, #bfbfbf)',
                  background: isActive ? 'var(--theme-primary, #146C94)' : 'var(--theme-component, #d9d9d9)',
                  color: isActive ? '#fff' : 'var(--gray-700)',
                  cursor: 'pointer',
                  transition: 'var(--transition)',
                }}
              >
                {hi ? f.hi : f.en}
              </button>
            );
          })}
        </div>
      </div>

      <div className="complaint-table-container" style={{ display: 'flex', gap: 18, alignItems: 'flex-start' }}>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {loading && (
            <div style={{ padding: 40, textAlign: 'center', color: 'var(--gray-400)' }}>
              <p>{t('Loading complaints...', 'शिकायतें लोड हो रही हैं...')}</p>
            </div>
          )}
          {!loading && filtered.length === 0 && (
            <div
              style={{
                padding: '48px 24px',
                textAlign: 'center',
                background: '#fff',
                borderRadius: 'var(--radius-md)',
                border: '1.5px dashed var(--gray-200)',
              }}
            >
              <p style={{ margin: '0 0 8px' }}><span className="material-symbols-rounded" style={{ fontSize: 36, color: '#94a3b8' }}>folder_open</span></p>
              <p style={{ color: 'var(--gray-600)', fontWeight: 600, margin: 0 }}>
                {t('No matching complaints found', 'कोई मिलती-जुलती शिकायत नहीं मिली')}
              </p>
              <p style={{ color: 'var(--gray-400)', fontSize: '0.8rem', marginTop: 4 }}>
                {t('Try adjusting your search query or status filter', 'खोज शब्द या स्थिति फ़िल्टर बदलकर देखें')}
              </p>
            </div>
          )}
          {paginatedComplaints.map((c) => (
            <ComplaintCard key={c.id} complaint={c} compact onClick={() => setSelected(c)} />
          ))}

          {filtered.length > PAGE_SIZE && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '12px 16px',
                background: 'var(--theme-component, #d9d9d9)',
                borderRadius: 'var(--radius-md)',
                border: '1.5px solid var(--theme-component-border, #bfbfbf)',
                marginTop: 8,
              }}
            >
              <span style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--gray-600)' }}>
                {t(
                  `Showing ${(currentPage - 1) * PAGE_SIZE + 1}–${Math.min(currentPage * PAGE_SIZE, filtered.length)} of ${filtered.length} complaints`,
                  `${filtered.length} में से ${(currentPage - 1) * PAGE_SIZE + 1}–${Math.min(currentPage * PAGE_SIZE, filtered.length)} शिकायतें`,
                )}
              </span>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <button
                  disabled={currentPage === 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                    padding: '6px 12px',
                    borderRadius: 'var(--radius-sm, 6px)',
                    border: '1.5px solid var(--theme-component-border, #bfbfbf)',
                    background: currentPage === 1 ? 'rgba(0,0,0,0.05)' : '#fff',
                    color: currentPage === 1 ? 'var(--gray-400)' : 'var(--gray-800)',
                    cursor: currentPage === 1 ? 'not-allowed' : 'pointer',
                    fontSize: '0.8rem',
                    fontWeight: 700,
                  }}
                >
                  <ChevronLeft size={15} /> {t('Prev', 'पिछला')}
                </button>
                <span style={{ fontSize: '0.82rem', fontWeight: 700, padding: '0 6px' }}>
                  {currentPage} / {totalPages}
                </span>
                <button
                  disabled={currentPage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                    padding: '6px 12px',
                    borderRadius: 'var(--radius-sm, 6px)',
                    border: '1.5px solid var(--theme-component-border, #bfbfbf)',
                    background: currentPage >= totalPages ? 'rgba(0,0,0,0.05)' : '#fff',
                    color: currentPage >= totalPages ? 'var(--gray-400)' : 'var(--gray-800)',
                    cursor: currentPage >= totalPages ? 'not-allowed' : 'pointer',
                    fontSize: '0.8rem',
                    fontWeight: 700,
                  }}
                >
                  {t('Next', 'अगला')} <ChevronRight size={15} />
                </button>
              </div>
            </div>
          )}
        </div>

        {selected && (
          <div className="complaint-detail-pane">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <div>
                <span
                  style={{
                    fontSize: '0.72rem',
                    color: 'var(--gray-400)',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                  }}
                >
                  {t('Resolution Panel', 'निस्तारण पैनल')}
                </span>
                <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800 }}>#{selected.ticket_number}</h3>
              </div>
              <button
                onClick={() => setSelected(null)}
                style={{
                  border: 'none',
                  background: 'var(--gray-100)',
                  borderRadius: '50%',
                  width: 32,
                  height: 32,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                <X size={18} color="var(--gray-600)" />
              </button>
            </div>

            {selected.photo_url && (
              <img
                src={selected.photo_url}
                alt="Complaint"
                style={{
                  width: '100%',
                  borderRadius: 'var(--radius-sm)',
                  marginBottom: 12,
                  objectFit: 'cover',
                  maxHeight: 220,
                }}
              />
            )}

            <p style={{ fontSize: '0.9rem', color: 'var(--gray-800)', margin: '0 0 8px', lineHeight: 1.5 }}>
              {selected.description}
            </p>
            {selected.address && (
              <p style={{ fontSize: '0.82rem', color: 'var(--gray-500)', margin: '0 0 8px' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><span className="material-symbols-rounded" style={{ fontSize: 14 }}>location_on</span>{selected.address}</span>
              </p>
            )}
            {selected.citizen_name && (
              <p style={{ fontSize: '0.82rem', color: 'var(--gray-700)', margin: '0 0 12px' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><span className="material-symbols-rounded" style={{ fontSize: 14 }}>person</span>{selected.citizen_name}</span> {selected.citizen_phone && `· ${selected.citizen_phone}`}
              </p>
            )}

            {selected.latitude && selected.longitude && (
              <div
                style={{
                  background: 'var(--green-50)',
                  border: '1.5px solid var(--green-300)',
                  borderRadius: 'var(--radius-sm)',
                  padding: '12px 14px',
                  marginBottom: 16,
                  boxShadow: 'var(--shadow-sm)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <span style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--green-900)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><span className="material-symbols-rounded" style={{ fontSize: 14 }}>my_location</span>{t('Exact Location GPS', 'सटीक GPS स्थान')}</span>
                  </span>
                  <span style={{ fontSize: '0.75rem', fontFamily: 'monospace', fontWeight: 700, color: 'var(--green-800)' }}>
                    {selected.latitude.toFixed(6)}, {selected.longitude.toFixed(6)}
                  </span>
                </div>
                <a
                  href={`https://www.google.com/maps/dir/?api=1&destination=${selected.latitude},${selected.longitude}`}
                  target="_blank"
                  rel="noreferrer"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    width: '100%',
                    boxSizing: 'border-box',
                    padding: '10px 16px',
                    borderRadius: 'var(--radius-sm)',
                    background: 'linear-gradient(135deg, #15803d, #16a34a)',
                    color: '#fff',
                    fontWeight: 800,
                    fontSize: '0.88rem',
                    textDecoration: 'none',
                    boxShadow: '0 2px 8px rgba(22,163,74,0.3)',
                    transition: 'var(--transition)',
                  }}
                >
                  <Navigation size={16} /> {t('Get Directions (Google Maps)', 'दिशा-निर्देश प्राप्त करें (Google Maps)')}
                </a>
              </div>
            )}

            <ResolutionForm
              complaint={selected}
              onUpdate={() => {
                void refetch();
                setSelected(null);
              }}
            />
          </div>
        )}
      </div>

      <style>{`
        .complaint-detail-pane {
          width: 380px;
          flex-shrink: 0;
          background: #fff;
          border: 1.5px solid var(--gray-200);
          border-radius: var(--radius-md);
          padding: 18px 20px;
          position: sticky;
          top: 80px;
          max-height: calc(100vh - 120px);
          overflow-y: auto;
          box-shadow: var(--shadow-md);
        }

        @media (max-width: 900px) {
          .complaint-table-container {
            flex-direction: column !important;
          }
          .complaint-detail-pane {
            position: fixed !important;
            top: auto !important;
            bottom: 0 !important;
            left: 0 !important;
            right: 0 !important;
            width: 100% !important;
            max-height: 80vh !important;
            z-index: 1000 !important;
            border-radius: 20px 20px 0 0 !important;
            border-bottom: none !important;
            box-shadow: 0 -8px 30px rgba(0,0,0,0.25) !important;
          }
        }
      `}</style>
    </div>
  );
};
