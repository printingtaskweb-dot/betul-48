import { GoogleIcon } from '../common/GoogleIcon';
import React, { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import { getTier, roleLabel } from '../../lib/hierarchy';
import { useAuth } from '../../contexts/AuthContext';
import {
  Search, Phone, Mail, MapPin, FileText, Copy, Check, X, Filter, RefreshCw,
} from 'lucide-react';

interface UserProfile {
  id: string;
  full_name: string | null;
  phone: string | null;
  email: string | null;
  role: string | null;
  staff_code: string | null;
  linked_department_id: string | null;
  ward_number: string | null;
  city_id: string | null;
  authority_role: string | null;
  hierarchy_code: string | null;
  is_admin: boolean | null;
  created_at: string | null;
  approval_status: string | null;
  department?: { id: string; name: string; icon: string } | null;
}

interface UserComplaint {
  id: string;
  ticket_number: string;
  description: string;
  status: string;
  created_at: string;
  address: string | null;
}

const BORDER = '1.5px solid var(--theme-component-border, #bfbfbf)';
const PRIMARY = 'var(--theme-primary, #146C94)';

const metricPill: React.CSSProperties = {
  background: 'var(--theme-bg, #F6F1F1)',
  border: '1px solid var(--theme-component-border, #bfbfbf)',
  padding: '4px 10px',
  borderRadius: 'var(--radius-full)',
  fontSize: '0.76rem',
  fontWeight: 800,
  color: PRIMARY,
};

const PAGE_SIZE = 100;

const ROLE_FILTERS: { key: string; en: string; hi: string }[] = [
  { key: 'all', en: 'All Users', hi: 'सभी उपयोगकर्ता' },
  { key: 'citizen', en: 'Citizens', hi: 'नागरिक' },
  { key: 'admin', en: 'Commissioners / Admin', hi: 'आयुक्त / एडमिन' },
  { key: 'deputy', en: 'Deputy Comm / Verifier', hi: 'उपायुक्त / सत्यापन अधिकारी' },
  { key: 'head', en: 'Dept Heads', hi: 'विभाग प्रमुख' },
  { key: 'control', en: 'Area Officers / Control', hi: 'क्षेत्र / कंट्रोल अधिकारी' },
  { key: 'supervisor', en: 'Supervisors', hi: 'पर्यवेक्षक' },
  { key: 'field', en: 'Field Employees', hi: 'मैदानी कर्मचारी' },
  { key: 'viewer', en: 'Viewers', hi: 'दर्शक' },
];

export const AdminUserDirectory: React.FC = () => {
  const { language } = useAuth();
  const hi = language === 'hi';
  const t = (en: string, hiText: string) => (hi ? hiText : en);

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [totalUserCount, setTotalUserCount] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [selectedUser, setSelectedUser] = useState<UserProfile | null>(null);
  const [userComplaints, setUserComplaints] = useState<UserComplaint[]>([]);
  const [loadingComplaints, setLoadingComplaints] = useState(false);

  const fetchUsers = async (offset = 0, append = false) => {
    if (append) setLoadingMore(true);
    else setLoading(true);
    try {
      const from = offset;
      const to = offset + PAGE_SIZE - 1;
      const { data, count, error } = await supabase
        .from('user_profiles')
        .select(`
          id, full_name, phone, email, role, staff_code, linked_department_id,
          ward_number, city_id, authority_role, hierarchy_code, is_admin,
          created_at, approval_status,
          department:linked_department_id(id, name, icon)
        `, { count: 'exact' })
        .order('created_at', { ascending: false })
        .range(from, to);

      if (error) {
        console.warn('Error fetching user profiles:', error.message);
        const { data: fallbackData } = await supabase
          .from('user_profiles')
          .select('*')
          .order('created_at', { ascending: false })
          .range(from, to);
        const rows = fallbackData || [];
        setUsers((prev) => (append ? [...prev, ...rows.filter((r) => !prev.some((p) => p.id === r.id))] : rows));
        setHasMore(rows.length === PAGE_SIZE);
      } else {
        const mapped = (data || []).map((u: any) => ({
          ...u,
          department: Array.isArray(u.department) ? u.department[0] : u.department,
        }));
        setUsers((prev) => (append ? [...prev, ...mapped.filter((r) => !prev.some((p) => p.id === r.id))] : mapped));
        if (typeof count === 'number') setTotalUserCount(count);
        setHasMore(mapped.length === PAGE_SIZE && (typeof count !== 'number' || offset + mapped.length < count));
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    void fetchUsers(0, false);
  }, []);

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const openUserComplaints = async (user: UserProfile) => {
    setSelectedUser(user);
    setLoadingComplaints(true);
    setUserComplaints([]);
    try {
      let query = supabase.from('complaints').select('id, ticket_number, description, status, created_at, address');
      if (user.phone) {
        query = query.or(`created_by.eq.${user.id},citizen_phone.eq.${user.phone}`);
      } else {
        query = query.eq('created_by', user.id);
      }
      const { data, error } = await query.order('created_at', { ascending: false }).limit(25);
      if (!error && data) setUserComplaints(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingComplaints(false);
    }
  };

  const filteredUsers = users.filter((u) => {
    const q = searchQuery.toLowerCase().trim();
    const matchesSearch =
      !q ||
      (u.full_name && u.full_name.toLowerCase().includes(q)) ||
      (u.phone && u.phone.includes(q)) ||
      (u.email && u.email.toLowerCase().includes(q)) ||
      (u.staff_code && u.staff_code.toLowerCase().includes(q)) ||
      (u.ward_number && u.ward_number.toLowerCase().includes(q));

    const isCitizen = !u.role || u.role === 'citizen';
    const tier = u.is_admin ? 0 : getTier(u.role, u.hierarchy_code, u.authority_role);

    const matchesRole =
      roleFilter === 'all' ||
      (roleFilter === 'citizen' && isCitizen) ||
      (roleFilter === 'admin' && !isCitizen && tier <= 0) ||
      (roleFilter === 'deputy' && !isCitizen && tier === 1) ||
      (roleFilter === 'head' && !isCitizen && tier === 2) ||
      (roleFilter === 'control' && !isCitizen && tier === 3) ||
      (roleFilter === 'supervisor' && !isCitizen && tier === 4) ||
      (roleFilter === 'field' && !isCitizen && tier === 5) ||
      (roleFilter === 'viewer' && !isCitizen && tier === 6);

    return matchesSearch && matchesRole;
  });

  const totalCount = totalUserCount ?? users.length;
  const staffCount = users.filter((u) => u.role && u.role !== 'citizen').length;
  const citizenCount = users.filter((u) => !u.role || u.role === 'citizen').length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{
        background: 'var(--theme-component, #d9d9d9)', borderRadius: 'var(--radius-lg)', padding: '16px 20px',
        border: BORDER, display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 16,
      }}>
        <div>
          <h2 style={{ margin: '0 0 4px', fontSize: '1.2rem', fontWeight: 900, color: 'var(--gray-900)' }}>
            {t('User & Staff Directory', 'उपयोगकर्ता और स्टाफ निर्देशिका')}
          </h2>
          <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--gray-600)' }}>
            {t(
              'Search citizens and officers by Name, Mobile, Email, Staff Code, or Ward.',
              'नाम, मोबाइल, ईमेल, स्टाफ आईडी या वार्ड से नागरिकों और अधिकारियों को खोजें।',
            )}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <span style={metricPill}>{t('Total', 'कुल')}: {totalCount}</span>
            <span style={metricPill}>{t('Staff', 'स्टाफ')}: {staffCount}</span>
            <span style={metricPill}>{t('Citizens', 'नागरिक')}: {citizenCount}</span>
          </div>
          <button
            onClick={() => void fetchUsers(0, false)}
            style={{
              background: 'var(--theme-bg, #F6F1F1)', border: BORDER, borderRadius: 'var(--radius-md)',
              padding: '8px 12px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6,
              fontSize: '0.8rem', fontWeight: 700,
            }}
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> {t('Refresh', 'रिफ्रेश')}
          </button>
        </div>
      </div>

      <div style={{
        background: 'var(--theme-component, #d9d9d9)', borderRadius: 'var(--radius-lg)', padding: '14px 16px',
        border: BORDER, display: 'flex', flexDirection: 'column', gap: 12,
      }}>
        <div style={{ position: 'relative', width: '100%' }}>
          <Search size={18} style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: 'var(--gray-500)' }} />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t(
              'Search by User Name, Mobile Number, Email, Staff ID, or Ward...',
              'नाम, मोबाइल नंबर, ईमेल, स्टाफ आईडी या वार्ड से खोजें...',
            )}
            style={{
              width: '100%', padding: '11px 16px 11px 42px', borderRadius: 'var(--radius-md)',
              border: BORDER, background: 'var(--theme-bg, #F6F1F1)', fontSize: '0.88rem',
              color: 'var(--gray-900)', outline: 'none', boxSizing: 'border-box',
            }}
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--gray-500)' }}
            >
              <X size={16} />
            </button>
          )}
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <span style={{ fontSize: '0.78rem', fontWeight: 800, color: 'var(--gray-600)', marginRight: 4 }}>
            <Filter size={13} style={{ display: 'inline', marginRight: 4 }} />
            {t('Role Filter:', 'भूमिका फ़िल्टर:')}
          </span>
          {ROLE_FILTERS.map((r) => (
            <button
              key={r.key}
              onClick={() => setRoleFilter(r.key)}
              style={{
                padding: '4px 12px', borderRadius: 'var(--radius-full)', border: '1px solid',
                borderColor: roleFilter === r.key ? PRIMARY : 'var(--theme-component-border, #bfbfbf)',
                background: roleFilter === r.key ? PRIMARY : 'var(--theme-bg, #F6F1F1)',
                color: roleFilter === r.key ? '#fff' : 'var(--gray-800)',
                fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer',
              }}
            >
              {hi ? r.hi : r.en}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="shimmer" style={{ height: 80, borderRadius: 'var(--radius-md)', background: 'var(--theme-component, #d9d9d9)' }} />
          ))}
        </div>
      ) : filteredUsers.length === 0 ? (
        <div style={{
          background: 'var(--theme-component, #d9d9d9)', borderRadius: 'var(--radius-lg)', padding: '36px 20px',
          textAlign: 'center', border: '1.5px dashed var(--theme-component-border, #bfbfbf)',
        }}>
          <h4 style={{ margin: '0 0 4px', fontWeight: 800, color: 'var(--gray-900)' }}>
            {t('No users found', 'कोई उपयोगकर्ता नहीं मिला')}
          </h4>
          <p style={{ margin: 0, color: 'var(--gray-600)', fontSize: '0.84rem' }}>
            {t(
              `No user matching "${searchQuery}" under the selected role filter.`,
              `चयनित फ़िल्टर में "${searchQuery}" से मेल खाता कोई उपयोगकर्ता नहीं है।`,
            )}
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {filteredUsers.map((u) => {
            const isStaff = !!u.role && u.role !== 'citizen';
            const tier = u.is_admin ? 0 : getTier(u.role, u.hierarchy_code, u.authority_role);
            const isHead = tier <= 1 && isStaff;

            return (
              <div
                key={u.id}
                style={{
                  background: 'var(--theme-component, #d9d9d9)', borderRadius: 'var(--radius-lg)', border: BORDER,
                  padding: '14px 18px', display: 'flex', flexWrap: 'wrap', alignItems: 'center',
                  justifyContent: 'space-between', gap: 14, boxShadow: 'var(--shadow-sm)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 260 }}>
                  <div style={{
                    width: 44, height: 44, borderRadius: '50%',
                    background: isHead ? 'linear-gradient(135deg, #146C94, #0E526F)' : isStaff ? 'var(--primary-gradient)' : 'var(--gray-400)',
                    color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: '1.1rem', fontWeight: 800, flexShrink: 0,
                  }}>
                    {u.full_name ? u.full_name[0].toUpperCase() : u.email ? u.email[0].toUpperCase() : 'U'}
                  </div>

                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span style={{ fontWeight: 800, fontSize: '0.96rem', color: 'var(--gray-900)' }}>
                        {u.full_name || t('Unnamed Citizen', 'बिना नाम नागरिक')}
                      </span>
                      <span style={{
                        background: isHead ? PRIMARY : isStaff ? 'rgba(102,0,51,0.15)' : 'var(--theme-bg, #F6F1F1)',
                        color: isHead ? '#fff' : PRIMARY,
                        border: '1px solid var(--theme-component-border, #bfbfbf)',
                        borderRadius: 'var(--radius-full)', padding: '1px 8px', fontSize: '0.7rem', fontWeight: 800,
                      }}>
                        {u.is_admin ? roleLabel('admin', language) : isStaff ? roleLabel(u.hierarchy_code || u.role, language) : t('Citizen', 'नागरिक')}
                      </span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 4, flexWrap: 'wrap' }}>
                      {u.phone && (
                        <a href={`tel:${u.phone}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '0.78rem', color: PRIMARY, textDecoration: 'none', fontWeight: 700 }}>
                          <Phone size={12} /> {u.phone}
                        </a>
                      )}
                      {u.email && (
                        <a href={`mailto:${u.email}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '0.78rem', color: 'var(--gray-700)', textDecoration: 'none' }}>
                          <Mail size={12} /> {u.email}
                        </a>
                      )}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                  {u.department && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: '0.78rem', fontWeight: 700, color: 'var(--gray-800)' }}>
                      <GoogleIcon name={u.department.icon} size={16} />
                      <span>{u.department.name}</span>
                    </div>
                  )}

                  {u.staff_code && (
                    <button
                      onClick={() => handleCopy(u.staff_code!, u.id)}
                      title={t('Click to copy Staff ID', 'स्टाफ आईडी कॉपी करें')}
                      style={{
                        background: 'var(--theme-bg, #F6F1F1)', border: '1px solid var(--theme-component-border, #bfbfbf)',
                        borderRadius: 'var(--radius-sm)', padding: '3px 8px', cursor: 'pointer',
                        display: 'flex', alignItems: 'center', gap: 5, fontSize: '0.74rem', fontWeight: 700, color: PRIMARY,
                      }}
                    >
                      <span>{t('ID', 'आईडी')}: {u.staff_code}</span>
                      {copiedId === u.id ? <Check size={12} /> : <Copy size={12} />}
                    </button>
                  )}

                  {u.ward_number && (
                    <span style={{ fontSize: '0.76rem', color: 'var(--gray-600)', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                      <MapPin size={12} /> {t('Ward', 'वार्ड')} {u.ward_number}
                    </span>
                  )}
                </div>

                <div>
                  <button
                    onClick={() => void openUserComplaints(u)}
                    style={{
                      background: 'var(--primary-gradient)', color: '#fff', border: 'none', borderRadius: 'var(--radius-sm)',
                      padding: '7px 12px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6,
                      fontSize: '0.78rem', fontWeight: 800, boxShadow: 'var(--shadow-sm)',
                    }}
                  >
                    <FileText size={13} /> {t('View Activity', 'गतिविधि देखें')}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {!loading && (hasMore || totalUserCount != null) && (
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10,
          marginTop: 14, padding: '10px 14px', borderRadius: 'var(--radius-md)',
          background: 'var(--theme-bg, #F6F1F1)', border: '1px solid var(--theme-component-border, #bfbfbf)',
        }}>
          <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--gray-700)' }}>
            {t(
              `Showing ${filteredUsers.length} filtered (${users.length} loaded${totalUserCount != null ? ` of ${totalUserCount}` : ''})`,
              `${filteredUsers.length} फ़िल्टर परिणाम (${users.length} लोड${totalUserCount != null ? ` / कुल ${totalUserCount}` : ''})`,
            )}
          </span>
          {hasMore && (
            <button
              onClick={() => void fetchUsers(users.length, true)}
              disabled={loadingMore}
              style={{
                background: 'var(--primary-gradient)', color: '#fff', border: 'none',
                borderRadius: 'var(--radius-sm)', padding: '7px 14px', cursor: loadingMore ? 'wait' : 'pointer',
                fontSize: '0.78rem', fontWeight: 800, opacity: loadingMore ? 0.7 : 1,
              }}
            >
              {loadingMore ? t('Loading more…', 'और लोड हो रहा है…') : t('Load Next 100 Users', 'अगले 100 उपयोगकर्ता लोड करें')}
            </button>
          )}
        </div>
      )}

      {selectedUser && (
        <div
          style={{
            position: 'fixed', inset: 0, zIndex: 1100, background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(3px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16,
          }}
          onClick={(e) => { if (e.target === e.currentTarget) setSelectedUser(null); }}
        >
          <div style={{
            background: 'var(--theme-component, #d9d9d9)', borderRadius: 'var(--radius-xl)',
            border: '2px solid var(--theme-component-border, #bfbfbf)', width: '100%', maxWidth: 580,
            maxHeight: '85vh', overflowY: 'auto', boxShadow: 'var(--shadow-xl)',
          }}>
            <div style={{
              background: 'var(--header-gradient, linear-gradient(135deg, #0E526F 0%, #146C94 50%, #0E526F 100%))',
              padding: '14px 20px', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800 }}>
                  {t('Activity:', 'गतिविधि:')} {selectedUser.full_name || selectedUser.email || t('User', 'उपयोगकर्ता')}
                </h3>
                <p style={{ margin: 0, fontSize: '0.74rem', color: 'rgba(255,255,255,0.8)' }}>
                  {t('Complaints filed or handled by this user', 'इस उपयोगकर्ता द्वारा दर्ज या निस्तारित शिकायतें')}
                </p>
              </div>
              <button
                onClick={() => setSelectedUser(null)}
                style={{ background: 'rgba(255,255,255,0.15)', border: 'none', borderRadius: 'var(--radius-sm)', color: '#fff', cursor: 'pointer', padding: 5 }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ padding: '16px 20px' }}>
              <div style={{
                background: 'var(--theme-bg, #F6F1F1)', borderRadius: 'var(--radius-md)',
                border: '1px solid var(--theme-component-border, #bfbfbf)', padding: '12px 14px', marginBottom: 16,
                display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: '0.78rem',
              }}>
                <div><b>{t('Phone', 'फोन')}:</b> {selectedUser.phone || 'N/A'}</div>
                <div><b>{t('Email', 'ईमेल')}:</b> {selectedUser.email || 'N/A'}</div>
                <div><b>{t('Role', 'भूमिका')}:</b> {selectedUser.is_admin ? roleLabel('admin', language) : selectedUser.role ? roleLabel(selectedUser.hierarchy_code || selectedUser.role, language) : t('Citizen', 'नागरिक')}</div>
                <div><b>{t('Staff Code', 'स्टाफ कोड')}:</b> {selectedUser.staff_code || 'N/A'}</div>
              </div>

              <h4 style={{ margin: '0 0 10px', fontSize: '0.9rem', fontWeight: 800, color: 'var(--gray-900)' }}>
                {t('Registered Complaints', 'पंजीकृत शिकायतें')} ({userComplaints.length})
              </h4>

              {loadingComplaints ? (
                <div style={{ textAlign: 'center', padding: 20, color: 'var(--gray-600)' }}>
                  {t('Loading complaints...', 'शिकायतें लोड हो रही हैं...')}
                </div>
              ) : userComplaints.length === 0 ? (
                <div style={{
                  background: 'var(--theme-bg, #F6F1F1)', borderRadius: 'var(--radius-md)', padding: '24px 16px',
                  textAlign: 'center', border: '1.5px dashed var(--theme-component-border, #bfbfbf)',
                }}>
                  <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--gray-600)' }}>
                    {t('No complaints recorded for this user yet.', 'इस उपयोगकर्ता की कोई शिकायत दर्ज नहीं है।')}
                  </p>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {userComplaints.map((c) => {
                    const done = c.status === 'resolved' || c.status === 'verified';
                    return (
                      <div
                        key={c.id}
                        style={{
                          background: 'var(--theme-bg, #F6F1F1)', borderRadius: 'var(--radius-md)',
                          border: '1px solid var(--theme-component-border, #bfbfbf)', padding: '10px 14px',
                          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10,
                        }}
                      >
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span style={{ fontWeight: 800, fontSize: '0.82rem', color: PRIMARY }}>#{c.ticket_number}</span>
                            <span style={{
                              background: c.status === 'pending' ? 'var(--status-pending-bg)' : done ? '#dcfce7' : '#dbeafe',
                              color: c.status === 'pending' ? 'var(--status-pending)' : done ? '#15803d' : '#146C94',
                              padding: '1px 6px', borderRadius: 4, fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase',
                            }}>
                              {c.status}
                            </span>
                          </div>
                          <p style={{ margin: '3px 0 0', fontSize: '0.78rem', color: 'var(--gray-700)', maxWidth: 360, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {c.description}
                          </p>
                        </div>
                        <span style={{ fontSize: '0.72rem', color: 'var(--gray-500)', whiteSpace: 'nowrap' }}>
                          {new Date(c.created_at).toLocaleDateString(hi ? 'hi-IN' : 'en-IN')}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminUserDirectory;
