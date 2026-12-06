/* تنسيق الأرقام والتواريخ والعملة — كل العرض في النظام بيمر من هنا. */

export const AR_MONTHS = [
  'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
];
export const AR_DAYS = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

/** تقريب لخانتين عشريتين بدون أخطاء الفاصلة العائمة. */
export function round(n, digits = 2) {
  const f = 10 ** digits;
  return Math.round((Number(n) || 0) * f) / f;
}

/** رقم بصيغة مقروءة: 1234.5 → 1,234.5 */
export function fmtNum(value, digits = 2) {
  const n = round(value, digits);
  const neg = n < 0;
  const abs = Math.abs(n);
  const [int, dec] = abs.toString().split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${neg ? '-' : ''}${dec ? `${grouped}.${dec}` : grouped}`;
}

export function money(value, currency = 'ج.م') {
  return `${fmtNum(value)} ${currency}`;
}

/** مفتاح اليوم بالتوقيت المحلي: YYYY-MM-DD */
export function dateKey(value = new Date()) {
  const d = value instanceof Date ? value : new Date(value);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

export function parseKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function todayKey() {
  return dateKey(new Date());
}

export function addDays(value, n) {
  const d = value instanceof Date ? new Date(value) : new Date(value);
  d.setDate(d.getDate() + n);
  return d;
}

export function addMonths(value, n) {
  const d = value instanceof Date ? new Date(value) : new Date(value);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, lastDay));
  return d;
}

export function fmtDate(value) {
  const d = value instanceof Date ? value : new Date(value);
  return `${d.getDate()} ${AR_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

export function fmtTime(value) {
  const d = value instanceof Date ? value : new Date(value);
  const h24 = d.getHours();
  const h = h24 % 12 === 0 ? 12 : h24 % 12;
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${h}:${m} ${h24 < 12 ? 'ص' : 'م'}`;
}

export function fmtDateTime(value) {
  return `${fmtDate(value)} — ${fmtTime(value)}`;
}

export function weekdayShort(value) {
  return AR_DAYS[(value instanceof Date ? value : new Date(value)).getDay()];
}

/** عدد الأيام المتبقية حتى تاريخ معيّن (سالب يعني منتهي). */
export function daysUntil(value) {
  if (!value) return null;
  const target = parseKey(dateKey(value));
  const today = parseKey(todayKey());
  return Math.round((target - today) / 86400000);
}

export function relativeDay(key) {
  const today = todayKey();
  const yesterday = dateKey(addDays(new Date(), -1));
  if (key === today) return 'اليوم';
  if (key === yesterday) return 'أمس';
  return fmtDate(parseKey(key));
}

/** تحويل رقم مكتوب بمدخلات المستخدم إلى عدد آمن. */
export function toNumber(value) {
  if (value === '' || value === null || value === undefined) return 0;
  const n = Number(String(value).replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : 0;
}
