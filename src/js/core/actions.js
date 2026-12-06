/* كل عمليات النظام — البيع والشراء والجرد والمصروفات والإعدادات.
   كل عملية بتتحفظ فورًا، وكل رصيد بيتحسب من الحركات. */

import { commit, getState, replaceState } from './store.js';
import { uid } from './ids.js';
import { qtyMap, round, supplierTotals } from './calc.js';
import { toNumber } from './format.js';
import { buildSeedState } from '../data/seed.js';
import { normalizeState } from './state.js';

export const PAYMENT_METHODS = { cash: 'كاش', visa: 'فيزا', wallet: 'محفظة إلكترونية' };
export const EXPENSE_TYPES = ['كهرباء', 'إيجار', 'رواتب', 'نثريات', 'أكياس تغليف', 'صيانة', 'نقل', 'أخرى'];
export const MOVEMENT_TYPES = {
  opening: 'رصيد افتتاحي',
  purchase: 'شراء',
  sale: 'بيع',
  stocktake: 'جرد',
  damaged: 'تالف',
};

function fail(message) {
  const error = new Error(message);
  error.userMessage = message;
  throw error;
}

function requireText(value, message) {
  const text = String(value || '').trim();
  if (!text) fail(message);
  return text;
}

function earliestDate(a, b) {
  if (!a) return b || null;
  if (!b) return a;
  return new Date(a) <= new Date(b) ? a : b;
}

function nextSequence(settings, key, prefix) {
  settings[key] = (Number(settings[key]) || 0) + 1;
  return `${prefix}-${String(settings[key]).padStart(4, '0')}`;
}

/* ==================== المنتجات ==================== */

export function addProduct(input) {
  return commit((state) => {
    const name = requireText(input.name, 'اسم الصنف مطلوب');
    const barcode = String(input.barcode || '').trim();
    if (barcode && state.products.some((p) => p.barcode === barcode)) {
      fail('الباركود مستخدم بالفعل لصنف تاني');
    }
    const cost = toNumber(input.cost);
    const price = toNumber(input.price);
    if (cost < 0 || price < 0) fail('الأسعار لا تكون سالبة');
    if (price < cost) fail('سعر البيع أقل من سعر الشراء — راجع الأرقام');

    const product = {
      id: uid('prd'),
      name,
      barcode,
      categoryId: input.categoryId || (state.categories[0] && state.categories[0].id) || '',
      unit: String(input.unit || 'قطعة').trim(),
      cost,
      price,
      minQty: Math.max(0, toNumber(input.minQty)),
      expiryDate: input.expiryDate || null,
      createdAt: new Date().toISOString(),
      active: true,
    };
    state.products.push(product);

    const qty = toNumber(input.qty);
    if (qty > 0) {
      state.stockMovements.push({
        id: uid('mov'),
        datetime: new Date().toISOString(),
        productId: product.id,
        type: 'opening',
        qty,
        unitCost: cost,
        refType: 'manual',
        refId: null,
        note: 'رصيد افتتاحي',
      });
    }
    return product;
  }, { type: 'product:add' });
}

export function updateProduct(id, patch) {
  return commit((state) => {
    const product = state.products.find((p) => p.id === id);
    if (!product) fail('الصنف غير موجود');
    if (patch.name !== undefined) product.name = requireText(patch.name, 'اسم الصنف مطلوب');
    if (patch.barcode !== undefined) {
      const barcode = String(patch.barcode || '').trim();
      if (barcode && state.products.some((p) => p.id !== id && p.barcode === barcode)) {
        fail('الباركود مستخدم بالفعل لصنف تاني');
      }
      product.barcode = barcode;
    }
    if (patch.cost !== undefined) product.cost = Math.max(0, toNumber(patch.cost));
    if (patch.price !== undefined) product.price = Math.max(0, toNumber(patch.price));
    if (patch.minQty !== undefined) product.minQty = Math.max(0, toNumber(patch.minQty));
    if (patch.categoryId !== undefined) product.categoryId = patch.categoryId;
    if (patch.unit !== undefined) product.unit = patch.unit;
    if (patch.expiryDate !== undefined) product.expiryDate = patch.expiryDate || null;
    return product;
  }, { type: 'product:update' });
}

export function setProductActive(id, active) {
  return commit((state) => {
    const product = state.products.find((p) => p.id === id);
    if (!product) fail('الصنف غير موجود');
    product.active = Boolean(active);
    return product;
  }, { type: 'product:toggle' });
}

/* ==================== المخزون ==================== */

/**
 * تعديل رصيد يدوي: جرد (بتحدد الكمية الفعلية) أو تالف (بتحدد الكمية التالفة).
 */
export function adjustStock({ productId, type, qty, note }) {
  return commit((state) => {
    const product = state.products.find((p) => p.id === productId);
    if (!product) fail('اختار صنف أول');
    const amount = Math.abs(toNumber(qty));
    if (!amount) fail('اكتب كمية أكبر من صفر');
    const current = qtyMap(state).get(productId) || 0;

    let delta;
    if (type === 'stocktake') {
      delta = round(amount - current);
      if (delta === 0) fail('الكمية الفعلية نفس رصيد النظام — مفيش فرق يتسجل');
    } else if (type === 'damaged') {
      delta = -amount;
      if (current < amount) fail(`التالف أكبر من الرصيد الحالي (${current})`);
    } else {
      fail('نوع الحركة غير معروف');
    }

    state.stockMovements.push({
      id: uid('mov'),
      datetime: new Date().toISOString(),
      productId,
      type,
      qty: delta,
      unitCost: product.cost,
      refType: 'manual',
      refId: null,
      note: String(note || '').trim(),
    });
    return { delta, current: round(current + delta) };
  }, { type: 'stock:adjust' });
}

/* ==================== المبيعات ==================== */

function buildSaleLines(state, rawLines) {
  if (!Array.isArray(rawLines) || !rawLines.length) fail('السلة فاضية');
  const available = qtyMap(state);
  const grouped = new Map();

  for (const raw of rawLines) {
    const product = state.products.find((p) => p.id === raw.productId);
    if (!product) fail('فيه صنف مش موجود في المخزون');
    const qty = toNumber(raw.qty);
    if (qty <= 0) fail(`كمية ${product.name} لازم تكون أكبر من صفر`);
    const previous = grouped.get(product.id);
    if (previous) previous.qty = round(previous.qty + qty);
    else {
      grouped.set(product.id, {
        productId: product.id,
        name: product.name,
        barcode: product.barcode,
        qty,
        price: toNumber(raw.price) || product.price,
        cost: product.cost,
        discount: Math.max(0, toNumber(raw.discount)),
      });
    }
  }

  for (const line of grouped.values()) {
    const stock = available.get(line.productId) || 0;
    if (stock <= 0) fail(`${line.name}: الرصيد صفر — البيع ممنوع`);
    if (line.qty > stock) fail(`${line.name}: المتاح ${stock} فقط`);
  }
  return [...grouped.values()];
}

export function createSale(input) {
  return commit((state) => {
    const lines = buildSaleLines(state, input.lines);
    const subtotal = round(lines.reduce((sum, l) => sum + l.qty * l.price - l.discount, 0));
    const discount = Math.min(Math.max(0, toNumber(input.discount)), subtotal);
    const total = round(subtotal - discount);
    const method = PAYMENT_METHODS[input.paymentMethod] ? input.paymentMethod : 'cash';
    const paid = method === 'cash' ? Math.max(total, toNumber(input.paid) || total) : total;
    const datetime = input.datetime || new Date().toISOString();

    const sale = {
      id: uid('sale'),
      number: nextSequence(state.settings, 'invoiceSeq', 'INV'),
      datetime,
      lines,
      subtotal,
      discount,
      total,
      paymentMethod: method,
      paid: round(paid),
      change: round(paid - total),
      status: 'paid',
      cashier: String(input.cashier || '').trim(),
      note: String(input.note || '').trim(),
    };
    state.sales.push(sale);

    for (const line of lines) {
      state.stockMovements.push({
        id: uid('mov'),
        datetime,
        productId: line.productId,
        type: 'sale',
        qty: -line.qty,
        unitCost: line.cost,
        refType: 'sale',
        refId: sale.id,
        note: sale.number,
      });
    }
    return sale;
  }, { type: 'sale:create' });
}

export function holdSale(input) {
  return commit((state) => {
    const lines = buildSaleLines(state, input.lines);
    const subtotal = round(lines.reduce((sum, l) => sum + l.qty * l.price - l.discount, 0));
    const discount = Math.min(Math.max(0, toNumber(input.discount)), subtotal);
    const sale = {
      id: uid('sale'),
      number: null,
      datetime: new Date().toISOString(),
      lines,
      subtotal,
      discount,
      total: round(subtotal - discount),
      paymentMethod: null,
      paid: 0,
      change: 0,
      status: 'held',
      cashier: '',
      note: String(input.note || 'فاتورة معلقة').trim(),
    };
    state.sales.push(sale);
    return sale;
  }, { type: 'sale:hold' });
}

export function completeHeldSale(id, { paymentMethod = 'cash', paid } = {}) {
  return commit((state) => {
    const sale = state.sales.find((s) => s.id === id);
    if (!sale || sale.status !== 'held') fail('الفاتورة المعلقة مش موجودة');
    const lines = buildSaleLines(state, sale.lines);
    const method = PAYMENT_METHODS[paymentMethod] ? paymentMethod : 'cash';
    const total = sale.total;
    sale.lines = lines;
    sale.status = 'paid';
    sale.paymentMethod = method;
    sale.paid = method === 'cash' ? Math.max(total, toNumber(paid) || total) : total;
    sale.change = round(sale.paid - total);
    sale.datetime = new Date().toISOString();
    sale.number = nextSequence(state.settings, 'invoiceSeq', 'INV');
    for (const line of lines) {
      state.stockMovements.push({
        id: uid('mov'),
        datetime: sale.datetime,
        productId: line.productId,
        type: 'sale',
        qty: -line.qty,
        unitCost: line.cost,
        refType: 'sale',
        refId: sale.id,
        note: sale.number,
      });
    }
    return sale;
  }, { type: 'sale:resume' });
}

export function deleteHeldSale(id) {
  return commit((state) => {
    const index = state.sales.findIndex((s) => s.id === id && s.status === 'held');
    if (index === -1) fail('الفاتورة المعلقة مش موجودة');
    state.sales.splice(index, 1);
    return true;
  }, { type: 'sale:delete-held' });
}

/* ==================== المشتريات والموردين ==================== */

export function addSupplier(input) {
  return commit((state) => {
    const name = requireText(input.name, 'اسم المورد مطلوب');
    const supplier = {
      id: uid('sup'),
      name,
      phone: String(input.phone || '').trim(),
      notes: String(input.notes || '').trim(),
    };
    state.suppliers.push(supplier);
    return supplier;
  }, { type: 'supplier:add' });
}

export function updateSupplier(id, patch) {
  return commit((state) => {
    const supplier = state.suppliers.find((s) => s.id === id);
    if (!supplier) fail('المورد غير موجود');
    if (patch.name !== undefined) supplier.name = requireText(patch.name, 'اسم المورد مطلوب');
    if (patch.phone !== undefined) supplier.phone = String(patch.phone || '').trim();
    if (patch.notes !== undefined) supplier.notes = String(patch.notes || '').trim();
    return supplier;
  }, { type: 'supplier:update' });
}

export function createPurchase(input) {
  return commit((state) => {
    const supplier = state.suppliers.find((s) => s.id === input.supplierId);
    if (!supplier) fail('اختار المورد الأول');

    const before = qtyMap(state);
    const lines = [];
    for (const raw of input.lines || []) {
      const product = state.products.find((p) => p.id === raw.productId);
      const qty = toNumber(raw.qty);
      if (!product || qty <= 0) continue;
      lines.push({
        productId: product.id,
        name: product.name,
        barcode: product.barcode,
        qty,
        cost: Math.max(0, toNumber(raw.cost) || product.cost),
        expiryDate: raw.expiryDate || null,
      });
    }
    if (!lines.length) fail('ضيف صنف واحد على الأقل بكمية');

    const total = round(lines.reduce((sum, l) => sum + l.qty * l.cost, 0));
    const paid = Math.min(Math.max(0, toNumber(input.paid)), total);
    const datetime = input.datetime || new Date().toISOString();
    const purchase = {
      id: uid('pur'),
      number: nextSequence(state.settings, 'purchaseSeq', 'PUR'),
      datetime,
      supplierId: supplier.id,
      lines,
      total,
      paid: round(paid),
      due: round(total - paid),
      notes: String(input.notes || '').trim(),
    };
    state.purchases.push(purchase);

    for (const line of lines) {
      const product = state.products.find((p) => p.id === line.productId);
      state.stockMovements.push({
        id: uid('mov'),
        datetime,
        productId: line.productId,
        type: 'purchase',
        qty: line.qty,
        unitCost: line.cost,
        refType: 'purchase',
        refId: purchase.id,
        note: purchase.number,
      });

      const qtyBefore = Math.max(0, before.get(product.id) || 0);
      const costBefore = Number(product.cost) || 0;
      const newQty = qtyBefore + line.qty;
      product.cost = newQty > 0 ? round((qtyBefore * costBefore + line.qty * line.cost) / newQty, 2) : line.cost;
      before.set(product.id, newQty);

      if (line.expiryDate) product.expiryDate = earliestDate(product.expiryDate, line.expiryDate);
    }
    return purchase;
  }, { type: 'purchase:create' });
}

export function addSupplierPayment({ supplierId, amount, method = 'cash', note, datetime }) {
  return commit((state) => {
    const supplier = state.suppliers.find((s) => s.id === supplierId);
    if (!supplier) fail('اختار المورد');
    const value = toNumber(amount);
    if (value <= 0) fail('اكتب مبلغ أكبر من صفر');
    const balance = supplierTotals(state, supplierId).balance;
    if (value > balance) fail(`المبلغ أكبر من رصيد المورد (${balance})`);
    const payment = {
      id: uid('pay'),
      supplierId,
      datetime: datetime || new Date().toISOString(),
      amount: round(value),
      method: PAYMENT_METHODS[method] ? method : 'cash',
      note: String(note || '').trim(),
    };
    state.supplierPayments.push(payment);
    return payment;
  }, { type: 'supplier:payment' });
}

/* ==================== المصروفات ==================== */

export function addExpense({ type, amount, note, datetime }) {
  return commit((state) => {
    const value = toNumber(amount);
    if (value <= 0) fail('اكتب مبلغ المصروف');
    const expense = {
      id: uid('exp'),
      datetime: datetime || new Date().toISOString(),
      type: requireText(type, 'اختار نوع المصروف'),
      amount: round(value),
      note: String(note || '').trim(),
    };
    state.expenses.push(expense);
    return expense;
  }, { type: 'expense:add' });
}

export function deleteExpense(id) {
  return commit((state) => {
    const index = state.expenses.findIndex((e) => e.id === id);
    if (index === -1) fail('المصروف مش موجود');
    state.expenses.splice(index, 1);
    return true;
  }, { type: 'expense:delete' });
}

/* ==================== الإعدادات والنسخ الاحتياطي ==================== */

export function updateSettings(patch) {
  return commit((state) => {
    Object.assign(state.settings, patch);
    state.settings.expiryAlertDays = Math.max(0, Number(state.settings.expiryAlertDays) || 30);
    return state.settings;
  }, { type: 'settings:update' });
}

export function exportBackupJson() {
  return JSON.stringify(getState(), null, 2);
}

export function importBackupJson(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    fail('الملف مش JSON صالح');
  }
  const normalized = normalizeState(parsed);
  if (!normalized) fail('الملف ناقص بيانات — تأكد إنه نسخة احتياطية من النظام');
  replaceState(normalized);
  return true;
}

export function resetToSeed() {
  replaceState(buildSeedState());
  return true;
}
