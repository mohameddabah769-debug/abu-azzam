/* طابور العمليات اللي مستنية تترفع للسيرفر — بيتحفظ في localStorage عشان
   مفيش عملية تضيع لو النت قطع أو الصفحة اتقفلت. */

const OUTBOX_KEY = 'abu-azzam-outbox.v1';
const LAST_SYNC_KEY = 'abu-azzam-last-sync.v1';

export const SYNC_ENTITIES = [
  'categories', 'products', 'suppliers', 'supplierPayments',
  'purchases', 'sales', 'returns', 'customers', 'customerPayments', 'expenses', 'stockMovements',
];

function read() {
  try {
    const raw = localStorage.getItem(OUTBOX_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch (error) {
    console.error('تعذر قراءة طابور المزامنة', error);
    return [];
  }
}

function write(items) {
  try {
    localStorage.setItem(OUTBOX_KEY, JSON.stringify(items));
  } catch (error) {
    console.error('تعذر حفظ طابور المزامنة', error);
  }
}

export function queueSize() {
  return read().length;
}

export function pendingKeys() {
  return new Set(read().map((item) => `${item.entity}:${item.id}`));
}

export function enqueue(items) {
  if (!items.length) return;
  const map = new Map(read().map((item) => [`${item.entity}:${item.id}`, item]));
  for (const item of items) {
    map.set(`${item.entity}:${item.id}`, { ...item, queuedAt: new Date().toISOString() });
  }
  write([...map.values()]);
}

export function takeBatch(limit = 200) {
  return read().slice(0, limit);
}

export function clearBatch(keys) {
  const done = new Set(keys);
  write(read().filter((item) => !done.has(`${item.entity}:${item.id}`)));
}

export function clearOutbox() {
  write([]);
}

export function getLastSync() {
  return localStorage.getItem(LAST_SYNC_KEY) || null;
}

export function setLastSync(value) {
  if (value) localStorage.setItem(LAST_SYNC_KEY, value);
  else localStorage.removeItem(LAST_SYNC_KEY);
}

/** يقارن الحالة القديمة بالجديدة ويطلع اللي اتغير بس. */
export function diffState(previous, next) {
  const items = [];
  for (const entity of SYNC_ENTITIES) {
    const before = new Map((previous[entity] || []).map((record) => [record.id, JSON.stringify(record)]));
    for (const record of next[entity] || []) {
      const serialized = JSON.stringify(record);
      if (before.get(record.id) !== serialized) {
        items.push({ entity, id: record.id, data: record, deleted: false });
      }
      before.delete(record.id);
    }
    for (const id of before.keys()) {
      items.push({ entity, id, data: null, deleted: true });
    }
  }
  if (JSON.stringify(previous.settings) !== JSON.stringify(next.settings)) {
    items.push({ entity: 'settings', id: 'main', data: next.settings, deleted: false });
  }
  return items;
}
