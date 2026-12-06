/* الحالة المركزية: قراءة واحدة، حفظ فوري بعد كل عملية، وإشعار الصفحات. */

import { loadState, saveState, STORAGE_KEY } from './state.js';

let state = loadState();
let localChangeHandler = null;

/** تسجيل مستمع للتغييرات المحلية (بيستخدمه محرك المزامنة). */
export function setLocalChangeHandler(handler) {
  localChangeHandler = handler;
}

// أول فتح: نحفظ بيانات المصنع فورًا عشان تبقى ثابتة من أول لحظة.
if (!localStorage.getItem(STORAGE_KEY)) saveState(state);
const listeners = new Set();

export function getState() {
  return state;
}

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emit(meta) {
  for (const listener of listeners) listener(state, meta);
}

/** كل تغيير بيمر من هنا: تعديل الحالة ثم حفظ فوري ثم تحديث الواجهة. */
export function commit(mutate, meta = {}) {
  const snapshot = JSON.stringify(state);
  const result = mutate(state);
  state.meta = { ...state.meta, updatedAt: new Date().toISOString() };
  const saved = saveState(state);
  if (!saved) meta.storageError = true;
  if (localChangeHandler) {
    try {
      localChangeHandler(JSON.parse(snapshot), state);
    } catch (error) {
      console.error('تعذر تسجيل التغيير في طابور المزامنة', error);
    }
  }
  emit(meta);
  return result;
}

/** استبدال الحالة بالكامل (استيراد نسخة احتياطية أو إعادة ضبط المصنع). */
export function replaceState(next) {
  state = next;
  state.meta = { ...state.meta, updatedAt: new Date().toISOString() };
  saveState(state);
  emit({ type: 'replace' });
}
