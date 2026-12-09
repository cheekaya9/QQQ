'use strict';

  /* ================================================================
     SECTION 4: SUPABASE SERVICE
     ================================================================ */

  function decode(encoded) {
    try {
      const raw = atob(encoded);
      if (raw.startsWith(SALT)) return raw.slice(SALT.length);
      return raw;
    } catch(e) { return encoded; }
  }

  function encode(raw) { return btoa(SALT + raw); }

  function normalizeSupabaseUrl(raw) {
    return String(raw || '').trim().replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, '');
  }

  function getConfig() {
    const decodeStored = function(val) {
      const s = String(val || '').trim();
      if (!s) return '';
      if (s.startsWith('http://') || s.startsWith('https://') || s.startsWith('eyJ') || s.startsWith('sb_')) return s;
      return decode(s);
    };
    const storedUrl = typeof localStorage !== 'undefined' ? localStorage.getItem('dev_supabase_url') : null;
    const storedKey = typeof localStorage !== 'undefined' ? localStorage.getItem('dev_supabase_key') : null;
    const runtimeEnv = (typeof window !== 'undefined' && window.__ENV_SUPABASE__) ? window.__ENV_SUPABASE__ : null;
    const defaultUrl = decode(ENC_URL) || 'https://ezplykexaagissypwltx.supabase.co';
    const defaultKey = decode(ENC_KEY) || 'sb_publishable__vHtWmCiLe3r93plldKS2A_hHwsY7_r';
    const rawUrl = storedUrl ? decodeStored(storedUrl) : ((runtimeEnv && runtimeEnv.url) ? runtimeEnv.url : defaultUrl);
    const rawKey = storedKey ? decodeStored(storedKey) : ((runtimeEnv && runtimeEnv.key) ? runtimeEnv.key : defaultKey);
    return {
      url: normalizeSupabaseUrl(rawUrl) || normalizeSupabaseUrl(defaultUrl),
      key: String(rawKey || defaultKey).trim(),
    };
  }

  let currentConfig = getConfig();
  let supabaseClient = (typeof window !== 'undefined' && window.supabase)
    ? window.supabase.createClient(currentConfig.url, currentConfig.key)
    : null;

  function recreateClient() {
    const newConfig = getConfig();
    if (newConfig.url !== currentConfig.url || newConfig.key !== currentConfig.key || !supabaseClient) {
      currentConfig = newConfig;
      if (typeof window !== 'undefined' && window.supabase) {
        supabaseClient = window.supabase.createClient(currentConfig.url, currentConfig.key);
      }
    }
  }

  function getSupabaseConfig() { return { ...currentConfig }; }

  function getTableNames() {
    return {
      invoices: decode(localStorage.getItem('dev_invoices_table') || ENC_INVOICES_TABLE),
      users: decode(localStorage.getItem('dev_users_table') || ENC_USERS_TABLE),
    };
  }

  // استدعاء دوال الخادم (admin-users / self-register) — جلسة Auth الحالية تُرسل تلقائياً
  async function callEdgeFunction(name, body) {
    const r = await supabaseClient.functions.invoke(name, { body: body });
    if (r.error) {
      let msg = r.error.message || 'فشلت العملية';
      try { const j = await r.error.context.json(); if (j && j.error) msg = j.error; } catch (e) {}
      throw new Error(msg);
    }
    if (r.data && r.data.error) throw new Error(r.data.error);
    return r.data;
  }
  function callAdminUsers(body) { return callEdgeFunction('admin-users', body); }

  function encryptConfig(rawUrl, rawKey) {
    return { url: encode(rawUrl), key: encode(rawKey) };
  }
