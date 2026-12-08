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
    const envUrl = normalizeSupabaseUrl(decode(ENC_URL) || 'https://ezplykexaagissypwltx.supabase.co');
    const envKey = decode(ENC_KEY) || 'sb_publishable__vHtWmCiLe3r93plldKS2A_hHwsY7_r';
    return {
      url: envUrl,
      key: envKey,
    };
  }

  let currentConfig = getConfig();
  let supabaseClient = (typeof window !== 'undefined' && window.supabase)
    ? window.supabase.createClient(currentConfig.url, currentConfig.key)
    : null;

  function recreateClient() {
    const newConfig = getConfig();
    if (newConfig.url !== currentConfig.url || newConfig.key !== currentConfig.key) {
      currentConfig = newConfig;
      supabaseClient = window.supabase.createClient(currentConfig.url, currentConfig.key);
    }
  }

  function getSupabaseConfig() { return { ...currentConfig }; }

  function getTableNames() {
    return {
      invoices: decode(localStorage.getItem('dev_invoices_table') || ENC_INVOICES_TABLE),
      users: decode(localStorage.getItem('dev_users_table') || ENC_USERS_TABLE),
    };
  }

  function encryptConfig(rawUrl, rawKey) {
    return { url: encode(rawUrl), key: encode(rawKey) };
  }
