import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

function loadConfigAndService() {
  const rootDir = process.cwd();
  const cfgCode = fs.readFileSync(path.join(rootDir, 'js/01-config.js'), 'utf8');
  const svcCode = fs.readFileSync(path.join(rootDir, 'js/04-supabase-service.js'), 'utf8');

  let createdWith: { url: string; key: string } | null = null;
  const sandbox: Record<string, unknown> = {
    btoa: (str: string) => Buffer.from(str, 'utf8').toString('base64'),
    atob: (b64: string) => Buffer.from(b64, 'base64').toString('utf8'),
    localStorage: {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
    },
    window: {
      supabase: {
        createClient: (url: string, key: string) => {
          createdWith = { url, key };
          return { _mockClient: true, url, key };
        },
      },
    },
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(cfgCode + '\n' + svcCode + '\nglobalThis.__exports = { getConfig, getSupabaseConfig, normalizeSupabaseUrl };', sandbox);
  return {
    exports: sandbox.__exports as {
      getConfig: () => { url: string; key: string };
      getSupabaseConfig: () => { url: string; key: string };
      normalizeSupabaseUrl: (raw: string) => string;
    },
    createdWith,
  };
}

function loadAuthModule(opts: {
  publicLookupResult: { data: Record<string, unknown> | null; error: { code?: string; message: string } | null };
  signInResult: { data: { user: Record<string, unknown> | null } | null; error: { message: string } | null };
  upsertResult?: { data: Record<string, unknown> | null; error: null };
}) {
  const rootDir = process.cwd();
  const authCode = fs.readFileSync(path.join(rootDir, 'js/05-auth.js'), 'utf8');
  const store = new Map<string, string>();
  let signedOut = false;

  const sandbox: Record<string, unknown> = {
    getTableNames: () => ({ users: 'users', invoices: 'invoices' }),
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    },
    sessionStorage: {
      getItem: (k: string) => store.get('s:' + k) ?? null,
      setItem: (k: string, v: string) => store.set('s:' + k, v),
      removeItem: (k: string) => store.delete('s:' + k),
    },
    supabaseClient: {
      from: () => ({
        select: () => ({
          or: () => ({
            maybeSingle: async () => opts.publicLookupResult,
          }),
          eq: () => ({
            maybeSingle: async () => opts.publicLookupResult,
          }),
        }),
        upsert: () => ({
          select: () => ({
            maybeSingle: async () => opts.upsertResult ?? { data: null, error: null },
          }),
        }),
      }),
      auth: {
        signInWithPassword: async () => opts.signInResult,
        signOut: async () => { signedOut = true; },
      },
    },
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(authCode + '\nglobalThis.__Auth = Auth;', sandbox);
  return {
    Auth: sandbox.__Auth as {
      user: Record<string, unknown> | null;
      login: (p: string, pw: string, rem: boolean) => Promise<{ success: boolean; error?: string }>;
      logout: () => void;
    },
    wasSignedOut: () => signedOut,
  };
}

test('Supabase config resolves to restored original base URL and anon JWT key', () => {
  const { exports, createdWith } = loadConfigAndService();
  const cfg = exports.getSupabaseConfig();
  const expectedUrl = 'https://iodyohssotttmbrapgbk.supabase.co';
  const expectedKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImlvZHlvaHNzb3R0dG1icmFwZ2JrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQyMDQ0NTUsImV4cCI6MjA5OTc4MDQ1NX0.ShnO651T3bZeov86r1XsymT-Q5JE454SX_yD01WQvZ4';
  assert.equal(cfg.url, expectedUrl);
  assert.equal(cfg.key, expectedKey);
  assert.deepEqual(createdWith, {
    url: expectedUrl,
    key: expectedKey,
  });
});

test('normalizeSupabaseUrl strips /rest/v1/ suffix and trailing slashes', () => {
  const { exports } = loadConfigAndService();
  assert.equal(
    exports.normalizeSupabaseUrl('https://qvrhiuziememutmafsak.supabase.co/rest/v1/'),
    'https://qvrhiuziememutmafsak.supabase.co'
  );
});

test('Auth.login succeeds with email via Supabase Auth even when public.users table is absent (PGRST205)', async () => {
  const { Auth } = loadAuthModule({
    publicLookupResult: {
      data: null,
      error: { code: 'PGRST205', message: "Could not find the table 'public.users' in the schema cache" },
    },
    signInResult: {
      data: {
        user: {
          id: 'uuid-123',
          email: 'owner@example.com',
          phone: '01012345678',
          created_at: '2026-01-01T00:00:00Z',
          user_metadata: { username: 'أحمد المدير', role: 'admin', approved: true },
          app_metadata: {},
        },
      },
      error: null,
    },
  });
  const res = await Auth.login('owner@example.com', 'secret123', true);
  assert.equal(res.success, true);
  assert.equal(Auth.user?.email, 'owner@example.com');
  assert.equal(Auth.user?.role, 'admin');
});

test('Auth.login blocks unapproved accounts synced from Authentication -> Users', async () => {
  const { Auth, wasSignedOut } = loadAuthModule({
    publicLookupResult: {
      data: { id: 9, username: 'مندوب جديد', email: 'rep@example.com', role: 'rep', approved: false },
      error: null,
    },
    signInResult: {
      data: { user: { id: 'uuid-9', email: 'rep@example.com', user_metadata: {}, app_metadata: {} } },
      error: null,
    },
  });
  const res = await Auth.login('rep@example.com', 'pass123', false);
  assert.equal(res.success, false);
  assert.match(res.error || '', /غير مفعل/);
  assert.equal(wasSignedOut(), true);
});
