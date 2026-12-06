/* رسم الباركود (Code128) باستخدام JsBarcode المحمّلة محليًا. */

export function renderBarcode(target, value, options = {}) {
  if (!window.JsBarcode) {
    console.warn('مكتبة الباركود غير محمّلة');
    return false;
  }
  try {
    window.JsBarcode(target, String(value), {
      format: 'CODE128',
      width: 1.5,
      height: 40,
      displayValue: false,
      margin: 0,
      ...options,
    });
    return true;
  } catch (error) {
    console.warn('تعذر رسم الباركود', value, error);
    return false;
  }
}
