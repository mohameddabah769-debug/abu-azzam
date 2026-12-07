/* صلاحيات فريق العمل: مفاتيحها ثابتة في الداتابيز كمان (entity_permission). */

export const PERMISSIONS = [
  { key: 'sale', label: 'بيع', hint: 'الكاشير، الآجل، والعملاء' },
  { key: 'returns', label: 'مرتجعات', hint: 'إرجاع أصناف من فاتورة' },
  { key: 'purchases', label: 'مشتريات', hint: 'المشتريات، الموردين، المصروفات' },
  { key: 'reports', label: 'تقارير', hint: 'لوحة التحكم والتقارير' },
  { key: 'products', label: 'إدارة الأصناف', hint: 'إضافة وتعديل الأصناف والمخزون' },
  { key: 'staff', label: 'إدارة فريق العمل', hint: 'إضافة الأعضاء وتعديل صلاحياتهم' },
];

export function permissionLabel(key) {
  const found = PERMISSIONS.find((perm) => perm.key === key);
  return found ? found.label : key;
}
