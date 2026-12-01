import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useComplaints } from '../hooks/useComplaints';
import type { Complaint } from '../lib/supabase';
import { findWardForPoint, type Ward } from '../lib/wardTypes';
import { mergeWithOfficialBetulWards } from '../data/betulWardBoundaries';
import { InteractiveWardComplaintMap } from '../components/maps/InteractiveWardComplaintMap';
import { StatusBadge } from '../components/common/StatusBadge';
import { ComplaintStatusTimeline } from '../components/common/ComplaintStatusTimeline';
import { canResolveComplaint, getTier, type Viewer } from '../lib/hierarchy';
import { GoogleIcon } from '../components/common/GoogleIcon';
import { supabase } from '../lib/supabase';
import { stampResolutionPhoto } from '../lib/watermarkPhoto';
import { BottomNav } from '../components/BottomNav';
import { CivicHeader } from '../components/common/CivicHeader';
import {
  Search, CheckCircle2, XCircle, Compass,
  Navigation, Camera, X
} from 'lucide-react';

interface ResolutionData {
  id: string;
  admin_note: string;
  resolution_photo_url: string | null;
  resolved_by: string;
  resolved_at: string;
}

export const TrackComplaint: React.FC = () => {
  const [searchParams] = useSearchParams();
  const { user, language, profile, isAdmin } = useAuth();
  const { getComplaintByTicket } = useComplaints();
  const [ticket, setTicket] = useState(searchParams.get('ticket') || '');
  const [complaint, setComplaint] = useState<Complaint | null>(null);
  const [dbWards, setDbWards] = useState<Ward[]>([]);

  useEffect(() => {
    supabase
      .from('wards')
      .select('*')
      .eq('is_active', true)
      .order('ward_number', { ascending: true })
      .then(({ data }) => {
        if (data) setDbWards(data as Ward[]);
      });
  }, []);

  const effectiveWards = useMemo(
    () => mergeWithOfficialBetulWards(dbWards, true),
    [dbWards]
  );

  const trackedWard = useMemo(() => {
    if (!complaint) return null;
    const cWithWard = complaint as Complaint & { ward_id?: string | null };
    if (cWithWard.ward_id) {
      const byId = effectiveWards.find((w) => w.id === cWithWard.ward_id);
      if (byId) return byId;
    }
    if (complaint.latitude != null && complaint.longitude != null) {
      return findWardForPoint(complaint.latitude, complaint.longitude, effectiveWards);
    }
    return null;
  }, [complaint, effectiveWards]);
  const [resolution, setResolution] = useState<ResolutionData | null>(null);
  const [loading, setLoading] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verified, setVerified] = useState(false);
  const [reopenOpen, setReopenOpen] = useState(false);
  const [reopenReason, setReopenReason] = useState('');
  const [reopening, setReopening] = useState(false);

  // Department resolve modal states
  const [resolvingModal, setResolvingModal] = useState(false);
  const [resolveNote, setResolveNote] = useState('');
  const [resolveBy, setResolveBy] = useState('');
  const [resolvePhoto, setResolvePhoto] = useState<File | null>(null);
  const [resolvePreview, setResolvePreview] = useState<string | null>(null);
  const [submittingResolve, setSubmittingResolve] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchResolution = async (complaintId: string) => {
    try {
      const { data } = await supabase
        .from('resolutions')
        .select('*')
        .eq('complaint_id', complaintId)
        .order('resolved_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      setResolution(data);
    } catch {
      setResolution(null);
    }
  };

  const [recentTicketIds, setRecentTicketIds] = useState<string[]>([]);
  const getComplaintRef = useRef(getComplaintByTicket);
  useEffect(() => {
    getComplaintRef.current = getComplaintByTicket;
  }, [getComplaintByTicket]);

  useEffect(() => {
    let cancelled = false;
    supabase
      .from('complaints')
      .select('ticket_number')
      .not('ticket_number', 'is', null)
      .order('created_at', { ascending: false })
      .limit(3)
      .then(({ data }) => {
        if (!cancelled && data) {
          setRecentTicketIds(
            data
              .map((row: { ticket_number?: string | null }) => row.ticket_number)
              .filter((t): t is string => Boolean(t && t.trim()))
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSearch = useCallback(
    async (ticketOverride?: string) => {
      const lookup = (ticketOverride ?? ticket)
        .replace(/^#/, '')
        .trim()
        .toUpperCase();
      if (!lookup) return;
      setTicket(lookup);
      setLoading(true);
      setNotFound(false);
      setVerified(false);
      setComplaint(null);
      setResolution(null);
      const result = await getComplaintRef.current(lookup);
      if (result) {
        setComplaint(result);
        await fetchResolution(result.id);
      } else {
        setNotFound(true);
      }
      setLoading(false);
    },
    [ticket]
  );

  const urlTicketParam = searchParams.get('ticket');
  useEffect(() => {
    if (urlTicketParam && urlTicketParam.trim()) {
      void handleSearch(urlTicketParam);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlTicketParam]);

  const viewer: Viewer = useMemo(
    () => ({
      id: user?.id || '',
      role: profile?.role || null,
      linked_department_id: profile?.linked_department_id || null,
      hierarchy_code: profile?.hierarchy_code || null,
      authority_role: profile?.authority_role || null,
      is_admin: isAdmin,
    }),
    [user, profile, isAdmin]
  );

  const userTier = getTier(
    profile?.role,
    profile?.hierarchy_code,
    profile?.authority_role
  );
  const isStaffNonAdmin = Boolean(
    user &&
      !isAdmin &&
      (userTier <= 6 || (profile?.role && profile.role !== 'citizen'))
  );

  const canStaffResolve = Boolean(
    user && complaint && (isAdmin || canResolveComplaint(viewer, complaint))
  );

  const isReportingCitizen = useMemo(() => {
    if (!user || !complaint || isStaffNonAdmin) return false;
    const userPhone = (profile?.phone || '').replace(/\D/g, '').slice(-10);
    const compPhone = (complaint.citizen_phone || '').replace(/\D/g, '').slice(-10);
    const phoneMatches = Boolean(userPhone && compPhone && userPhone === compPhone);

    if (complaint.created_by) {
      return user.id === complaint.created_by || phoneMatches;
    }
    if (compPhone) {
      return phoneMatches;
    }
    // Legacy anonymous ticket with neither created_by nor citizen_phone
    return true;
  }, [user, complaint, profile?.phone, isStaffNonAdmin]);

  const applyVerificationOutcome = async (satisfied: boolean) => {
    if (!complaint) return;
    if (satisfied) {
      const closedAt = new Date().toISOString();
      const reopenUntil = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
      const { error: verErr } = await supabase
        .from('complaints')
        .update({ status: 'verified', closed_at: closedAt, reopen_eligible_until: reopenUntil })
        .eq('id', complaint.id);
      if (verErr && /closed_at|reopen_eligible_until/i.test(verErr.message || '')) {
        await supabase.from('complaints').update({ status: 'verified' }).eq('id', complaint.id);
      }
      setComplaint({ ...complaint, status: 'verified', closed_at: closedAt, reopen_eligible_until: reopenUntil });
    } else {
      const nextRework = (complaint.rework_count || 0) + 1;
      const { error: rejErr } = await supabase
        .from('complaints')
        .update({ status: 'in_progress', rework_count: nextRework })
        .eq('id', complaint.id);
      if (rejErr && /rework_count/i.test(rejErr.message || '')) {
        await supabase.from('complaints').update({ status: 'in_progress' }).eq('id', complaint.id);
      }
      setComplaint({ ...complaint, status: 'in_progress', rework_count: nextRework });
    }
  };

  const handleCitizenVerify = async (satisfied: boolean) => {
    if (!complaint) return;
    if (isStaffNonAdmin) {
      alert(
        language === 'hi'
          ? 'विभाग स्टाफ अपने स्वयं के कार्य को सत्यापित नहीं कर सकता। केवल शिकायतकर्ता नागरिक या एडमिन ही सत्यापन कर सकते हैं।'
          : 'Department staff cannot verify completed work. Only the complaint citizen or an administrator can verify.'
      );
      return;
    }
    if (!isReportingCitizen) return;
    setVerifying(true);

    await supabase.from('verifications').insert({
      complaint_id: complaint.id,
      verified_by: 'citizen',
      is_satisfied: satisfied,
      note: satisfied ? 'Citizen confirmed resolution' : 'Citizen rejected resolution',
    });

    await applyVerificationOutcome(satisfied);
    setVerified(true);
    setVerifying(false);
  };

  const handleAdminVerify = async (satisfied: boolean) => {
    if (!complaint || !isAdmin) return;
    setVerifying(true);

    await supabase.from('verifications').insert({
      complaint_id: complaint.id,
      verified_by: 'admin',
      is_satisfied: satisfied,
      note: satisfied ? 'Verified and closed by municipal administrator' : 'Admin rejected resolution',
    });

    await applyVerificationOutcome(satisfied);
    setVerified(true);
    setVerifying(false);
  };

  const handleReopenComplaint = async () => {
    if (!complaint || (!isReportingCitizen && !isAdmin)) return;
    const reason = reopenReason.trim();
    if (!reason) {
      alert(language === 'hi' ? 'कृपया पुनः खोलने का कारण लिखें' : 'Please enter a reason to reopen this complaint.');
      return;
    }
    setReopening(true);
    try {
      const nextRework = (complaint.rework_count || 0) + 1;
      const nowIso = new Date().toISOString();
      await supabase.from('verifications').insert({
        complaint_id: complaint.id,
        verified_by: isAdmin ? 'admin' : 'citizen',
        is_satisfied: false,
        note: `Reopened: ${reason}`,
      });
      const { error: reopenErr } = await supabase
        .from('complaints')
        .update({ status: 'in_progress', rework_count: nextRework, updated_at: nowIso })
        .eq('id', complaint.id);
      if (reopenErr && /rework_count/i.test(reopenErr.message || '')) {
        await supabase
          .from('complaints')
          .update({ status: 'in_progress', updated_at: nowIso })
          .eq('id', complaint.id);
      }
      setComplaint({ ...complaint, status: 'in_progress', rework_count: nextRework, updated_at: nowIso });
      setReopenOpen(false);
      setReopenReason('');
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to reopen complaint');
    } finally {
      setReopening(false);
    }
  };

  const handlePhotoSelect = (file: File) => {
    setResolvePhoto(file);
    const reader = new FileReader();
    reader.onload = (e) => setResolvePreview(e.target?.result as string);
    reader.readAsDataURL(file);
  };

  const handleSubmitResolve = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!complaint || !canStaffResolve) return;
    if (!resolveNote.trim()) {
      alert(language === 'hi' ? 'कृपया कार्य का विवरण दर्ज करें' : 'Please enter resolution notes');
      return;
    }

    setSubmittingResolve(true);
    try {
      let photoUrl: string | null = null;
      if (resolvePhoto) {
        const stamped = await stampResolutionPhoto(resolvePhoto, {
          fallbackLatitude: complaint.latitude,
          fallbackLongitude: complaint.longitude,
          address: complaint.address,
          departmentName: complaint.department?.name ?? null,
        });
        const ext = stamped.name.split('.').pop() || 'jpg';
        const path = `resolutions/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
        const { error: upErr } = await supabase.storage
          .from('complaint-photos')
          .upload(path, stamped);
        if (upErr) throw upErr;
        const { data: urlData } = supabase.storage
          .from('complaint-photos')
          .getPublicUrl(path);
        photoUrl = urlData.publicUrl;
      }

      const resolverName = resolveBy.trim() || user?.email || 'Department Field Officer';
      const { data: insertedRes, error: resErr } = await supabase
        .from('resolutions')
        .insert({
          complaint_id: complaint.id,
          admin_note: resolveNote.trim(),
          resolution_photo_url: photoUrl,
          resolved_by: resolverName,
        })
        .select()
        .single();
      if (resErr) throw resErr;

      await supabase
        .from('complaints')
        .update({ status: 'resolved', updated_at: new Date().toISOString() })
        .eq('id', complaint.id);

      setComplaint({ ...complaint, status: 'resolved' });
      setResolution(insertedRes);
      setResolvingModal(false);
      setResolveNote('');
      setResolvePhoto(null);
      setResolvePreview(null);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Resolution failed');
    } finally {
      setSubmittingResolve(false);
    }
  };

  return (
    <div className="min-h-screen bg-sand-50 text-civic-950 font-sans pb-28 lg:pb-12">
      <CivicHeader
        title={language === 'hi' ? 'शिकायत ट्रैक करें' : 'Track Complaint'}
        subtitle={language === 'hi' ? 'लाइव स्टेटस एवं निराकरण ट्रैकर' : 'Live Status & Resolution Tracker'}
        showBack
      />

      <div className="max-w-2xl mx-auto px-4 sm:px-6 pt-6 sm:pt-8 space-y-6">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-civic-50 border border-civic-100 text-civic-800 text-xs font-semibold mb-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            <span>{language === 'hi' ? 'लाइव स्टेटस ट्रैकर' : 'Live Status Tracker'}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-civic-950 tracking-tight">
            {language === 'hi' ? 'शिकायत की स्थिति जांचें' : 'Track Grievance Resolution'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            {language === 'hi'
              ? 'टिकट नंबर दर्ज करके फील्ड टीम, समाधान एवं लाइव स्टेटस देखें।'
              : 'Enter your ticket ID to monitor field team dispatch, SLA, and resolution proof.'}
          </p>
        </div>

        {/* Search Input Box */}
        <div className="bg-white rounded-2xl p-2 border border-sand-200 shadow-card flex items-center gap-2 focus-within:ring-4 focus-within:ring-civic-500/10">
          <input
            placeholder="e.g. BTL-2026-00020"
            value={ticket}
            onChange={(e) => setTicket(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void handleSearch()}
            className="flex-1 bg-transparent px-3 py-2 text-sm font-mono font-bold text-civic-950 uppercase placeholder-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => void handleSearch()}
            disabled={loading}
            className="px-5 py-2.5 rounded-xl bg-civic-700 hover:bg-civic-800 disabled:bg-slate-300 text-white font-bold text-xs sm:text-sm transition flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            <Search className="w-4 h-4" />
            <span>{loading ? '...' : language === 'hi' ? 'खोजें' : 'Search'}</span>
          </button>
        </div>

        {/* Live Recent Ticket IDs from Supabase */}
        {recentTicketIds.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
            <span className="font-medium">{language === 'hi' ? 'हालिया टिकट:' : 'Recent IDs:'}</span>
            {recentTicketIds.map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => void handleSearch(id)}
                className="px-2.5 py-1 rounded-md bg-white hover:bg-civic-50 text-civic-800 border border-sand-200 font-mono font-semibold transition cursor-pointer"
              >
                #{id}
              </button>
            ))}
          </div>
        )}

        {notFound && (
          <div className="bg-white rounded-3xl p-8 border border-dashed border-sand-200 text-center shadow-card space-y-2">
            <p className="text-slate-400 font-bold mb-1"><Search className="w-10 h-10 mx-auto text-slate-300" /></p>
            <p className="font-bold text-civic-950 text-base">
              {language === 'hi' ? 'कोई शिकायत नहीं मिली' : 'No complaint found'}
            </p>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              {language === 'hi'
                ? `टिकट नंबर '${ticket}' की पुनः जांच करें।`
                : `Please check the ticket number '${ticket}' and try again.`}
            </p>
          </div>
        )}

        {complaint && (
          <div className="bg-white rounded-3xl border border-sand-200 overflow-hidden shadow-card">
            {complaint.photo_url && (
              <img
                src={complaint.photo_url}
                alt="Complaint"
                style={{ width: '100%', height: 220, objectFit: 'cover' }}
              />
            )}
            {Array.isArray(complaint.photo_urls) &&
              complaint.photo_urls.filter((u) => u && u !== complaint.photo_url).length > 0 && (
                <div style={{ display: 'flex', gap: 8, padding: '8px 16px', background: '#f8fafc', borderBottom: '1px solid #e2e8f0', overflowX: 'auto' }}>
                  {complaint.photo_urls
                    .filter((u) => u && u !== complaint.photo_url)
                    .map((url, idx) => (
                      <a key={idx} href={url} target="_blank" rel="noreferrer" style={{ flexShrink: 0 }}>
                        <img
                          src={url}
                          alt={`Evidence ${idx + 2}`}
                          style={{ width: 72, height: 56, objectFit: 'cover', borderRadius: 8, border: '1px solid #cbd5e1' }}
                        />
                      </a>
                    ))}
                </div>
              )}
            <div style={{ padding: '20px clamp(16px, 2.5vw, 24px)' }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: 12,
                  flexWrap: 'wrap',
                  gap: 8,
                }}
              >
                <span
                  style={{
                    fontWeight: 900,
                    fontSize: '1.1rem',
                    color: 'var(--gray-900)',
                    fontFamily: 'monospace',
                  }}
                >
                  #{complaint.ticket_number}
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <StatusBadge status={complaint.status} />
                  {complaint.sla_paused && (
                    <span style={{ fontSize: '0.72rem', fontWeight: 800, padding: '2px 8px', borderRadius: 999, background: '#fef3c7', color: '#92400e', border: '1px solid #fde68a' }}>
                      {language === 'hi' ? 'SLA विराम' : 'SLA Paused'}
                    </span>
                  )}
                  {(complaint.rework_count || 0) > 0 && (
                    <span style={{ fontSize: '0.72rem', fontWeight: 800, padding: '2px 8px', borderRadius: 999, background: '#fee2e2', color: '#991b1b', border: '1px solid #fecaca' }}>
                      {language === 'hi' ? `पुनः कार्य ×${complaint.rework_count}` : `Rework ×${complaint.rework_count}`}
                    </span>
                  )}
                </div>
              </div>

              {complaint.department && (
                <p style={{ margin: '0 0 8px', fontSize: '0.88rem', color: 'var(--gray-600)', fontWeight: 600 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><GoogleIcon name={complaint.department.icon} size={16} /> {complaint.department.name} Department</span>
                </p>
              )}
              <p style={{ margin: '0 0 10px', fontSize: '0.92rem', color: 'var(--gray-800)', lineHeight: 1.5 }}>
                {complaint.description}
              </p>
              {complaint.address && (
                <p style={{ margin: '0 0 8px', fontSize: '0.82rem', color: 'var(--gray-500)' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><span className="material-symbols-rounded" style={{ fontSize: 14 }}>location_on</span>{complaint.address}</span>
                </p>
              )}

              {/* GPS Coordinates + Navigation */}
              {complaint.latitude && complaint.longitude && (
                <div
                  style={{
                    background: 'var(--green-50)',
                    border: '1.5px solid var(--green-300)',
                    borderRadius: 'var(--radius-md)',
                    padding: '12px 14px',
                    marginBottom: 12,
                  }}
                >
                  {/* Exact Coordinates Row */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                    <span style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--theme-primary, #146C94)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <span className="material-symbols-rounded" style={{ fontSize: 14 }}>my_location</span>
                        {language === 'hi' ? 'सटीक GPS स्थान' : 'Exact GPS Coordinates'}
                        {trackedWard && (
                          <span style={{ marginLeft: 6, background: '#146C94', color: '#fff', padding: '1px 7px', borderRadius: 999, fontSize: '0.68rem', textTransform: 'none' }}>
                            Ward {trackedWard.ward_number} · {trackedWard.name}
                          </span>
                        )}
                      </span>
                    </span>
                    <code style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--theme-primary, #146C94)', background: 'var(--theme-bg, #F6F1F1)', padding: '2px 8px', borderRadius: 4, border: '1px solid var(--theme-component-border, #bfbfbf)' }}>
                      {complaint.latitude.toFixed(6)}, {complaint.longitude.toFixed(6)}
                    </code>
                  </div>

                  {/* Interactive OpenStreetMap Ward & Complaint Pin Preview */}
                  <div style={{ marginBottom: 10 }}>
                    <InteractiveWardComplaintMap
                      wards={effectiveWards}
                      complaints={[]}
                      selectedWardId={trackedWard?.id || null}
                      focusPoint={{
                        lat: complaint.latitude,
                        lng: complaint.longitude,
                        label: `#${complaint.ticket_number}`,
                      }}
                      height={200}
                      language={language}
                      showLegend={false}
                      showComplaintPins={false}
                    />
                  </div>

                  {/* Navigation Action Buttons */}
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <a
                      href={`https://www.google.com/maps/dir/?api=1&destination=${complaint.latitude},${complaint.longitude}`}
                      target="_blank"
                      rel="noreferrer"
                      style={{
                        flex: 1,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 6,
                        padding: '10px 14px',
                        borderRadius: 'var(--radius-sm)',
                        background: 'var(--primary-gradient, linear-gradient(135deg, #146C94, #0E526F))',
                        color: '#fff',
                        fontWeight: 800,
                        fontSize: '0.85rem',
                        textDecoration: 'none',
                        boxShadow: '0 2px 8px rgba(102,0,51,0.3)',
                        minWidth: 160,
                      }}
                    >
                      <Navigation size={15} />
                      {language === 'hi' ? 'दिशा-निर्देश पाएं' : 'Get Directions'}
                    </a>
                    <a
                      href={`https://www.openstreetmap.org/?mlat=${complaint.latitude}&mlon=${complaint.longitude}#map=17/${complaint.latitude}/${complaint.longitude}`}
                      target="_blank"
                      rel="noreferrer"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '10px 14px',
                        borderRadius: 'var(--radius-sm)',
                        background: '#eff6ff',
                        color: '#146C94',
                        fontWeight: 700,
                        fontSize: '0.85rem',
                        textDecoration: 'none',
                        border: '1.5px solid #bfdbfe',
                      }}
                    >
                      <Compass size={15} />
                      OpenStreetMap
                    </a>
                    <a
                      href={`https://maps.google.com/?q=${complaint.latitude},${complaint.longitude}`}
                      target="_blank"
                      rel="noreferrer"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '10px 14px',
                        borderRadius: 'var(--radius-sm)',
                        background: 'var(--theme-component, #d9d9d9)',
                        color: 'var(--theme-primary, #146C94)',
                        fontWeight: 700,
                        fontSize: '0.85rem',
                        textDecoration: 'none',
                        border: '1.5px solid var(--theme-primary, #146C94)',
                      }}
                    >
                      <Compass size={15} />
                      {language === 'hi' ? 'मानचित्र पर देखें' : 'View on Map'}
                    </a>
                  </div>
                </div>
              )}

              <p style={{ margin: '0 0 0', fontSize: '0.75rem', color: 'var(--gray-400)' }}>
                {language === 'hi' ? 'शिकायत का समय:' : 'Submitted on:'}{' '}
                {new Date(complaint.created_at).toLocaleString('en-IN')}
              </p>

              {/* ── Department Action Banner (Visible only to authorized department/admin staff when pending / in_progress) ── */}
              {canStaffResolve && (complaint.status === 'pending' || complaint.status === 'in_progress') && (
                <div
                  style={{
                    marginTop: 16,
                    padding: '16px',
                    background: '#f0fdf4',
                    border: '2px dashed #16a34a',
                    borderRadius: 'var(--radius-md)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                    <div>
                      <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#15803d', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><span className="material-symbols-rounded" style={{ fontSize: 14 }}>corporate_fare</span>{language === 'hi' ? 'विभाग अधिकारी / कर्मचारी कार्यवाही' : 'Department Officer Action'}</span>
                      </span>
                      <h4 style={{ margin: '4px 0 2px', fontSize: '0.95rem', fontWeight: 800, color: '#166534' }}>
                        {language === 'hi' ? 'क्या आपने कार्य पूरा कर लिया है?' : 'Have you completed this work on-site?'}
                      </h4>
                      <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--gray-600)' }}>
                        {language === 'hi'
                          ? 'कार्य समाप्ति का फोटो अपलोड करके शिकायत का निराकरण करें ताकि नागरिक सत्यापन कर सके।'
                          : 'Upload work-done photo to resolve this complaint so the citizen can cross-check & verify.'}
                      </p>
                    </div>
                    <button
                      onClick={() => setResolvingModal(true)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 7,
                        padding: '10px 18px',
                        borderRadius: 'var(--radius-sm)',
                        background: 'linear-gradient(135deg, #15803d, #16a34a)',
                        color: '#fff',
                        fontWeight: 800,
                        fontSize: '0.88rem',
                        border: 'none',
                        cursor: 'pointer',
                        boxShadow: '0 2px 8px rgba(22,163,74,0.3)',
                      }}
                    >
                      <Camera size={16} />
                      {language === 'hi' ? 'काम पूरा — फोटो अपलोड करें' : 'Resolve & Upload Work Photo'}
                    </button>
                  </div>
                </div>
              )}

              {/* ── Work-Done Cross-Check Proof Section (When resolution exists) ── */}
              {resolution && (
                <div
                  style={{
                    marginTop: 20,
                    padding: '18px',
                    background: 'var(--theme-component, #d9d9d9)',
                    border: '2px solid var(--theme-component-border, #bfbfbf)',
                    borderRadius: 'var(--radius-md)',
                    boxShadow: 'var(--shadow-sm)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14, flexWrap: 'wrap', gap: 6 }}>
                    <span style={{ fontSize: '0.8rem', fontWeight: 800, color: '#15803d', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><span className="material-symbols-rounded" style={{ fontSize: 15 }}>photo_camera</span>{language === 'hi' ? 'विभाग द्वारा कार्य सत्यापन एवं प्रमाण' : 'Department Work Verification Proof'}</span>
                    </span>
                    <span style={{ fontSize: '0.75rem', color: 'var(--gray-400)' }}>
                      {new Date(resolution.resolved_at).toLocaleString('en-IN')}
                    </span>
                  </div>

                  {/* Side-by-side or stacked Before/After Comparison */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 14, marginBottom: 14 }}>
                    {complaint.photo_url && (
                      <div>
                        <p style={{ margin: '0 0 6px', fontSize: '0.75rem', fontWeight: 700, color: 'var(--gray-600)', textTransform: 'uppercase' }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><span style={{ width: 8, height: 8, borderRadius: '50%', background: '#dc2626', display: 'inline-block' }}></span>{language === 'hi' ? 'शिकायत के समय की फोटो (Before)' : 'Complaint Photo (Before)'}</span>
                        </p>
                        <a href={complaint.photo_url} target="_blank" rel="noreferrer">
                          <img
                            src={complaint.photo_url}
                            alt="Before"
                            style={{ width: '100%', maxHeight: 180, objectFit: 'cover', borderRadius: 'var(--radius-sm)', border: '1.5px solid var(--gray-200)' }}
                          />
                        </a>
                      </div>
                    )}

                    {resolution.resolution_photo_url ? (
                      <div>
                        <p style={{ margin: '0 0 6px', fontSize: '0.75rem', fontWeight: 700, color: '#15803d', textTransform: 'uppercase' }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><span style={{ width: 8, height: 8, borderRadius: '50%', background: '#16a34a', display: 'inline-block' }}></span>{language === 'hi' ? 'कार्य समाप्ति का फोटो (After / Done)' : 'Work Done Photo (After)'}</span>
                        </p>
                        <a href={resolution.resolution_photo_url} target="_blank" rel="noreferrer">
                          <img
                            src={resolution.resolution_photo_url}
                            alt="After"
                            style={{ width: '100%', maxHeight: 180, objectFit: 'cover', borderRadius: 'var(--radius-sm)', border: '2px solid #86efac' }}
                          />
                        </a>
                      </div>
                    ) : (
                      <div style={{ background: 'var(--gray-50)', borderRadius: 'var(--radius-sm)', padding: 16, display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1.5px dashed var(--gray-200)' }}>
                        <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--gray-400)' }}>
                          {language === 'hi' ? 'कार्य का फोटो संलग्न नहीं' : 'No completion photo attached'}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Resolution note */}
                  <div style={{ padding: '12px 14px', background: '#f0fdf4', borderRadius: 'var(--radius-sm)', border: '1px solid #bbf7d0' }}>
                    <p style={{ margin: '0 0 4px', fontSize: '0.75rem', fontWeight: 800, color: '#15803d' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><span className="material-symbols-rounded" style={{ fontSize: 14 }}>edit_note</span>{language === 'hi' ? 'निराकरण टिप्पणी:' : 'Resolution Note:'}</span>
                    </p>
                    <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--gray-800)', lineHeight: 1.5 }}>
                      {resolution.admin_note}
                    </p>
                    {resolution.resolved_by && (
                      <p style={{ margin: '6px 0 0', fontSize: '0.75rem', color: 'var(--gray-500)' }}>
                        {language === 'hi' ? 'समाधानकर्ता:' : 'Resolved by:'} <strong>{resolution.resolved_by}</strong>
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* Status Timeline */}
              <div style={{ marginTop: 20 }}>
                <ComplaintStatusTimeline
                  status={complaint.status}
                  createdAt={complaint.created_at}
                  updatedAt={complaint.updated_at}
                  assignedAt={complaint.assigned_at}
                  resolvedAt={resolution?.resolved_at}
                  resolutionNote={resolution?.admin_note}
                  language={language}
                />
              </div>

              {/* Verification Panel – when status is 'resolved' */}
              {complaint.status === 'resolved' && !verified && (
                <div>
                  {/* Case 1: Department / Municipal Staff is viewing (non-admin) */}
                  {isStaffNonAdmin ? (
                    <div
                      style={{
                        marginTop: 20,
                        padding: '16px 18px',
                        background: '#fef3c7',
                        border: '1.5px solid #f59e0b',
                        borderRadius: 'var(--radius-md)',
                      }}
                    >
                      <p style={{ margin: 0, fontWeight: 800, fontSize: '0.88rem', color: '#92400e' }}>
                        <GoogleIcon name="hourglass_top" size={15} style={{ verticalAlign: 'middle', marginRight: 4 }} />{language === 'hi' ? 'सत्यापन केवल नागरिक या एडमिन द्वारा मान्य' : 'Verification Only by Citizen or Admin'}
                      </p>
                      <p style={{ margin: '6px 0 0', fontSize: '0.8rem', color: '#78350f', lineHeight: 1.5 }}>
                        {language === 'hi'
                          ? 'विभाग ने कार्य समाधान प्रस्तुत कर दिया है। पारदर्दर्शिता हेतु विभाग स्वयं अपने कार्य को सत्यापित नहीं कर सकता। सत्यापन केवल शिकायतकर्ता नागरिक या नगर निगम एडमिन द्वारा ही किया जाएगा।'
                          : 'Department has submitted work resolution proof. For fairness, department staff cannot self-verify. Verification must be performed by the complaint citizen or an administrator.'}
                      </p>
                    </div>
                  ) : isAdmin ? (
                    /* Case 2: Municipal Admin is viewing */
                    <div
                      style={{
                        marginTop: 20,
                        padding: '16px 18px',
                        background: 'var(--theme-component, #d9d9d9)',
                        border: '2px solid var(--theme-primary, #146C94)',
                        borderRadius: 'var(--radius-md)',
                      }}
                    >
                      <p style={{ margin: '0 0 4px', fontSize: '0.72rem', fontWeight: 800, color: 'var(--theme-primary, #146C94)', textTransform: 'uppercase' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><span className="material-symbols-rounded" style={{ fontSize: 14 }}>admin_panel_settings</span>{language === 'hi' ? 'नगर निगम एडमिन सत्यापन' : 'Municipal Admin Verification'}</span>
                      </p>
                      <p style={{ margin: '0 0 12px', fontSize: '0.9rem', fontWeight: 700, color: 'var(--gray-900)' }}>
                        {language === 'hi'
                          ? 'विभाग द्वारा कार्य समाप्ति का फोटो उपलब्ध है। क्या आप एडमिन के रूप में इसे सत्यापित और बंद करना चाहते हैं?'
                          : 'Work-done proof has been provided. Do you approve and mark this verified as Administrator?'}
                      </p>
                      <div style={{ display: 'flex', gap: 10 }}>
                        <button
                          onClick={() => handleAdminVerify(true)}
                          disabled={verifying}
                          style={{
                            flex: 1,
                            padding: '11px 0',
                            borderRadius: 'var(--radius-sm)',
                            border: 'none',
                            background: 'var(--theme-primary, #146C94)',
                            color: '#fff',
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 6,
                            fontSize: '0.85rem',
                          }}
                        >
                          <CheckCircle2 size={16} /> {language === 'hi' ? 'एडमिन सत्यापन करें' : 'Admin Verify & Close'}
                        </button>
                        <button
                          onClick={() => handleAdminVerify(false)}
                          disabled={verifying}
                          style={{
                            flex: 1,
                            padding: '11px 0',
                            borderRadius: 'var(--radius-sm)',
                            border: '1.5px solid #dc2626',
                            background: 'var(--theme-component, #d9d9d9)',
                            color: '#dc2626',
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 6,
                            fontSize: '0.85rem',
                          }}
                        >
                          <XCircle size={16} /> {language === 'hi' ? 'अस्वीकार करें' : 'Reject Resolution'}
                        </button>
                      </div>
                    </div>
                  ) : isReportingCitizen ? (
                    /* Case 3: Complaint Citizen / Owner is viewing */
                    <div
                      style={{
                        marginTop: 20,
                        padding: '16px 18px',
                        background: 'var(--theme-component, #d9d9d9)',
                        border: '1.5px solid var(--theme-component-border, #bfbfbf)',
                        borderRadius: 'var(--radius-md)',
                      }}
                    >
                      <p
                        style={{
                          margin: '0 0 12px',
                          fontSize: '0.9rem',
                          fontWeight: 700,
                          color: 'var(--gray-900)',
                          lineHeight: 1.4,
                        }}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><span className="material-symbols-rounded" style={{ fontSize: 16 }}>notifications</span><span>{language === 'hi'
                          ? 'नागरिक सत्यापन: नगर निगम टीम द्वारा समस्या का समाधान किया गया है। क्या आप संतुष्ट हैं?'
                          : 'Citizen Verification: The municipal team marked this issue as resolved. Is the problem fixed at your location?'}</span></span>
                      </p>
                      <div style={{ display: 'flex', gap: 10 }}>
                        <button
                          onClick={() => handleCitizenVerify(true)}
                          disabled={verifying}
                          style={{
                            flex: 1,
                            padding: '11px 0',
                            borderRadius: 'var(--radius-sm)',
                            border: 'none',
                            background: 'var(--theme-primary, #146C94)',
                            color: '#fff',
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 6,
                            fontSize: '0.85rem',
                          }}
                        >
                          <CheckCircle2 size={16} /> {language === 'hi' ? 'हाँ, हल हो गया!' : 'Yes, Fixed!'}
                        </button>
                        <button
                          onClick={() => handleCitizenVerify(false)}
                          disabled={verifying}
                          style={{
                            flex: 1,
                            padding: '11px 0',
                            borderRadius: 'var(--radius-sm)',
                            border: '1.5px solid #dc2626',
                            background: 'var(--theme-component, #d9d9d9)',
                            color: '#dc2626',
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 6,
                            fontSize: '0.85rem',
                          }}
                        >
                          <XCircle size={16} /> {language === 'hi' ? 'नहीं, अभी भी समस्या है' : 'Not Fixed Yet'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    /* Case 4: Public guest or non-owner visitor */
                    <div
                      style={{
                        marginTop: 20,
                        padding: '16px 18px',
                        background: '#faf9f6',
                        border: '1.5px solid #e6e2d8',
                        borderRadius: 'var(--radius-md)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                        flexWrap: 'wrap',
                      }}
                    >
                      <div style={{ flex: 1, minWidth: 220 }}>
                        <p style={{ margin: 0, fontWeight: 800, fontSize: '0.88rem', color: '#0f2531' }}>
                          {language === 'hi'
                            ? 'केवल शिकायतकर्ता नागरिक या एडमिन सत्यापन कर सकते हैं'
                            : 'Verification Restricted to Reporting Citizen or Admin'}
                        </p>
                        <p style={{ margin: '5px 0 0', fontSize: '0.79rem', color: '#475569', lineHeight: 1.5 }}>
                          {user
                            ? language === 'hi'
                              ? 'यह शिकायत किसी अन्य नागरिक द्वारा दर्ज की गई है। केवल शिकायतकर्ता या नगर निगम एडमिन ही समाधान को सत्यापित या पुनः खोल सकते हैं।'
                              : 'This grievance belongs to another resident account. Only the reporting citizen or an administrator can verify or reopen this resolution.'
                            : language === 'hi'
                            ? 'यदि यह आपकी शिकायत है, तो समाधान की पुष्टि करने या पुनः खोलने के लिए अपने खाते में लॉगिन करें।'
                            : 'If you filed this grievance, sign in with your citizen account to confirm the fix or request rework.'}
                        </p>
                      </div>
                      {!user && (
                        <Link
                          to={`/auth?redirect=${encodeURIComponent(`/track?ticket=${complaint.ticket_number}`)}`}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                            padding: '9px 14px',
                            borderRadius: 10,
                            background: 'var(--theme-primary, #146C94)',
                            color: '#fff',
                            fontWeight: 800,
                            fontSize: '0.82rem',
                            textDecoration: 'none',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {language === 'hi' ? 'सत्यापन हेतु लॉगिन करें' : 'Sign in to Verify'}
                        </Link>
                      )}
                    </div>
                  )}
                </div>
              )}

              {verified && (
                <div
                  style={{
                    marginTop: 18,
                    padding: '14px 18px',
                    background: 'var(--green-50)',
                    border: '1px solid var(--green-200)',
                    borderRadius: 'var(--radius-md)',
                  }}
                >
                  <p style={{ margin: 0, color: 'var(--green-800)', fontWeight: 700, fontSize: '0.88rem' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span className="material-symbols-rounded" style={{ fontSize: 18, color: '#16a34a' }}>check_circle</span><span>{language === 'hi'
                      ? 'धन्यवाद! आपकी प्रतिक्रिया दर्ज कर ली गई है।'
                      : 'Thank you! Your verification feedback has been updated.'}</span></span>
                  </p>
                </div>
              )}

              {complaint.status === 'verified' && (isReportingCitizen || isAdmin) && (() => {
                const eligibleMs = complaint.reopen_eligible_until
                  ? new Date(complaint.reopen_eligible_until).getTime()
                  : new Date(complaint.closed_at || complaint.updated_at || complaint.created_at).getTime() + 14 * 24 * 60 * 60 * 1000;
                const canReopen = Date.now() <= eligibleMs;
                if (!canReopen) return null;
                return (
                  <div
                    style={{
                      marginTop: 18,
                      padding: '16px 18px',
                      background: '#fffbeb',
                      border: '1.5px solid #fde68a',
                      borderRadius: 'var(--radius-md)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                      <div>
                        <p style={{ margin: 0, fontWeight: 800, fontSize: '0.88rem', color: '#92400e' }}>
                          {language === 'hi' ? 'क्या समस्या अभी भी बनी हुई है?' : 'Issue Still Persists After Closure?'}
                        </p>
                        <p style={{ margin: '3px 0 0', fontSize: '0.77rem', color: '#78350f' }}>
                          {language === 'hi'
                            ? `आप ${new Date(eligibleMs).toLocaleDateString()} तक इस शिकायत को पुनः खोल सकते हैं।`
                            : `Eligible for citizen reopen until ${new Date(eligibleMs).toLocaleDateString()}.`}
                        </p>
                      </div>
                      {!reopenOpen && (
                        <button
                          type="button"
                          onClick={() => setReopenOpen(true)}
                          style={{
                            padding: '8px 14px',
                            borderRadius: 8,
                            border: '1.5px solid #b45309',
                            background: '#fff',
                            color: '#b45309',
                            fontWeight: 800,
                            fontSize: '0.82rem',
                            cursor: 'pointer',
                          }}
                        >
                          {language === 'hi' ? 'शिकायत पुनः खोलें' : 'Reopen Complaint'}
                        </button>
                      )}
                    </div>

                    {reopenOpen && (
                      <div style={{ marginTop: 12, display: 'grid', gap: 8 }}>
                        <textarea
                          rows={2}
                          value={reopenReason}
                          onChange={(e) => setReopenReason(e.target.value)}
                          placeholder={language === 'hi' ? 'पुनः खोलने का कारण लिखें...' : 'Describe why this issue needs rework...'}
                          style={{
                            width: '100%',
                            padding: '8px 10px',
                            borderRadius: 8,
                            border: '1px solid #f59e0b',
                            background: '#fff',
                            fontSize: '0.84rem',
                            boxSizing: 'border-box',
                          }}
                        />
                        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                          <button
                            type="button"
                            onClick={() => { setReopenOpen(false); setReopenReason(''); }}
                            style={{ padding: '7px 12px', borderRadius: 8, border: '1px solid #d1d5db', background: '#fff', fontWeight: 700, cursor: 'pointer', fontSize: '0.8rem' }}
                          >
                            {language === 'hi' ? 'रद्द करें' : 'Cancel'}
                          </button>
                          <button
                            type="button"
                            disabled={reopening}
                            onClick={handleReopenComplaint}
                            style={{ padding: '7px 14px', borderRadius: 8, border: 'none', background: '#b45309', color: '#fff', fontWeight: 800, cursor: 'pointer', fontSize: '0.8rem' }}
                          >
                            {reopening ? '...' : language === 'hi' ? 'सबमिट करें' : 'Confirm Reopen'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          </div>
        )}
      </div>

      {/* ── Department Staff Resolution Modal on Track Page ── */}
      {resolvingModal && canStaffResolve && complaint && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1000,
            background: 'rgba(0,0,0,0.55)',
            backdropFilter: 'blur(3px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: 520,
              background: 'var(--theme-component, #d9d9d9)',
              borderRadius: 'var(--radius-xl)',
              boxShadow: '0 20px 60px rgba(0,0,0,0.3)',
              overflow: 'hidden',
              maxHeight: '90vh',
              overflowY: 'auto',
              border: '1.5px solid var(--theme-component-border, #bfbfbf)',
            }}
          >
            {/* Modal Header */}
            <div
              style={{
                background: 'var(--primary-gradient, linear-gradient(135deg, #146C94, #0E526F))',
                padding: '20px 24px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div>
                <h3 style={{ margin: 0, color: '#fff', fontSize: '1.1rem', fontWeight: 800 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span className="material-symbols-rounded" style={{ fontSize: 18 }}>photo_camera</span><span>{language === 'hi' ? 'शिकायत का समाधान दर्ज करें' : 'Resolve Complaint & Upload Work Photo'}</span></span>
                </h3>
                <p style={{ margin: '4px 0 0', color: 'rgba(255,255,255,0.85)', fontSize: '0.82rem' }}>
                  #{complaint.ticket_number}
                </p>
              </div>
              <button
                onClick={() => setResolvingModal(false)}
                style={{
                  background: 'rgba(255,255,255,0.2)',
                  border: 'none',
                  borderRadius: '50%',
                  width: 32,
                  height: 32,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#fff',
                  cursor: 'pointer',
                }}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSubmitResolve} style={{ padding: 24 }}>
              {/* Officer / Resolver Name */}
              <div style={{ marginBottom: 14 }}>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: 'var(--gray-700)', marginBottom: 6 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><span className="material-symbols-rounded" style={{ fontSize: 14 }}>person</span><span>{language === 'hi' ? 'अधिकारी / कर्मचारी का नाम' : 'Resolved by (Officer / Team)'}</span></span>
                </label>
                <input
                  type="text"
                  placeholder={user?.email || 'e.g. Ramesh Verma (Field Officer)'}
                  value={resolveBy}
                  onChange={(e) => setResolveBy(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: 'var(--radius-sm)',
                    border: '1.5px solid var(--gray-200)',
                    fontSize: '0.88rem',
                    boxSizing: 'border-box',
                    outline: 'none',
                  }}
                />
              </div>

              {/* Work Done Note */}
              <div style={{ marginBottom: 14 }}>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: 'var(--gray-700)', marginBottom: 6 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><span className="material-symbols-rounded" style={{ fontSize: 14 }}>edit_note</span><span>{language === 'hi' ? 'कार्य का विवरण (नागरिक इसे देखेगा) *' : 'Resolution Details (Visible to citizen) *'}</span></span>
                </label>
                <textarea
                  required
                  rows={3}
                  placeholder={language === 'hi' ? 'समस्या का समाधान कैसे हुआ? स्थल से कचरा उठा लिया गया...' : 'What action was taken to fix this issue?...'}
                  value={resolveNote}
                  onChange={(e) => setResolveNote(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: 'var(--radius-sm)',
                    border: '1.5px solid var(--gray-200)',
                    fontSize: '0.88rem',
                    boxSizing: 'border-box',
                    outline: 'none',
                    resize: 'vertical',
                  }}
                />
              </div>

              {/* Work-Done Photo Upload */}
              <div style={{ marginBottom: 20 }}>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: 'var(--gray-700)', marginBottom: 6 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><span className="material-symbols-rounded" style={{ fontSize: 14 }}>photo_camera</span><span>{language === 'hi' ? 'कार्य समाप्ति का फोटो (प्रमाण हेतु)' : 'Work-Done Completion Photo (Proof)'}</span></span>
                </label>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  ref={fileInputRef}
                  onChange={(e) => e.target.files?.[0] && handlePhotoSelect(e.target.files[0])}
                  style={{ display: 'none' }}
                />

                {!resolvePreview ? (
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    style={{
                      border: '2px dashed var(--green-300)',
                      borderRadius: 'var(--radius-md)',
                      padding: '24px 16px',
                      textAlign: 'center',
                      cursor: 'pointer',
                      background: 'var(--green-50)',
                    }}
                  >
                    <Camera size={26} color="var(--green-600)" style={{ margin: '0 auto 6px', display: 'block' }} />
                    <p style={{ margin: 0, fontSize: '0.85rem', fontWeight: 700, color: 'var(--green-800)' }}>
                      {language === 'hi' ? 'फोटो खींचें या गैलरी से चुनें' : 'Take or Upload Resolution Photo'}
                    </p>
                    <p style={{ margin: '4px 0 0', fontSize: '0.75rem', color: 'var(--gray-400)' }}>
                      JPG, PNG, WEBP
                    </p>
                  </div>
                ) : (
                  <div style={{ position: 'relative' }}>
                    <img
                      src={resolvePreview}
                      alt="Work done"
                      style={{ width: '100%', maxHeight: 200, objectFit: 'cover', borderRadius: 'var(--radius-md)', border: '2px solid #86efac' }}
                    />
                    <button
                      type="button"
                      onClick={() => { setResolvePhoto(null); setResolvePreview(null); }}
                      style={{
                        position: 'absolute', top: 8, right: 8,
                        background: 'rgba(0,0,0,0.65)', border: 'none', borderRadius: '50%',
                        width: 28, height: 28, color: '#fff', cursor: 'pointer',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                      }}
                    ><span className="material-symbols-rounded" style={{ fontSize: 18 }}>close</span></button>
                  </div>
                )}
              </div>

              {/* Submit Buttons */}
              <div style={{ display: 'flex', gap: 10 }}>
                <button
                  type="button"
                  onClick={() => setResolvingModal(false)}
                  style={{
                    flex: 1, padding: '12px', borderRadius: 'var(--radius-sm)',
                    border: '1.5px solid var(--theme-component-border, #bfbfbf)', background: 'var(--theme-bg, #F6F1F1)',
                    color: 'var(--gray-700)', fontWeight: 700, cursor: 'pointer',
                  }}
                >
                  {language === 'hi' ? 'रद्द करें' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={submittingResolve}
                  style={{
                    flex: 2, padding: '12px', borderRadius: 'var(--radius-sm)',
                    border: 'none', background: 'var(--primary-gradient, linear-gradient(135deg, #146C94, #0E526F))',
                    color: '#fff', fontWeight: 800, fontSize: '0.9rem',
                    cursor: submittingResolve ? 'not-allowed' : 'pointer',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7,
                    boxShadow: '0 4px 14px rgba(102,0,51,0.3)',
                  }}
                >
                  {submittingResolve ? (
                    <span className="spinner" style={{ width: 16, height: 16 }} />
                  ) : (
                    <>
                      <CheckCircle2 size={16} />
                      {language === 'hi' ? 'समाधान जमा करें' : 'Submit as Resolved'}
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <BottomNav />
    </div>
  );
};
