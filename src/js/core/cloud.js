/* الاتصال بـSupabase: تسجيل الدخول، المزامنة، والعمل بدون نت.
   من غير أي مكتبات خارجية — REST مباشر بـfetch. */

import { CLOUD_CONFIG, isCloudConfigured } from '../config.js';
import { getState, replaceState } from './store.js';
import { queueSize, enqueue, takeBatch, clearBatch, clearOutbox, pendingKeys, getLastSync, setLastSync, diffState } from './outbox.js';
import { SYNC_ENTITIES } from './outbox.js';

const SESSION_KEY = 'abu-azzam-session.v1';
const PROFILE_KEY = 'abu-azzam-profile.v1';
const listeners = new Set();

const status = {
  configured: isCloudConfigured(),
  online: typeof navigator === 'undefined' ? true : navigator.onLine,
  session: null,
  profile: cachedProfile(),
  syncing: false,
  lastError: '',
  lastSyncAt: getLastSync(),
  pending: 0,
};

export function getCloudStatus() {
  return { ...status, pending: queueSize() };
}

export function subscribeCloud(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emit() {
  status.pending = queueSize();
  for (const listener of listeners) listener(getCloudStatus());
}

/* ---------------- الجلسة ---------------- */

function readSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeSession(session) {
  if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  else localStorage.removeItem(SESSION_KEY);
  status.session = session;
}

/** آخر حساب معروف على الجهاز — بيسمح بالدخول من غير نت بعد أول مرة. */
export function cachedProfile() {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function cacheProfile(profile, session) {
  try {
    if (!profile) localStorage.removeItem(PROFILE_KEY);
    else localStorage.setItem(PROFILE_KEY, JSON.stringify({ ...profile, email: session && session.user ? session.user.email : profile.email }));
  } catch {
    /* تجاهل */
  }
}

function sessionValid(session) {
  return Boolean(session && session.access_token && session.expires_at && session.expires_at > Date.now() + 30000);
}

async function authRequest(path, body, options = {}) {
  const response = await fetch(`${CLOUD_CONFIG.url}/auth/v1/${path}`, {
    method: 'POST',
    headers: {
      apikey: CLOUD_CONFIG.anonKey,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    body: JSON.stringify(body),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error_description || payload.msg || payload.message || 'تعذر تسجيل الدخول');
  }
  return payload;
}

function toSession(payload) {
  return {
    access_token: payload.access_token,
    refresh_token: payload.refresh_token,
    expires_at: Date.now() + (payload.expires_in || 3600) * 1000,
    user: payload.user ? { id: payload.user.id, email: payload.user.email } : null,
  };
}

export async function signIn(email, password, { confirmAdopt } = {}) {
  if (!isCloudConfigured()) throw new Error('السحابة مش مظبوطة — ضيف رابط المشروع والمفتاح في src/js/config.js');
  const payload = await authRequest('token?grant_type=password', { email, password });
  writeSession(toSession(payload));
  const result = await linkDevice({ confirmAdopt });
  if (!result.ok && result.reason === 'no-profile') {
    writeSession(null);
    throw new Error('الإيميل ده مش مربوط بمحل. خلي المالك يضيفه من شاشة المستخدمين الأول.');
  }
  emit();
  return status.profile;
}

export async function signUp(email, password, storeName, { confirmAdopt } = {}) {
  if (!isCloudConfigured()) throw new Error('السحابة مش مظبوطة — ضيف رابط المشروع والمفتاح في src/js/config.js');
  const payload = await authRequest('signup', { email, password, data: { store_name: storeName || '' } });
  if (payload.access_token) {
    writeSession(toSession(payload));
    await linkDevice({ confirmAdopt });
  } else {
    throw new Error('اتعمل الحساب — أكد الإيميل بعدين سجّل دخول');
  }
  emit();
  return status.profile;
}

export async function changePassword(newPassword) {
  const session = await ensureSession();
  if (!session) throw new Error('سجّل الدخول الأول');
  const response = await fetch(`${CLOUD_CONFIG.url}/auth/v1/user`, {
    method: 'PUT',
    headers: {
      apikey: CLOUD_CONFIG.anonKey,
      Authorization: `Bearer ${session.access_token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ password: newPassword }),
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload.msg || payload.message || 'تعذر تغيير كلمة السر');
  }
  return true;
}

export async function signOut() {
  const session = readSession();
  if (session && isCloudConfigured()) {
    await fetch(`${CLOUD_CONFIG.url}/auth/v1/logout`, {
      method: 'POST',
      headers: { apikey: CLOUD_CONFIG.anonKey, Authorization: `Bearer ${session.access_token}` },
    }).catch(() => {});
  }
  writeSession(null);
  cacheProfile(null);
  setLastSync(null);
  status.profile = null;
  status.lastError = '';
  emit();
}

async function ensureSession() {
  let session = readSession();
  if (!session) return null;
  if (sessionValid(session)) {
    status.session = session;
    return session;
  }
  if (!session.refresh_token) return null;
  try {
    const payload = await authRequest('token?grant_type=refresh_token', { refresh_token: session.refresh_token });
    session = toSession(payload);
    writeSession(session);
    return session;
  } catch (error) {
    console.warn('تعذر تجديد الجلسة', error);
    writeSession(null);
    return null;
  }
}

async function apiFetch(path, options = {}) {
  const session = await ensureSession();
  if (!session) throw new Error('محتاج تسجيل دخول');
  const response = await fetch(`${CLOUD_CONFIG.url}/rest/v1/${path}`, {
    ...options,
    headers: {
      apikey: CLOUD_CONFIG.anonKey,
      Authorization: `Bearer ${session.access_token}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || 'خطأ في الاتصال بالسيرفر');
  }
  return response;
}

async function loadProfile() {
  const session = await ensureSession();
  if (!session) return null;
  try {
    const response = await apiFetch(`profiles?select=store_id,role,name&id=eq.${session.user.id}`);
    const rows = await response.json();
    status.profile = rows[0] || null;
    cacheProfile(status.profile, session);
    return status.profile;
  } catch (error) {
    status.lastError = error.message;
    return null;
  }
}

export async function initCloud() {
  status.configured = isCloudConfigured();
  status.online = navigator.onLine;
  if (!status.configured) {
    emit();
    return;
  }
  // بنبدأ من آخر حساب محفوظ على الجهاز عشان الشغل يكمل لو النت قطع
  status.profile = cachedProfile();
  const session = await ensureSession();
  if (session) {
    await loadProfile().catch(() => {});
    syncNow().catch(() => {});
  } else if (!status.profile && cachedProfile()) {
    status.profile = cachedProfile();
  }
  emit();
}

/* ---------------- المزامنة ---------------- */

export async function syncNow({ force = false } = {}) {
  if (!isCloudConfigured()) return { ok: false, reason: 'not-configured' };
  if (status.syncing) return { ok: false, reason: 'busy' };
  if (!navigator.onLine) {
    status.online = false;
    status.lastError = 'مفيش نت — الشغل شغال محليًا وهيترفع لما يرجع';
    emit();
    return { ok: false, reason: 'offline' };
  }

  const session = await ensureSession();
  if (!session || !status.profile) {
    status.lastError = 'سجّل الدخول الأول';
    emit();
    return { ok: false, reason: 'no-session' };
  }

  status.syncing = true;
  status.lastError = '';
  emit();

  try {
    // 1) رفع الطابور
    const batch = takeBatch(200);
    let pushed = 0;
    if (batch.length) {
      // كل نوع بيتـرفع لوحده: لو نوع اترفض من صلاحيات السيرفر، الباقي بيكمل عادي
      const groups = new Map();
      for (const item of batch) {
        if (!groups.has(item.entity)) groups.set(item.entity, []);
        groups.get(item.entity).push(item);
      }
      for (const [entity, items] of groups) {
        const body = items.map((item) => ({
          store_id: status.profile.store_id,
          entity: item.entity,
          id: item.id,
          data: item.data,
          deleted: item.deleted,
          updated_at: item.queuedAt || new Date().toISOString(),
        }));
        try {
          await apiFetch('records?on_conflict=store_id,entity,id', {
            method: 'POST',
            headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
            body: JSON.stringify(body),
          });
          clearBatch(items.map((item) => `${item.entity}:${item.id}`));
          pushed += items.length;
        } catch (error) {
          status.lastError = `تعذر رفع ${entity}: ${error.message}`;
        }
      }
    }

    // 2) تنزيل التغييرات من السيرفر
    const since = getLastSync() || '2000-01-01T00:00:00.000Z';
    const response = await apiFetch(`records?select=entity,id,data,deleted,updated_at&updated_at=gt.${encodeURIComponent(since)}&order=updated_at.asc&limit=1000`);
    const rows = await response.json();

    if (rows.length) {
      applyRemote(rows);
      const newest = rows[rows.length - 1].updated_at;
      setLastSync(newest);
      status.lastSyncAt = newest;
    } else if (!getLastSync()) {
      const now = new Date().toISOString();
      setLastSync(now);
      status.lastSyncAt = now;
    }

    status.online = true;
    emit();
    return { ok: true, pushed, pulled: rows.length };
  } catch (error) {
    status.lastError = error.message || 'فشلت المزامنة';
    emit();
    return { ok: false, reason: 'error', error };
  } finally {
    status.syncing = false;
    emit();
  }
}

function applyRemote(rows) {
  const state = getState();
  const pending = pendingKeys();
  const next = { ...state };
  for (const entity of SYNC_ENTITIES) next[entity] = [...(state[entity] || [])];
  next.settings = { ...state.settings };

  for (const row of rows) {
    if (pending.has(`${row.entity}:${row.id}`)) continue;
    if (row.entity === 'settings') {
      next.settings = { ...next.settings, ...(row.data || {}) };
      continue;
    }
    if (!SYNC_ENTITIES.includes(row.entity)) continue;
    const list = next[row.entity];
    const index = list.findIndex((record) => record.id === row.id);
    if (row.deleted) {
      if (index > -1) list.splice(index, 1);
    } else if (index > -1) {
      list[index] = row.data;
    } else {
      list.push(row.data);
    }
  }
  replaceState(next);
}

/** بيتنادى بعد كل تعديل محلي: يحسب الفرق ويحطه في الطابور. */
export function trackLocalChange(previous, next) {
  if (!isCloudConfigured()) return;
  const items = diffState(previous, next);
  if (items.length) {
    enqueue(items);
    emit();
  }
}

export function startAutoSync({ intervalMs = 20000 } = {}) {
  if (!isCloudConfigured()) return () => {};
  const timer = setInterval(() => {
    if (navigator.onLine && readSession()) syncNow().catch(() => {});
  }, intervalMs);
  const onOnline = () => {
    status.online = true;
    emit();
    syncNow().catch(() => {});
  };
  const onOffline = () => {
    status.online = false;
    emit();
  };
  window.addEventListener('online', onOnline);
  window.addEventListener('offline', onOffline);
  return () => {
    clearInterval(timer);
    window.removeEventListener('online', onOnline);
    window.removeEventListener('offline', onOffline);
  };
}

export function currentSession() {
  return readSession();
}

/* ---------------- الأدوار ---------------- */

export function getRole() {
  return status.profile && status.profile.role ? status.profile.role : 'owner';
}

export function isOwner() {
  return getRole() === 'owner';
}

/* ---------------- ربط الجهاز بالمحل ---------------- */

/** بعد أول دخول: يرفع بيانات الجهاز لو السحابة فاضية، أو ينزّل بيانات المحل. */
export async function linkDevice({ confirmAdopt } = {}) {
  if (!isCloudConfigured()) return { ok: false, reason: 'not-configured' };
  const profile = status.profile || (await loadProfile());
  if (!profile) {
    status.lastError = 'الإيميل مش مربوط بمحل';
    emit();
    return { ok: false, reason: 'no-profile' };
  }

  let remoteCount = 0;
  try {
    const response = await apiFetch('records?select=id&limit=1');
    const rows = await response.json();
    remoteCount = rows.length;
  } catch (error) {
    status.lastError = error.message;
    emit();
    return { ok: false, reason: 'error' };
  }

  if (!remoteCount) {
    // أول ربط: السحابة فاضية، نرفع بيانات الجهاز مرة واحدة
    enqueue(diffState({ settings: null }, getState()));
    setLastSync(null);
    return syncNow({ force: true });
  }

  const localSales = (getState().sales || []).length;
  if (localSales === 0) {
    adoptCloud();
    return syncNow({ force: true });
  }

  const adopt = confirmAdopt ? await confirmAdopt(localSales) : false;
  if (!adopt) return { ok: false, reason: 'kept-local' };
  adoptCloud();
  return syncNow({ force: true });
}

/** يفرّغ بيانات الجهاز عشان يستقبل بيانات المحل من السحابة. */
function adoptCloud() {
  const next = { ...getState() };
  for (const entity of SYNC_ENTITIES) next[entity] = [];
  replaceState(next);
  clearOutbox();
  setLastSync(null);
}

/* ---------------- المستخدمون ---------------- */

export async function inviteUser(email, role = 'cashier') {
  if (!status.profile) throw new Error('سجّل الدخول الأول');
  await apiFetch('invites', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify([{ store_id: status.profile.store_id, email: email.trim().toLowerCase(), role }]),
  });
}

export async function listInvites() {
  if (!status.profile) return [];
  const response = await apiFetch('invites?select=id,email,role,created_at&order=created_at.desc');
  return response.json();
}

export async function removeInvite(id) {
  await apiFetch(`invites?id=eq.${id}`, { method: 'DELETE' });
}
