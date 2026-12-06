/* شكل البيانات + القراءة والكتابة في localStorage. */

import { buildSeedState } from '../data/seed.js';

export const STORAGE_KEY = 'abu-azzam-pos.v1';
export const LEGACY_STORAGE_KEY = 'nile-hypermarket.v1';
export const APP_VERSION = 1;

export const COLLECTIONS = [
  'categories', 'products', 'suppliers', 'supplierPayments',
  'purchases', 'sales', 'returns', 'customers', 'customerPayments', 'expenses', 'stockMovements',
];

export function defaultSettings() {
  return {
    storeName: 'أبو عزام',
    storeNameEn: '',
    currency: 'ج.م',
    phone: '',
    address: '',
    expiryAlertDays: 30,
    theme: 'light',
    autoPrint: true,
    invoiceSeq: 0,
    purchaseSeq: 0,
    returnSeq: 0,
  };
}

export function emptyState() {
  const state = {
    meta: { version: APP_VERSION, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
    settings: defaultSettings(),
  };
  for (const key of COLLECTIONS) state[key] = [];
  return state;
}

/** يتأكد إن الشكل سليم قبل ما نستخدمه؛ يرجّع null لو مش صالح. */
export function normalizeState(candidate) {
  if (!candidate || typeof candidate !== 'object') return null;
  for (const key of COLLECTIONS) {
    if (!Array.isArray(candidate[key])) candidate[key] = [];
  }
  candidate.settings = { ...defaultSettings(), ...(candidate.settings || {}) };
  candidate.meta = { version: APP_VERSION, createdAt: new Date().toISOString(), ...(candidate.meta || {}) };
  candidate.settings.expiryAlertDays = Number(candidate.settings.expiryAlertDays) || 30;
  candidate.settings.invoiceSeq = Number(candidate.settings.invoiceSeq) || 0;
  candidate.settings.purchaseSeq = Number(candidate.settings.purchaseSeq) || 0;
  candidate.settings.returnSeq = Number(candidate.settings.returnSeq) || 0;
  return candidate;
}

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return buildSeedState();
    const parsed = normalizeState(JSON.parse(raw));
    if (parsed) return parsed;
    console.warn('البيانات المحفوظة غير مكتملة — تم تحميل بيانات المصنع.');
    return buildSeedState();
  } catch (error) {
    console.error('تعذر قراءة البيانات المحفوظة، تم تحميل بيانات المصنع.', error);
    return buildSeedState();
  }
}

export function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch (error) {
    console.error('تعذر حفظ البيانات في المتصفح.', error);
    return false;
  }
}

export function clearStoredState() {
  localStorage.removeItem(STORAGE_KEY);
}
