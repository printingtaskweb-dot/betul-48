import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Building2, Server, ShieldAlert, RefreshCw, Plus, CheckCircle2, AlertTriangle,
  Clock, Activity, Database, Lock, Home as HomeIcon, User, LogOut, ShieldCheck,
  Edit3, Power, Play, RotateCcw,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { RoleGuard } from '../../components/auth/RoleGuard';

interface MunicipalityTenant {
  id: string;
  name: string;
  slug: string;
  state: string | null;
  district: string | null;
  is_active: boolean;
  tenant_status?: string;
  timezone?: string;
  logo_url?: string | null;
  created_at: string;
}

interface SupportAccessRequest {
  id: string;
  city_id: string;
  reason: string;
  status: string;
  duration_hours: number;
  expires_at: string | null;
  created_at: string;
}

interface SystemJobRow {
  id: string;
  job_type: string;
  status: 'pending' | 'processing' | 'completed' | 'failed' | string;
  retry_count: number;
  error_message: string | null;
  payload?: Record<string, unknown> | null;
  last_run_at?: string | null;
  created_at: string;
}

interface PlatformHealthStats {
  dbLatencyMs: number | null;
  totalComplaints: number;
  photoComplaints: number;
  pushDevices: number;
  pendingJobs: number;
}

type JobFilter = 'all' | 'failed' | 'pending' | 'completed';

function computeSupportExpiryIso(decision: 'approved' | 'revoked', durationHours: number): string {
  const nowMs = Date.now();
  const offsetMs = decision === 'approved' ? Math.max(1, durationHours || 12) * 3_600_000 : 0;
  return new Date(nowMs + offsetMs).toISOString();
}

const JOB_STATUS_STYLE: Record<string, { bg: string; color: string; en: string; hi: string }> = {
  pending: { bg: '#fef3c7', color: '#b45309', en: 'PENDING', hi: 'लंबित' },
  processing: { bg: '#dbeafe', color: '#1d4ed8', en: 'RUNNING', hi: 'प्रगति में' },
  completed: { bg: '#dcfce7', color: '#15803d', en: 'COMPLETED', hi: 'पूर्ण' },
  failed: { bg: '#fee2e2', color: '#b91c1c', en: 'FAILED', hi: 'विफल' },
};

const PlatformOwnerDashboardContent: React.FC = () => {
  const { user, profile, language, setLanguage, signOut } = useAuth();
  const hi = language === 'hi';
  const t = (en: string, hiText: string) => (hi ? hiText : en);
  const navigate = useNavigate();

  const [tenants, setTenants] = useState<MunicipalityTenant[]>([]);
  const [supportRequests, setSupportRequests] = useState<SupportAccessRequest[]>([]);
  const [recentJobs, setRecentJobs] = useState<SystemJobRow[]>([]);
  const [jobFilter, setJobFilter] = useState<JobFilter>('all');
  const [healthStats, setHealthStats] = useState<PlatformHealthStats>({
    dbLatencyMs: null,
    totalComplaints: 0,
    photoComplaints: 0,
    pushDevices: 0,
    pendingJobs: 0,
  });
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'tenants' | 'support' | 'health'>('tenants');

  const [showAddTenant, setShowAddTenant] = useState(false);
  const [newTenant, setNewTenant] = useState({
    name: '',
    slug: '',
    state: 'Madhya Pradesh',
    district: '',
    timezone: 'Asia/Kolkata',
    adminEmail: '',
  });
  const [editingTenantId, setEditingTenantId] = useState<string | null>(null);
  const [editTenantForm, setEditTenantForm] = useState({
    name: '',
    state: 'Madhya Pradesh',
    district: '',
    timezone: 'Asia/Kolkata',
  });
  const [busyActionId, setBusyActionId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    const t0 = performance.now();
    try {
      const [
        citiesRes,
        supportRes,
        jobsRes,
        totalComplaintsRes,
        photoComplaintsRes,
        tokensRes,
        pendingJobsRes,
      ] = await Promise.all([
        supabase.from('cities').select('*').order('created_at', { ascending: false }),
        supabase.from('platform_support_access_requests').select('*').order('created_at', { ascending: false }).limit(20),
        supabase.from('system_jobs').select('*').order('created_at', { ascending: false }).limit(30),
        supabase.from('complaints').select('id', { count: 'exact', head: true }),
        supabase.from('complaints').select('id', { count: 'exact', head: true }).not('photo_url', 'is', null),
        supabase.from('fcm_tokens').select('id', { count: 'exact', head: true }),
        supabase.from('system_jobs').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
      ]);

      const latencyMs = Math.max(1, Math.round(performance.now() - t0));
      if (citiesRes.data) setTenants(citiesRes.data as MunicipalityTenant[]);
      if (supportRes.data) setSupportRequests(supportRes.data as SupportAccessRequest[]);
      if (jobsRes.data) setRecentJobs(jobsRes.data as SystemJobRow[]);
      setHealthStats({
        dbLatencyMs: latencyMs,
        totalComplaints: totalComplaintsRes.count || 0,
        photoComplaints: photoComplaintsRes.count || 0,
        pushDevices: tokensRes.count || 0,
        pendingJobs: pendingJobsRes.count || 0,
      });
    } catch {
      // Fallback safely when optional diagnostic tables are absent
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const failedJobs = recentJobs.filter((j) => j.status === 'failed');
  const visibleJobs = recentJobs.filter((j) => jobFilter === 'all' || j.status === jobFilter);

  const handleCreateTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setMessage(null);
    try {
      const slug = newTenant.slug.trim().toLowerCase().replace(/[^a-z0-9-]/g, '-');
      const { error } = await supabase.from('cities').insert([
        {
          name: newTenant.name.trim(),
          slug,
          state: newTenant.state,
          district: newTenant.district.trim(),
          is_active: true,
        },
      ]);
      if (error) throw error;

      setMessage({
        type: 'success',
        text: t(
          `Municipality "${newTenant.name}" onboarded. Use Admin -> Register Staff to create officer accounts.`,
          `नगर पालिका "${newTenant.name}" जुड़ गई। अधिकारी खाते बनाने के लिए एडमिन -> स्टाफ पंजीकरण खोलें।`,
        ),
      });
      setShowAddTenant(false);
      setNewTenant({ name: '', slug: '', state: 'Madhya Pradesh', district: '', timezone: 'Asia/Kolkata', adminEmail: '' });
      void fetchData();
    } catch (err: unknown) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : t('Failed to create municipality', 'नगर पालिका बनाने में त्रुटि'),
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSaveTenantEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTenantId) return;
    setBusyActionId(editingTenantId);
    setMessage(null);
    try {
      const { error } = await supabase
        .from('cities')
        .update({
          name: editTenantForm.name.trim(),
          state: editTenantForm.state.trim() || null,
          district: editTenantForm.district.trim() || null,
          timezone: editTenantForm.timezone.trim() || 'Asia/Kolkata',
        })
        .eq('id', editingTenantId);
      if (error) throw error;
      setMessage({
        type: 'success',
        text: t(`Updated municipality "${editTenantForm.name}".`, `नगर पालिका "${editTenantForm.name}" अपडेट हो गई।`),
      });
      setEditingTenantId(null);
      await fetchData();
    } catch (err: unknown) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : t('Failed to update municipality', 'अपडेट विफल रहा'),
      });
    } finally {
      setBusyActionId(null);
    }
  };

  const handleToggleTenantActive = async (tenant: MunicipalityTenant) => {
    setBusyActionId(tenant.id);
    setMessage(null);
    try {
      const nextActive = !tenant.is_active;
      const { error } = await supabase
        .from('cities')
        .update({ is_active: nextActive })
        .eq('id', tenant.id);
      if (error) throw error;
      setMessage({
        type: 'success',
        text: nextActive
          ? t(`${tenant.name} is now active.`, `${tenant.name} अब सक्रिय है।`)
          : t(`${tenant.name} is now suspended.`, `${tenant.name} अब निलंबित है।`),
      });
      await fetchData();
    } catch (err: unknown) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : t('Failed to update status', 'स्थिति बदलने में त्रुटि'),
      });
    } finally {
      setBusyActionId(null);
    }
  };

  const handleSupportDecision = async (req: SupportAccessRequest, decision: 'approved' | 'revoked') => {
    setBusyActionId(req.id);
    setMessage(null);
    try {
      const expiresAt = computeSupportExpiryIso(decision, req.duration_hours);
      const { error } = await supabase
        .from('platform_support_access_requests')
        .update({ status: decision, expires_at: expiresAt })
        .eq('id', req.id);
      if (error) throw error;
      setMessage({
        type: 'success',
        text: decision === 'approved'
          ? t(`Support access approved for ${req.duration_hours || 12}h.`, `${req.duration_hours || 12} घंटे के लिए सहायता स्वीकृत।`)
          : t('Support access revoked.', 'सहायता एक्सेस निरस्त किया गया।'),
      });
      await fetchData();
    } catch (err: unknown) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : t('Failed to update support request', 'अनुरोध अपडेट विफल रहा'),
      });
    } finally {
      setBusyActionId(null);
    }
  };

  const handleRetryJob = async (jobId: string) => {
    setBusyActionId(jobId);
    setMessage(null);
    try {
      const { data: fnData, error: fnErr } = await supabase.functions.invoke('sla-worker', {
        body: { action: 'retry_job', job_id: jobId },
      });
      if (!fnErr && fnData?.success) {
        const done = fnData.jobs?.completed ?? 0;
        setMessage({
          type: 'success',
          text: t(`Retried & executed job (${done} completed).`, `जॉब पुनः चलाया गया (${done} पूर्ण)।`),
        });
      } else {
        const { error: rpcErr } = await supabase.rpc('retry_system_job', { p_job_id: jobId });
        if (rpcErr) {
          const { error: updErr } = await supabase
            .from('system_jobs')
            .update({ status: 'pending', error_message: null, updated_at: new Date().toISOString() })
            .eq('id', jobId);
          if (updErr) throw updErr;
        }
        setMessage({
          type: 'success',
          text: t('Job queued for execution.', 'जॉब कतार में पुनः डाला गया।'),
        });
      }
      await fetchData();
    } catch (err: unknown) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : t('Job retry failed', 'जॉब पुनः प्रयास विफल'),
      });
    } finally {
      setBusyActionId(null);
    }
  };

  const handleEnqueueSweepJob = async () => {
    setBusyActionId('enqueue-sweep');
    setMessage(null);
    try {
      const { error } = await supabase.from('system_jobs').insert([
        {
          job_type: 'sla_schedule_recompute',
          payload: { triggered_by: user?.id || 'platform_owner' },
          status: 'pending',
        },
      ]);
      if (error) throw error;
      setMessage({
        type: 'success',
        text: t('Queued SLA recompute job.', 'SLA पुनर्गणना जॉब कतार में जोड़ा गया।'),
      });
      await fetchData();
    } catch (err: unknown) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : t('Could not enqueue job', 'जॉब कतार में डालने में त्रुटि'),
      });
    } finally {
      setBusyActionId(null);
    }
  };

  const handleRunWorkerNow = async (action: 'full_sweep' | 'recompute_sla' = 'full_sweep') => {
    setBusyActionId(action);
    setMessage(null);
    try {
      const { data: fnData, error: fnErr } = await supabase.functions.invoke('sla-worker', {
        body: { action },
      });
      if (!fnErr && fnData?.success) {
        if (action === 'recompute_sla') {
          const recomputed = fnData.recompute?.recomputed ?? 0;
          const settled = fnData.recompute?.settled ?? 0;
          setMessage({
            type: 'success',
            text: t(
              `Paused SLA schedules recomputed (${recomputed} adjusted, ${settled} settled).`,
              `रुके SLA शेड्यूल पुनर्गणित (${recomputed} अद्यतन, ${settled} निस्तारित)।`,
            ),
          });
        } else {
          const esc = fnData.escalation?.escalated ?? 0;
          const done = fnData.jobs?.completed ?? 0;
          setMessage({
            type: 'success',
            text: t(
              `Worker completed: ${esc} complaint(s) escalated, ${done} queued job(s) processed.`,
              `वर्कर पूर्ण: ${esc} शिकायतें एस्केलेट हुईं, ${done} जॉब पूर्ण हुए।`,
            ),
          });
        }
      } else if (action === 'recompute_sla') {
        const { data: recData, error: recErr } = await supabase.rpc('recompute_paused_sla_schedules');
        if (recErr) throw recErr;
        const r = recData as { recomputed?: number; settled?: number } | null;
        setMessage({
          type: 'success',
          text: t(
            `SLA recompute RPC done (${r?.recomputed ?? 0} adjusted, ${r?.settled ?? 0} settled).`,
            `SLA पुनर्गणना RPC पूर्ण (${r?.recomputed ?? 0} अद्यतन, ${r?.settled ?? 0} निस्तारित)।`,
          ),
        });
      } else {
        const escRes = await supabase.rpc('escalate_overdue_complaints');
        if (escRes.error) throw escRes.error;
        const jobsRes = await supabase.rpc('process_pending_system_jobs', { p_limit: 50 });
        if (jobsRes.error) throw jobsRes.error;
        const esc = (escRes.data as { escalated?: number } | null)?.escalated ?? 0;
        const done = (jobsRes.data as { completed?: number } | null)?.completed ?? 0;
        setMessage({
          type: 'success',
          text: t(
            `Worker RPC sweep completed: ${esc} escalated, ${done} job(s) processed.`,
            `वर्कर RPC स्वीप पूर्ण: ${esc} एस्केलेट, ${done} जॉब निस्तारित।`,
          ),
        });
      }
      await fetchData();
    } catch (err: unknown) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : t('Worker execution failed', 'वर्कर निष्पादन विफल रहा'),
      });
    } finally {
      setBusyActionId(null);
    }
  };

  return (
    <div style={{ minHeight: '100vh', background: '#f8fafc', color: '#0f172a', fontFamily: 'system-ui, sans-serif' }}>
      <header style={{ background: '#1e293b', color: '#fff', padding: '16px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ background: '#4f46e5', padding: '8px 12px', borderRadius: 8, display: 'flex', alignItems: 'center' }}>
            <Server size={22} color="#fff" />
          </div>
          <div>
            <h1 style={{ fontSize: '1.25rem', fontWeight: 800, margin: 0, letterSpacing: '-0.02em' }}>
              {t('Platform Owner Command Center', 'प्लेटफ़ॉर्म स्वामी कमांड सेंटर')}
            </h1>
            <p style={{ margin: 0, fontSize: '0.8rem', color: '#94a3b8' }}>
              {t('Tenant Onboarding, Scoped Support & System Diagnostics', 'नगर पालिका प्रबंधन, सीमित सहायता और सिस्टम निगरानी')}
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.8rem', background: '#334155', padding: '4px 10px', borderRadius: 12, color: '#e2e8f0' }}>
            {profile?.email || user?.email} ({t('Platform Admin', 'प्लेटफ़ॉर्म एडमिन')})
          </span>
          <button
            type="button"
            onClick={() => setLanguage(language === 'en' ? 'hi' : 'en')}
            style={{ background: '#ffffff', color: '#1e293b', border: 'none', padding: '6px 10px', borderRadius: 6, cursor: 'pointer', fontSize: '0.78rem', fontWeight: 800 }}
          >
            {language === 'en' ? 'हिंदी' : 'EN'}
          </button>
          <button
            onClick={() => navigate('/admin/dashboard')}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5, background: '#4f46e5', color: '#fff', border: 'none', padding: '6px 12px', borderRadius: 6, cursor: 'pointer', fontSize: '0.8rem', fontWeight: 700 }}
          >
            <ShieldCheck size={14} /> {t('Admin Console', 'एडमिन कंसोल')}
          </button>
          <button
            onClick={() => navigate('/')}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5, background: '#334155', color: '#fff', border: 'none', padding: '6px 12px', borderRadius: 6, cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600 }}
          >
            <HomeIcon size={14} /> {t('Home', 'होम')}
          </button>
          <button
            onClick={() => navigate('/profile')}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5, background: '#334155', color: '#fff', border: 'none', padding: '6px 12px', borderRadius: 6, cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600 }}
          >
            <User size={14} /> {t('Profile', 'प्रोफ़ाइल')}
          </button>
          <button
            onClick={() => void fetchData()}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#475569', color: '#fff', border: 'none', padding: '6px 14px', borderRadius: 6, cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600 }}
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> {t('Refresh', 'रिफ्रेश')}
          </button>
          <button
            onClick={async () => { await signOut(); navigate('/'); }}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5, background: '#991b1b', color: '#fff', border: 'none', padding: '6px 12px', borderRadius: 6, cursor: 'pointer', fontSize: '0.8rem', fontWeight: 700 }}
          >
            <LogOut size={14} /> {t('Logout', 'लॉगआउट')}
          </button>
        </div>
      </header>

      <div style={{ background: '#fff', borderBottom: '1px solid #e2e8f0', padding: '0 24px', display: 'flex', gap: 24, overflowX: 'auto' }}>
        <button
          onClick={() => setActiveTab('tenants')}
          style={{
            padding: '14px 4px',
            border: 'none',
            background: 'none',
            fontSize: '0.9rem',
            fontWeight: 700,
            cursor: 'pointer',
            whiteSpace: 'nowrap',
            borderBottom: activeTab === 'tenants' ? '2.5px solid #4f46e5' : '2.5px solid transparent',
            color: activeTab === 'tenants' ? '#4f46e5' : '#64748b',
          }}
        >
          {t('Active Municipalities', 'सक्रिय नगर पालिकाएं')} ({tenants.length})
        </button>
        <button
          onClick={() => setActiveTab('support')}
          style={{
            padding: '14px 4px',
            border: 'none',
            background: 'none',
            fontSize: '0.9rem',
            fontWeight: 700,
            cursor: 'pointer',
            whiteSpace: 'nowrap',
            borderBottom: activeTab === 'support' ? '2.5px solid #4f46e5' : '2.5px solid transparent',
            color: activeTab === 'support' ? '#4f46e5' : '#64748b',
          }}
        >
          {t('Scoped Support Access', 'सीमित सहायता एक्सेस')}
        </button>
        <button
          onClick={() => setActiveTab('health')}
          style={{
            padding: '14px 4px',
            border: 'none',
            background: 'none',
            fontSize: '0.9rem',
            fontWeight: 700,
            cursor: 'pointer',
            whiteSpace: 'nowrap',
            borderBottom: activeTab === 'health' ? '2.5px solid #4f46e5' : '2.5px solid transparent',
            color: activeTab === 'health' ? '#4f46e5' : '#64748b',
          }}
        >
          {t('System Health & Job Queue', 'सिस्टम स्वास्थ्य और जॉब कतार')} ({failedJobs.length})
        </button>
      </div>

      <main style={{ maxWidth: 1200, margin: '24px auto', padding: '0 24px' }}>
        {message && (
          <div style={{
            padding: '12px 16px',
            borderRadius: 8,
            marginBottom: 20,
            background: message.type === 'success' ? '#dcfce7' : '#fee2e2',
            color: message.type === 'success' ? '#166534' : '#991b1b',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            fontWeight: 600,
          }}>
            {message.type === 'success' ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}
            {message.text}
          </div>
        )}

        {activeTab === 'tenants' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
              <div>
                <h2 style={{ fontSize: '1.15rem', fontWeight: 800, margin: '0 0 4px' }}>
                  {t('Onboarded Municipal Corporations', 'पंजीकृत नगर पालिका निगम')}
                </h2>
                <p style={{ margin: 0, fontSize: '0.85rem', color: '#64748b' }}>
                  {t('Multi-tenant organizations actively configured on the platform', 'प्लेटफ़ॉर्म पर सक्रिय रूप से कॉन्फ़िगर किए गए नगर निकाय')}
                </p>
              </div>
              <button
                onClick={() => setShowAddTenant(true)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  background: '#4f46e5',
                  color: '#fff',
                  border: 'none',
                  padding: '10px 18px',
                  borderRadius: 8,
                  fontWeight: 700,
                  fontSize: '0.9rem',
                  cursor: 'pointer',
                }}
              >
                <Plus size={18} /> {t('Onboard New Municipality', 'नई नगर पालिका जोड़ें')}
              </button>
            </div>

            {showAddTenant && (
              <div style={{ background: '#fff', border: '1px solid #cbd5e1', borderRadius: 12, padding: 24, marginBottom: 24, boxShadow: '0 4px 6px -1px rgba(0,0,0,0.05)' }}>
                <h3 style={{ margin: '0 0 16px', fontSize: '1rem', fontWeight: 700 }}>
                  {t('Onboard New Municipality (Tenant)', 'नई नगर पालिका (टेनेंट) जोड़ें')}
                </h3>
                <form onSubmit={handleCreateTenant} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: 4, color: '#475569' }}>
                      {t('Municipality Name *', 'नगर पालिका नाम *')}
                    </label>
                    <input
                      required
                      type="text"
                      placeholder={t('e.g. Nagar Palika Nigam Betul', 'जैसे नगर पालिका परिषद बैतूल')}
                      value={newTenant.name}
                      onChange={(e) => setNewTenant({ ...newTenant, name: e.target.value })}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: '0.9rem' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: 4, color: '#475569' }}>
                      {t('Tenant Slug / Domain *', 'टेनेंट स्लग / डोमेन *')}
                    </label>
                    <input
                      required
                      type="text"
                      placeholder="e.g. betul-mp"
                      value={newTenant.slug}
                      onChange={(e) => setNewTenant({ ...newTenant, slug: e.target.value })}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: '0.9rem' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: 4, color: '#475569' }}>
                      {t('District / Division', 'जिला / संभाग')}
                    </label>
                    <input
                      type="text"
                      placeholder={t('e.g. Betul', 'जैसे बैतूल')}
                      value={newTenant.district}
                      onChange={(e) => setNewTenant({ ...newTenant, district: e.target.value })}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: '0.9rem' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: 4, color: '#475569' }}>
                      {t('Admin Invitation Email', 'एडमिन आमंत्रण ईमेल')}
                    </label>
                    <input
                      type="email"
                      placeholder="admin@municipality.gov.in"
                      value={newTenant.adminEmail}
                      onChange={(e) => setNewTenant({ ...newTenant, adminEmail: e.target.value })}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: '0.9rem' }}
                    />
                  </div>
                  <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end', gap: 12, marginTop: 8 }}>
                    <button
                      type="button"
                      onClick={() => setShowAddTenant(false)}
                      style={{ padding: '8px 16px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer', fontWeight: 600 }}
                    >
                      {t('Cancel', 'रद्द करें')}
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmitting}
                      style={{ padding: '8px 20px', borderRadius: 6, border: 'none', background: '#4f46e5', color: '#fff', cursor: 'pointer', fontWeight: 700 }}
                    >
                      {isSubmitting ? t('Onboarding…', 'जोड़ रहे हैं…') : t('Confirm & Initialize Tenant', 'पुष्टि करें व शुरू करें')}
                    </button>
                  </div>
                </form>
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
              {tenants.map((tenant) => (
                <div key={tenant.id} style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 20, boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <Building2 size={24} color="#4f46e5" />
                      <div>
                        <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700 }}>{tenant.name}</h4>
                        <span style={{ fontSize: '0.75rem', color: '#64748b' }}>slug: {tenant.slug}</span>
                      </div>
                    </div>
                    <span style={{
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      padding: '3px 8px',
                      borderRadius: 12,
                      background: tenant.is_active ? '#dcfce7' : '#f1f5f9',
                      color: tenant.is_active ? '#15803d' : '#64748b',
                    }}>
                      {tenant.is_active ? t('ACTIVE', 'सक्रिय') : t('INACTIVE', 'निष्क्रिय')}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.8rem', color: '#475569', lineHeight: 1.6, marginBottom: 16 }}>
                    <div><b>{t('State / District', 'राज्य / जिला')}:</b> {tenant.state || 'N/A'}, {tenant.district || 'N/A'}</div>
                    <div><b>{t('Timezone', 'समय क्षेत्र')}:</b> {tenant.timezone || 'Asia/Kolkata (IST)'}</div>
                    <div><b>{t('Onboarded', 'पंजीकृत तिथि')}:</b> {new Date(tenant.created_at).toLocaleDateString(hi ? 'hi-IN' : 'en-IN')}</div>
                  </div>
                  {editingTenantId === tenant.id ? (
                    <form onSubmit={handleSaveTenantEdit} style={{ borderTop: '1px solid #f1f5f9', paddingTop: 12, display: 'grid', gap: 8 }}>
                      <input
                        required
                        type="text"
                        value={editTenantForm.name}
                        onChange={(e) => setEditTenantForm({ ...editTenantForm, name: e.target.value })}
                        placeholder={t('Municipality Name', 'नगर पालिका नाम')}
                        style={{ width: '100%', padding: '7px 10px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: '0.8rem', boxSizing: 'border-box' }}
                      />
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                        <input
                          type="text"
                          value={editTenantForm.state}
                          onChange={(e) => setEditTenantForm({ ...editTenantForm, state: e.target.value })}
                          placeholder={t('State', 'राज्य')}
                          style={{ width: '100%', padding: '7px 10px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: '0.8rem', boxSizing: 'border-box' }}
                        />
                        <input
                          type="text"
                          value={editTenantForm.district}
                          onChange={(e) => setEditTenantForm({ ...editTenantForm, district: e.target.value })}
                          placeholder={t('District', 'जिला')}
                          style={{ width: '100%', padding: '7px 10px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: '0.8rem', boxSizing: 'border-box' }}
                        />
                      </div>
                      <input
                        type="text"
                        value={editTenantForm.timezone}
                        onChange={(e) => setEditTenantForm({ ...editTenantForm, timezone: e.target.value })}
                        placeholder={t('Timezone', 'समय क्षेत्र')}
                        style={{ width: '100%', padding: '7px 10px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: '0.8rem', boxSizing: 'border-box' }}
                      />
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button
                          type="submit"
                          disabled={busyActionId === tenant.id}
                          style={{ flex: 1, background: '#4f46e5', color: '#fff', border: 'none', borderRadius: 6, padding: '7px 10px', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer' }}
                        >
                          {busyActionId === tenant.id ? t('Saving…', 'सहेज रहे हैं…') : t('Save', 'सहेजें')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingTenantId(null)}
                          style={{ background: '#fff', color: '#475569', border: '1px solid #cbd5e1', borderRadius: 6, padding: '7px 10px', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer' }}
                        >
                          {t('Cancel', 'रद्द करें')}
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div style={{ display: 'flex', gap: 8, borderTop: '1px solid #f1f5f9', paddingTop: 12, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingTenantId(tenant.id);
                          setEditTenantForm({
                            name: tenant.name,
                            state: tenant.state || 'Madhya Pradesh',
                            district: tenant.district || '',
                            timezone: tenant.timezone || 'Asia/Kolkata',
                          });
                        }}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 4,
                          background: '#ffffff',
                          border: '1px solid #cbd5e1',
                          borderRadius: 6,
                          padding: '6px 10px',
                          fontSize: '0.78rem',
                          fontWeight: 700,
                          color: '#0f172a',
                          cursor: 'pointer',
                        }}
                      >
                        <Edit3 size={12} /> {t('Edit', 'संपादित करें')}
                      </button>
                      <button
                        type="button"
                        disabled={busyActionId === tenant.id}
                        onClick={() => void handleToggleTenantActive(tenant)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 4,
                          background: tenant.is_active ? '#fef2f2' : '#f0fdf4',
                          border: tenant.is_active ? '1px solid #fecaca' : '1px solid #bbf7d0',
                          borderRadius: 6,
                          padding: '6px 10px',
                          fontSize: '0.78rem',
                          fontWeight: 700,
                          color: tenant.is_active ? '#b91c1c' : '#15803d',
                          cursor: busyActionId === tenant.id ? 'not-allowed' : 'pointer',
                        }}
                      >
                        <Power size={12} /> {tenant.is_active ? t('Suspend', 'निलंबित करें') : t('Activate', 'सक्रिय करें')}
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate('/municipal/dashboard')}
                        style={{
                          flex: 1,
                          textAlign: 'center',
                          background: '#f8fafc',
                          border: '1px solid #cbd5e1',
                          borderRadius: 6,
                          padding: '6px 12px',
                          fontSize: '0.78rem',
                          fontWeight: 700,
                          color: '#1e293b',
                          cursor: 'pointer',
                        }}
                      >
                        {t('Municipal View', 'नगर कंसोल खोलें')}
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'support' && (
          <div>
            <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 24, marginBottom: 24 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
                <Lock size={22} color="#4f46e5" />
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800 }}>
                    {t('Time-Limited Scoped Support Access', 'समय-सीमित सहायता एक्सेस')}
                  </h3>
                  <p style={{ margin: 0, fontSize: '0.85rem', color: '#64748b' }}>
                    {t(
                      'Platform Owners cannot access day-to-day municipal records without explicit approval from the Municipal Administrator.',
                      'नगर प्रशासक की स्पष्ट अनुमति के बिना प्लेटफ़ॉर्म स्वामी दैनिक रिकॉर्ड नहीं देख सकते।',
                    )}
                  </p>
                </div>
              </div>
              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, padding: 16, fontSize: '0.85rem', color: '#334155', lineHeight: 1.6 }}>
                <p style={{ margin: '0 0 8px', fontWeight: 700 }}>{t('Support Access Protocol:', 'सहायता एक्सेस नियम:')}</p>
                <ul style={{ margin: 0, paddingLeft: 20 }}>
                  <li>{t('All support sessions automatically expire after the granted window (e.g. 12h or 24h).', 'सभी सहायता सत्र निर्धारित समय (जैसे 12 या 24 घंटे) के बाद स्वतः समाप्त हो जाते हैं।')}</li>
                  <li>{t('Every query and view action during an authorized support session is logged in the tenant audit trail.', 'सत्र के दौरान प्रत्येक जांच और कार्रवाई ऑडिट लॉग में दर्ज होती है।')}</li>
                  <li>{t('Municipal Administrators hold the absolute right to revoke support access instantly.', 'नगर प्रशासक किसी भी समय सहायता एक्सेस तुरंत रद्द कर सकते हैं।')}</li>
                </ul>
              </div>
            </div>

            <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, overflow: 'hidden' }}>
              <div style={{ padding: '16px 20px', borderBottom: '1px solid #e2e8f0', fontWeight: 800, fontSize: '0.9rem' }}>
                {t('Active & Recent Support Access Requests', 'सक्रिय और हालिया सहायता अनुरोध')}
              </div>
              {supportRequests.length === 0 ? (
                <div style={{ padding: 32, textAlign: 'center', color: '#94a3b8', fontSize: '0.85rem' }}>
                  {t('No active support access requests at this time.', 'इस समय कोई सहायता एक्सेस अनुरोध नहीं है।')}
                </div>
              ) : (
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem', textAlign: 'left' }}>
                  <thead style={{ background: '#f8fafc', color: '#475569', fontSize: '0.75rem', textTransform: 'uppercase' }}>
                    <tr>
                      <th style={{ padding: '10px 16px' }}>{t('Municipality', 'नगर पालिका')}</th>
                      <th style={{ padding: '10px 16px' }}>{t('Reason', 'कारण')}</th>
                      <th style={{ padding: '10px 16px' }}>{t('Status', 'स्थिति')}</th>
                      <th style={{ padding: '10px 16px' }}>{t('Duration', 'अवधि')}</th>
                      <th style={{ padding: '10px 16px' }}>{t('Expires', 'समाप्ति')}</th>
                      <th style={{ padding: '10px 16px', textAlign: 'right' }}>{t('Actions', 'कार्रवाई')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {supportRequests.map((req) => (
                      <tr key={req.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '12px 16px', fontWeight: 600 }}>{req.city_id}</td>
                        <td style={{ padding: '12px 16px' }}>{req.reason}</td>
                        <td style={{ padding: '12px 16px' }}>
                          <span style={{ padding: '2px 8px', borderRadius: 12, fontSize: '0.75rem', fontWeight: 700, background: req.status === 'approved' ? '#dcfce7' : req.status === 'revoked' ? '#fee2e2' : '#fef3c7', color: req.status === 'approved' ? '#15803d' : req.status === 'revoked' ? '#b91c1c' : '#b45309' }}>
                            {req.status.toUpperCase()}
                          </span>
                        </td>
                        <td style={{ padding: '12px 16px' }}>{req.duration_hours} {t('hrs', 'घंटे')}</td>
                        <td style={{ padding: '12px 16px', color: '#64748b' }}>
                          {req.expires_at ? new Date(req.expires_at).toLocaleString(hi ? 'hi-IN' : 'en-IN') : '—'}
                        </td>
                        <td style={{ padding: '12px 16px', textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', gap: 6 }}>
                            {req.status !== 'approved' && (
                              <button
                                type="button"
                                disabled={busyActionId === req.id}
                                onClick={() => void handleSupportDecision(req, 'approved')}
                                style={{ background: '#15803d', color: '#fff', border: 'none', padding: '5px 10px', borderRadius: 6, fontSize: '0.74rem', fontWeight: 700, cursor: 'pointer' }}
                              >
                                {t('Approve', 'स्वीकृत')}
                              </button>
                            )}
                            {req.status !== 'revoked' && (
                              <button
                                type="button"
                                disabled={busyActionId === req.id}
                                onClick={() => void handleSupportDecision(req, 'revoked')}
                                style={{ background: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca', padding: '5px 10px', borderRadius: 6, fontSize: '0.74rem', fontWeight: 700, cursor: 'pointer' }}
                              >
                                {t('Revoke', 'निरस्त')}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}

        {activeTab === 'health' && (
          <div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16, marginBottom: 24 }}>
              <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 20 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#64748b' }}>
                    {t('SUPABASE LATENCY', 'सुपरबेस लेटेंसी')}
                  </span>
                  <Activity size={20} color="#10b981" />
                </div>
                <div style={{ fontSize: '1.5rem', fontWeight: 900, color: '#0f172a' }}>
                  {healthStats.dbLatencyMs != null ? `${healthStats.dbLatencyMs} ms` : '—'}
                </div>
                <span style={{ fontSize: '0.75rem', color: '#10b981' }}>
                  {tenants.filter((ten) => ten.is_active).length} {t('active municipalities · Live round-trip', 'सक्रिय नगर पालिकाएं · लाइव प्रतिक्रिया')}
                </span>
              </div>

              <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 20 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#64748b' }}>
                    {t('PENDING BACKGROUND JOBS', 'लंबित बैकग्राउंड जॉब')}
                  </span>
                  <Clock size={20} color="#6366f1" />
                </div>
                <div style={{ fontSize: '1.5rem', fontWeight: 900, color: '#0f172a' }}>
                  {healthStats.pendingJobs} {t(healthStats.pendingJobs === 1 ? 'job' : 'jobs', 'जॉब')}
                </div>
                <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                  {healthStats.pushDevices} {t(`registered push device${healthStats.pushDevices === 1 ? '' : 's'}`, 'पंजीकृत पुश डिवाइस')}
                </span>
              </div>

              <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 20 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#64748b' }}>
                    {t('EVIDENCE RECORDS', 'साक्ष्य फोटो रिकॉर्ड')}
                  </span>
                  <Database size={20} color="#f59e0b" />
                </div>
                <div style={{ fontSize: '1.5rem', fontWeight: 900, color: '#0f172a' }}>
                  {healthStats.photoComplaints} / {healthStats.totalComplaints}
                </div>
                <span style={{ fontSize: '0.75rem', color: '#0284c7' }}>
                  {t('Complaints with stored photo attachments', 'फ़ोटो प्रमाण सहित कुल शिकायतें')}
                </span>
              </div>

              <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 20 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#64748b' }}>
                    {t('FAILED JOBS', 'विफल जॉब')}
                  </span>
                  <ShieldAlert size={20} color={failedJobs.length > 0 ? '#ef4444' : '#10b981'} />
                </div>
                <div style={{ fontSize: '1.5rem', fontWeight: 900, color: failedJobs.length > 0 ? '#ef4444' : '#0f172a' }}>{failedJobs.length}</div>
                <span style={{ fontSize: '0.75rem', color: failedJobs.length > 0 ? '#ef4444' : '#10b981' }}>
                  {failedJobs.length > 0 ? t('Requires attention', 'सुधार आवश्यक') : t('No failed jobs', 'कोई विफल जॉब नहीं')}
                </span>
              </div>
            </div>

            <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, overflow: 'hidden' }}>
              <div style={{ padding: '16px 20px', borderBottom: '1px solid #e2e8f0', fontWeight: 800, fontSize: '0.9rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <span>{t('System Job Queue & Automated SLA Worker', 'सिस्टम जॉब कतार और स्वचालित SLA वर्कर')}</span>
                  <span style={{ display: 'block', fontSize: '0.73rem', color: '#64748b', fontWeight: 500 }}>
                    {t(
                      'Runs via pg_cron, GitHub sla-cron.yml, or on-demand via sla-worker Edge Function',
                      'pg_cron, GitHub sla-cron.yml, या ऑन-डिमांड sla-worker Edge Function द्वारा संचालित',
                    )}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    disabled={busyActionId === 'recompute_sla'}
                    onClick={() => void handleRunWorkerNow('recompute_sla')}
                    style={{
                      background: '#fff',
                      color: '#0f172a',
                      border: '1px solid #cbd5e1',
                      padding: '7px 12px',
                      borderRadius: 7,
                      fontSize: '0.76rem',
                      fontWeight: 700,
                      cursor: busyActionId === 'recompute_sla' ? 'wait' : 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <Clock size={13} />
                    {busyActionId === 'recompute_sla'
                      ? t('Recomputing…', 'पुनर्गणना…')
                      : t('Recompute Paused SLAs', 'रुके SLA पुनर्गणना करें')}
                  </button>
                  <button
                    type="button"
                    disabled={busyActionId === 'enqueue-sweep'}
                    onClick={() => void handleEnqueueSweepJob()}
                    style={{
                      background: '#f8fafc',
                      color: '#334155',
                      border: '1px solid #cbd5e1',
                      padding: '7px 12px',
                      borderRadius: 7,
                      fontSize: '0.76rem',
                      fontWeight: 700,
                      cursor: busyActionId === 'enqueue-sweep' ? 'wait' : 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <Plus size={13} /> {t('Queue Sweep Job', 'जांच जॉब जोड़ें')}
                  </button>
                  <button
                    type="button"
                    disabled={busyActionId === 'full_sweep'}
                    onClick={() => void handleRunWorkerNow('full_sweep')}
                    style={{
                      background: '#4f46e5',
                      color: '#fff',
                      border: 'none',
                      padding: '7px 12px',
                      borderRadius: 7,
                      fontSize: '0.76rem',
                      fontWeight: 700,
                      cursor: busyActionId === 'full_sweep' ? 'wait' : 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      opacity: busyActionId === 'full_sweep' ? 0.7 : 1,
                    }}
                  >
                    <Play size={13} />
                    {busyActionId === 'full_sweep'
                      ? t('Running Worker…', 'वर्कर चल रहा है…')
                      : t('Run SLA & Job Worker', 'SLA व जॉब वर्कर चलाएं')}
                  </button>
                </div>
              </div>

              <div style={{ padding: '10px 20px', borderBottom: '1px solid #f1f5f9', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {([
                  { key: 'all', en: 'All Jobs', hi: 'सभी जॉब' },
                  { key: 'failed', en: 'Failed', hi: 'विफल' },
                  { key: 'pending', en: 'Pending', hi: 'लंबित' },
                  { key: 'completed', en: 'Completed', hi: 'पूर्ण' },
                ] as { key: JobFilter; en: string; hi: string }[]).map((tabItem) => (
                  <button
                    key={tabItem.key}
                    type="button"
                    onClick={() => setJobFilter(tabItem.key)}
                    style={{
                      padding: '4px 12px',
                      borderRadius: 999,
                      border: '1px solid',
                      borderColor: jobFilter === tabItem.key ? '#4f46e5' : '#cbd5e1',
                      background: jobFilter === tabItem.key ? '#4f46e5' : '#fff',
                      color: jobFilter === tabItem.key ? '#fff' : '#475569',
                      fontSize: '0.74rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {t(tabItem.en, tabItem.hi)}
                  </button>
                ))}
              </div>

              {visibleJobs.length === 0 ? (
                <div style={{ padding: 40, textAlign: 'center', color: '#64748b' }}>
                  <CheckCircle2 size={36} color="#10b981" style={{ margin: '0 auto 12px' }} />
                  <p style={{ margin: 0, fontWeight: 700 }}>
                    {t('All platform background workers are healthy.', 'सभी प्लेटफ़ॉर्म बैकग्राउंड वर्कर सामान्य हैं।')}
                  </p>
                  <p style={{ margin: '4px 0 0', fontSize: '0.8rem', color: '#94a3b8' }}>
                    {t(
                      'Push notifications, SLA escalation timers, and geofencing monitors are running smoothly.',
                      'पुश सूचनाएं, SLA एस्केलेशन टाइमर और जियोफेंसिंग मॉनिटर सुचारू चल रहे हैं।',
                    )}
                  </p>
                </div>
              ) : (
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
                  <thead style={{ background: '#f8fafc', color: '#475569', fontSize: '0.75rem', textTransform: 'uppercase' }}>
                    <tr>
                      <th style={{ padding: '10px 16px', textAlign: 'left' }}>{t('Job Type', 'जॉब प्रकार')}</th>
                      <th style={{ padding: '10px 16px', textAlign: 'left' }}>{t('Status', 'स्थिति')}</th>
                      <th style={{ padding: '10px 16px', textAlign: 'left' }}>{t('Details / Error', 'विवरण / त्रुटि')}</th>
                      <th style={{ padding: '10px 16px', textAlign: 'center' }}>{t('Retries', 'प्रयास')}</th>
                      <th style={{ padding: '10px 16px', textAlign: 'right' }}>{t('Actions', 'कार्रवाई')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleJobs.map((job) => {
                      const st = JOB_STATUS_STYLE[job.status] || JOB_STATUS_STYLE.pending;
                      const payloadTicket = typeof job.payload?.ticket_number === 'string' ? `#${job.payload.ticket_number}` : '';
                      return (
                        <tr key={job.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                          <td style={{ padding: '12px 16px', fontWeight: 700 }}>
                            {job.job_type}
                            <div style={{ fontSize: '0.7rem', fontWeight: 500, color: '#94a3b8' }}>
                              {new Date(job.created_at).toLocaleString(hi ? 'hi-IN' : 'en-IN')}
                            </div>
                          </td>
                          <td style={{ padding: '12px 16px' }}>
                            <span style={{ padding: '2px 8px', borderRadius: 12, fontSize: '0.72rem', fontWeight: 700, background: st.bg, color: st.color }}>
                              {t(st.en, st.hi)}
                            </span>
                          </td>
                          <td style={{ padding: '12px 16px', color: job.status === 'failed' ? '#ef4444' : '#475569' }}>
                            {job.error_message || payloadTicket || t('Scheduled queue entry', 'निर्धारित कतार प्रविष्टि')}
                          </td>
                          <td style={{ padding: '12px 16px', textAlign: 'center' }}>{job.retry_count}</td>
                          <td style={{ padding: '12px 16px', textAlign: 'right' }}>
                            {(job.status === 'failed' || job.status === 'pending') && (
                              <button
                                type="button"
                                disabled={busyActionId === job.id}
                                onClick={() => void handleRetryJob(job.id)}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 5,
                                  background: '#4f46e5',
                                  color: '#fff',
                                  border: 'none',
                                  padding: '6px 12px',
                                  borderRadius: 6,
                                  fontSize: '0.75rem',
                                  fontWeight: 700,
                                  cursor: busyActionId === job.id ? 'wait' : 'pointer',
                                }}
                              >
                                <RotateCcw size={12} />
                                {job.status === 'failed' ? t('Retry & Run', 'पुनः चलाएं') : t('Run Now', 'अभी चलाएं')}
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export const PlatformOwnerDashboard: React.FC = () => (
  <RoleGuard
    allowedRoles={['platform_owner', 'super_admin']}
    allowAdminFlag={false}
    unauthenticatedRedirect="/admin"
    unauthorizedRedirect="/"
    loadingTitle="Platform Owner Console"
  >
    <PlatformOwnerDashboardContent />
  </RoleGuard>
);

export default PlatformOwnerDashboard;
