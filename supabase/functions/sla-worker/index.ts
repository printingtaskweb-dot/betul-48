// Supabase Edge Function: sla-worker
// Deploy with: supabase functions deploy sla-worker
// Executes overdue SLA breach escalation and pending system_jobs batches.

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

function buildCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') || '';
  const extraOrigin = (Deno.env.get('ALLOWED_ORIGIN') || '').trim();
  const isAllowed =
    origin === 'https://www.betulnagar.co.in' ||
    origin === 'https://betulnagar.co.in' ||
    origin === 'capacitor://localhost' ||
    origin.startsWith('http://localhost') ||
    origin.startsWith('http://127.0.0.1') ||
    origin.endsWith('.vercel.app') ||
    (extraOrigin.length > 0 && origin === extraOrigin);

  return {
    'Access-Control-Allow-Origin': isAllowed ? origin : 'https://www.betulnagar.co.in',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

serve(async (req: Request) => {
  const corsHeaders = buildCorsHeaders(req);
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    const body = (await req.json().catch(() => ({}))) as {
      action?: 'full_sweep' | 'retry_job' | 'recompute_sla';
      job_id?: string;
      limit?: number;
    };
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseSecret = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const cronSecret = (Deno.env.get('SLA_WORKER_SECRET') || '').trim();

    const authorization = req.headers.get('Authorization') || '';
    const requestCronSecret = (req.headers.get('x-cron-secret') || '').trim();
    const tokenBearer = authorization.replace(/^Bearer\s+/i, '').trim();

    const isServiceRole = tokenBearer.length > 0 && tokenBearer === supabaseSecret;
    const isCronSecretMatch = cronSecret.length > 0 && requestCronSecret === cronSecret;

    const supa = createClient(supabaseUrl, supabaseSecret);

    if (!isServiceRole && !isCronSecretMatch) {
      if (!authorization) {
        return new Response(JSON.stringify({ error: 'Authentication required' }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const authClient = createClient(supabaseUrl, supabaseAnonKey, {
        global: { headers: { Authorization: authorization } },
      });
      const { data: authData, error: authErr } = await authClient.auth.getUser();
      if (authErr || !authData.user) {
        return new Response(JSON.stringify({ error: 'Invalid authentication' }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const { data: actor } = await supa
        .from('user_profiles')
        .select('role, hierarchy_code, is_admin')
        .eq('id', authData.user.id)
        .maybeSingle();

      const roleToken = (actor?.hierarchy_code || actor?.role || '').toLowerCase();
      const allowed =
        actor?.is_admin === true ||
        ['admin', 'platform_owner', 'super_admin', 'municipal_administrator', 'deputy_commissioner'].includes(roleToken);

      if (!allowed) {
        return new Response(JSON.stringify({ error: 'Not authorized to invoke SLA worker' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
    }

    const action = body.action || 'full_sweep';
    const jobLimit = typeof body.limit === 'number' && body.limit > 0 ? Math.min(100, body.limit) : 50;

    if (action === 'retry_job' && body.job_id) {
      const retryRes = await supa.rpc('retry_system_job', { p_job_id: body.job_id });
      if (retryRes.error) throw retryRes.error;
      return new Response(
        JSON.stringify({ success: true, action, jobs: retryRes.data }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    if (action === 'recompute_sla') {
      const recomputeRes = await supa.rpc('recompute_paused_sla_schedules');
      if (recomputeRes.error) throw recomputeRes.error;
      return new Response(
        JSON.stringify({ success: true, action, recompute: recomputeRes.data }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    // Run SLA escalation (includes pause schedule recompute), then process queued system jobs
    const escalationRes = await supa.rpc('escalate_overdue_complaints');
    if (escalationRes.error) throw escalationRes.error;

    const jobsRes = await supa.rpc('process_pending_system_jobs', { p_limit: jobLimit });
    if (jobsRes.error) throw jobsRes.error;

    return new Response(
      JSON.stringify({
        success: true,
        action: 'full_sweep',
        escalation: escalationRes.data,
        jobs: jobsRes.data,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[sla-worker] Error:', msg);
    return new Response(
      JSON.stringify({ error: msg }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  }
});
