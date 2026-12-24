import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// Load standard env files in priority order (.env.local overrides .env; host env wins)
const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '.env.local') });
dotenv.config({ path: path.resolve(__dirname, '.env') });

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

const SUPABASE_URL = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
const SUPABASE_SERVICE_ROLE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const OWNER_BOOTSTRAP_SECRET = (process.env.OWNER_BOOTSTRAP_SECRET || '').trim();
const PLATFORM_ADMIN_EMAIL = (process.env.PLATFORM_ADMIN_EMAIL || '').trim().toLowerCase();

const supabaseAdmin: SupabaseClient | null =
  SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY
    ? createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : null;

function constantTimeSecretEqual(candidate: string, expected: string): boolean {
  if (!candidate || !expected) return false;
  const a = crypto.createHash('sha256').update(candidate).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

function extractBearerToken(req: Request): string {
  const header = req.headers.authorization || '';
  if (!header.toLowerCase().startsWith('bearer ')) return '';
  return header.slice(7).trim();
}

async function verifyCaller(req: Request): Promise<{ id: string; email: string } | null> {
  if (!supabaseAdmin) return null;
  const token = extractBearerToken(req);
  if (!token) return null;
  const { data, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !data?.user?.id || !data.user.email) return null;
  return { id: data.user.id, email: data.user.email.toLowerCase() };
}

async function isBootstrapAlreadyClaimed(): Promise<boolean> {
  if (!supabaseAdmin) return false;

  // Check persistent one-time lock table if created
  const lockRes = await supabaseAdmin
    .from('platform_bootstrap_state')
    .select('claimed')
    .eq('id', 'default')
    .maybeSingle();

  if (!lockRes.error && lockRes.data && Boolean((lockRes.data as { claimed?: boolean }).claimed)) {
    return true;
  }

  // Also treat any existing platform_admin_accounts row as already claimed (one-time guarantee)
  const adminRes = await supabaseAdmin
    .from('platform_admin_accounts')
    .select('id', { count: 'exact', head: true });

  if (!adminRes.error && (adminRes.count ?? 0) > 0) {
    return true;
  }

  return false;
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true);
app.use(express.json({ limit: '2mb' }));

// Lightweight health check (no secrets exposed)
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

// Check whether the one-time owner bootstrap secret is configured and still unclaimed
app.get('/api/admin/bootstrap-status', async (_req: Request, res: Response) => {
  try {
    const claimed = supabaseAdmin ? await isBootstrapAlreadyClaimed() : false;
    res.json({
      supabaseAdminReady: Boolean(supabaseAdmin),
      bootstrapConfigured: Boolean(OWNER_BOOTSTRAP_SECRET),
      claimed,
      restrictedEmailConfigured: Boolean(PLATFORM_ADMIN_EMAIL),
    });
  } catch {
    res.status(500).json({ error: 'Unable to check bootstrap status right now.' });
  }
});

// Verify caller's Supabase session and Platform Admin role on the server
app.post('/api/admin/verify-session', async (req: Request, res: Response) => {
  if (!supabaseAdmin) {
    res.status(503).json({ error: 'Server Supabase admin connection is not configured yet.' });
    return;
  }
  const caller = await verifyCaller(req);
  if (!caller) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const { data, error } = await supabaseAdmin
    .from('platform_admin_accounts')
    .select('id, owner_name, email')
    .eq('auth_user_id', caller.id)
    .maybeSingle();

  if (error || !data) {
    res.status(403).json({ ok: false, isPlatformAdmin: false, email: caller.email });
    return;
  }
  res.json({ ok: true, isPlatformAdmin: true, email: caller.email, admin: data });
});

// Strictly ONE-TIME owner bootstrap endpoint to grant Platform Admin access
app.post('/api/admin/bootstrap', async (req: Request, res: Response) => {
  try {
    if (!supabaseAdmin) {
      res.status(503).json({
        error:
          'Server is missing SUPABASE_SERVICE_ROLE_KEY. Add it in AI Studio Settings → Secrets to enable server-verified bootstrap.',
      });
      return;
    }

    if (!OWNER_BOOTSTRAP_SECRET) {
      res.status(503).json({
        error:
          'OWNER_BOOTSTRAP_SECRET is not set on the server. Set it in AI Studio Settings → Secrets first.',
      });
      return;
    }

    const caller = await verifyCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Sign in with your Supabase admin account first.' });
      return;
    }

    if (PLATFORM_ADMIN_EMAIL && caller.email !== PLATFORM_ADMIN_EMAIL) {
      res.status(403).json({
        error: 'This email address is not authorized to redeem the owner bootstrap secret.',
      });
      return;
    }

    const body = (req.body || {}) as { secret?: unknown; ownerName?: unknown };
    const candidateSecret = typeof body.secret === 'string' ? body.secret.trim() : '';
    const ownerName =
      typeof body.ownerName === 'string' && body.ownerName.trim()
        ? body.ownerName.trim().slice(0, 120)
        : 'Platform Owner';

    if (!candidateSecret) {
      res.status(400).json({ error: 'Enter the one-time owner bootstrap secret.' });
      return;
    }

    if (!constantTimeSecretEqual(candidateSecret, OWNER_BOOTSTRAP_SECRET)) {
      res.status(403).json({ error: 'Invalid owner bootstrap secret.' });
      return;
    }

    // Re-check right before claiming to guarantee strict one-time use
    const alreadyClaimed = await isBootstrapAlreadyClaimed();
    if (alreadyClaimed) {
      res.status(409).json({
        error: 'The one-time owner bootstrap secret has already been used and is now locked.',
      });
      return;
    }

    // Atomically lock platform_bootstrap_state (id = 'default') if the table exists
    const lockAttempt = await supabaseAdmin
      .from('platform_bootstrap_state')
      .update({
        claimed: true,
        claimed_by_user_id: caller.id,
        claimed_by_email: caller.email,
        claimed_at: new Date().toISOString(),
      })
      .eq('id', 'default')
      .eq('claimed', false)
      .select('id');

    if (!lockAttempt.error && Array.isArray(lockAttempt.data) && lockAttempt.data.length === 0) {
      // Another request claimed it concurrently OR row didn't exist yet
      const checkRow = await supabaseAdmin
        .from('platform_bootstrap_state')
        .select('claimed')
        .eq('id', 'default')
        .maybeSingle();

      if (checkRow.data && (checkRow.data as { claimed?: boolean }).claimed) {
        res.status(409).json({
          error: 'The one-time owner bootstrap secret has already been used and is now locked.',
        });
        return;
      }

      if (!checkRow.data) {
        const insLock = await supabaseAdmin.from('platform_bootstrap_state').insert({
          id: 'default',
          claimed: true,
          claimed_by_user_id: caller.id,
          claimed_by_email: caller.email,
          claimed_at: new Date().toISOString(),
        });
        if (insLock.error) {
          res.status(409).json({
            error: 'The one-time owner bootstrap secret has already been used and is now locked.',
          });
          return;
        }
      }
    }

    // Grant Platform Admin access in public.platform_admin_accounts
    const { error: adminInsertErr } = await supabaseAdmin
      .from('platform_admin_accounts')
      .upsert(
        {
          auth_user_id: caller.id,
          owner_name: ownerName,
          email: caller.email,
        },
        { onConflict: 'email' }
      );

    if (adminInsertErr) {
      // Roll back the lock if inserting the admin row failed so owner isn't locked out
      await supabaseAdmin
        .from('platform_bootstrap_state')
        .update({ claimed: false, claimed_by_user_id: null, claimed_by_email: null, claimed_at: null })
        .eq('id', 'default');
      res.status(500).json({ error: 'Could not grant Platform Admin access. Verify SQL tables exist.' });
      return;
    }

    res.json({
      ok: true,
      claimed: true,
      email: caller.email,
      ownerName,
    });
  } catch {
    res.status(500).json({ error: 'Unexpected error while processing bootstrap request.' });
  }
});

// Allow an already-verified Platform Admin to grant another Supabase user Platform Admin access
app.post('/api/admin/grant-platform-access', async (req: Request, res: Response) => {
  try {
    if (!supabaseAdmin) {
      res.status(503).json({ error: 'Server Supabase admin connection is not configured yet.' });
      return;
    }

    const caller = await verifyCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const { data: callerAdmin } = await supabaseAdmin
      .from('platform_admin_accounts')
      .select('id')
      .eq('auth_user_id', caller.id)
      .maybeSingle();

    if (!callerAdmin) {
      res.status(403).json({ error: 'Only an existing Platform Admin can grant access.' });
      return;
    }

    const body = (req.body || {}) as { email?: unknown; ownerName?: unknown };
    const targetEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const targetName =
      typeof body.ownerName === 'string' && body.ownerName.trim()
        ? body.ownerName.trim().slice(0, 120)
        : 'Platform Admin';

    if (!targetEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
      res.status(400).json({ error: 'Enter a valid email address.' });
      return;
    }

    const { data: usersPage, error: listErr } = await supabaseAdmin.auth.admin.listUsers({
      perPage: 1000,
    });
    if (listErr) {
      res.status(500).json({ error: 'Could not look up Supabase users.' });
      return;
    }

    const found = usersPage.users.find((u) => (u.email || '').toLowerCase() === targetEmail);
    if (!found) {
      res.status(404).json({
        error: 'No Supabase Auth user found with that email. Have them sign up first.',
      });
      return;
    }

    const { error: upsertErr } = await supabaseAdmin
      .from('platform_admin_accounts')
      .upsert(
        {
          auth_user_id: found.id,
          owner_name: targetName,
          email: targetEmail,
        },
        { onConflict: 'email' }
      );

    if (upsertErr) {
      res.status(500).json({ error: 'Could not save Platform Admin record.' });
      return;
    }

    res.json({ ok: true, email: targetEmail });
  } catch {
    res.status(500).json({ error: 'Unexpected error while granting admin access.' });
  }
});

// Mount Vite in development or serve built dist/ in production
async function start() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (req: Request, res: Response) => {
        if (req.path.startsWith('/api/')) {
          res.status(404).json({ error: 'Not found.' });
          return;
        }
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BusinessPilot server listening on port ${PORT}`);
  });
}

void start();
