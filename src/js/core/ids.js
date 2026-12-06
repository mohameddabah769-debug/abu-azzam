/** توليد معرّفات محلية بسيطة وفريدة داخل الجهاز. */
export function uid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}
