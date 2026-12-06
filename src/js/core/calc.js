/* كل الحسابات: أرصدة المخزون، الأرباح، والتقارير — كلها مشتقة من الحركات المسجلة. */

import { dateKey, daysUntil, round, addDays, todayKey, weekdayShort } from './format.js';

export { round };

/** رصيد كل صنف = مجموع حركاته (افتتاحي + شراء − بيع ± جرد/تالف). */
export function qtyMap(state) {
  const map = new Map();
  for (const movement of state.stockMovements) {
    map.set(movement.productId, round((map.get(movement.productId) || 0) + movement.qty));
  }
  return map;
}

export function productQty(state, productId) {
  let total = 0;
  for (const movement of state.stockMovements) {
    if (movement.productId === productId) total += movement.qty;
  }
  return round(total);
}

export function productById(state, id) {
  return state.products.find((p) => p.id === id) || null;
}

export function categoryName(state, id) {
  const category = state.categories.find((c) => c.id === id);
  return category ? category.name : 'بدون قسم';
}

export function supplierName(state, id) {
  const supplier = state.suppliers.find((s) => s.id === id);
  return supplier ? supplier.name : 'بدون مورد';
}

/* ---------------- المخزون ---------------- */

export function stockValue(state) {
  const map = qtyMap(state);
  return round(state.products.reduce((sum, p) => sum + Math.max(0, map.get(p.id) || 0) * (p.cost || 0), 0));
}

export function stockRetailValue(state) {
  const map = qtyMap(state);
  return round(state.products.reduce((sum, p) => sum + Math.max(0, map.get(p.id) || 0) * (p.price || 0), 0));
}

export function lowStockItems(state) {
  const map = qtyMap(state);
  return state.products
    .map((product) => ({ product, qty: map.get(product.id) || 0 }))
    .filter(({ product, qty }) => qty <= (product.minQty || 0))
    .sort((a, b) => a.qty - b.qty);
}

export function outOfStockItems(state) {
  return lowStockItems(state).filter((row) => row.qty <= 0);
}

export function expiryItems(state) {
  const days = Number(state.settings.expiryAlertDays) || 30;
  const map = qtyMap(state);
  return state.products
    .filter((p) => p.expiryDate && (map.get(p.id) || 0) > 0)
    .map((product) => ({ product, qty: map.get(product.id) || 0, days: daysUntil(product.expiryDate) }))
    .filter((row) => row.days !== null && row.days <= days)
    .sort((a, b) => a.days - b.days);
}

/* ---------------- المبيعات والأرباح ---------------- */

export function customerCredit(state, customerId) {
  return round(
    state.sales
      .filter((sale) => sale.customerId === customerId && sale.status === 'credit')
      .reduce((sum, sale) => sum + (sale.total || 0), 0),
  );
}

export function customerPaid(state, customerId) {
  return round(
    (state.customerPayments || [])
      .filter((payment) => payment.customerId === customerId)
      .reduce((sum, payment) => sum + (payment.amount || 0), 0),
  );
}

/** الرصيد اللي على العميل: الآجل ناقص اللي دفع. */
export function customerBalance(state, customerId) {
  return round(customerCredit(state, customerId) - customerPaid(state, customerId));
}

export function totalReceivables(state) {
  return round((state.customers || []).reduce((sum, customer) => sum + Math.max(0, customerBalance(state, customer.id)), 0));
}

export function paidSales(state) {
  return state.sales.filter((sale) => sale.status === 'paid' || sale.status === 'credit');
}

export function heldSales(state) {
  return state.sales.filter((sale) => sale.status === 'held');
}

export function inRange(value, fromKey, toKey) {
  const key = dateKey(value);
  return key >= fromKey && key <= toKey;
}

export function salesBetween(state, fromKey, toKey) {
  return paidSales(state).filter((sale) => inRange(sale.datetime, fromKey, toKey));
}

export function saleCogs(sale) {
  return round((sale.lines || []).reduce((sum, line) => sum + line.qty * (line.cost || 0), 0));
}

export function saleRevenue(sale) {
  return round(sale.total || 0);
}

export function returnsBetween(state, fromKey, toKey) {
  return (state.returns || []).filter((doc) => inRange(doc.datetime, fromKey, toKey));
}

export function returnCogs(doc) {
  return round((doc.lines || []).filter((line) => line.restock).reduce((sum, line) => sum + line.qty * (line.cost || 0), 0));
}

export function rangeStats(state, fromKey, toKey) {
  const sales = salesBetween(state, fromKey, toKey);
  const revenue = round(sales.reduce((sum, sale) => sum + saleRevenue(sale), 0));
  const cogs = round(sales.reduce((sum, sale) => sum + saleCogs(sale), 0));
  const expenses = round(
    state.expenses
      .filter((expense) => inRange(expense.datetime, fromKey, toKey))
      .reduce((sum, expense) => sum + (expense.amount || 0), 0),
  );
  const itemsSold = round(
    sales.reduce((sum, sale) => sum + sale.lines.reduce((qty, line) => qty + line.qty, 0), 0),
  );
  const grossProfit = round(revenue - cogs);
  const returns = returnsBetween(state, fromKey, toKey);
  const returnsTotal = round(returns.reduce((sum, doc) => sum + (doc.total || 0), 0));
  const returnsCogs = round(returns.reduce((sum, doc) => sum + returnCogs(doc), 0));
  const netRevenue = round(revenue - returnsTotal);
  return {
    sales,
    invoiceCount: sales.length,
    revenue,
    returns,
    returnsCount: returns.length,
    returnsTotal,
    returnsCogs,
    netRevenue,
    cogs,
    grossProfit,
    expenses,
    netProfit: round(grossProfit - returnsTotal + returnsCogs - expenses),
    itemsSold,
    avgInvoice: sales.length ? round(revenue / sales.length) : 0,
  };
}

export function salesByDay(state, days = 7) {
  const rows = [];
  const today = new Date();
  for (let i = days - 1; i >= 0; i -= 1) {
    const day = addDays(today, -i);
    const key = dateKey(day);
    const stats = rangeStats(state, key, key);
    rows.push({
      key,
      label: i === 0 ? 'اليوم' : weekdayShort(day),
      date: day,
      total: stats.revenue,
      profit: stats.grossProfit,
      invoices: stats.invoiceCount,
    });
  }
  return rows;
}

export function paymentBreakdown(state, fromKey, toKey) {
  const totals = { cash: 0, visa: 0, wallet: 0, credit: 0 };
  for (const sale of salesBetween(state, fromKey, toKey)) {
    const method = sale.paymentMethod in totals ? sale.paymentMethod : 'cash';
    totals[method] = round(totals[method] + saleRevenue(sale));
  }
  return totals;
}

export function salesByCategory(state, fromKey, toKey) {
  const map = new Map();
  for (const sale of salesBetween(state, fromKey, toKey)) {
    for (const line of sale.lines) {
      const product = productById(state, line.productId);
      const key = product ? product.categoryId : 'unknown';
      const row = map.get(key) || { categoryId: key, qty: 0, revenue: 0, cost: 0 };
      row.qty = round(row.qty + line.qty);
      row.revenue = round(row.revenue + line.qty * line.price - (line.discount || 0));
      row.cost = round(row.cost + line.qty * (line.cost || 0));
      map.set(key, row);
    }
  }
  return [...map.values()]
    .map((row) => ({
      ...row,
      name: categoryName(state, row.categoryId),
      profit: round(row.revenue - row.cost),
    }))
    .sort((a, b) => b.revenue - a.revenue);
}

export function topProducts(state, fromKey, toKey, limit = 6) {
  const map = new Map();
  for (const sale of salesBetween(state, fromKey, toKey)) {
    for (const line of sale.lines) {
      const row = map.get(line.productId) || { productId: line.productId, name: line.name, qty: 0, revenue: 0, profit: 0 };
      row.qty = round(row.qty + line.qty);
      row.revenue = round(row.revenue + line.qty * line.price - (line.discount || 0));
      row.profit = round(row.profit + line.qty * (line.price - (line.cost || 0)) - (line.discount || 0));
      map.set(line.productId, row);
    }
  }
  return [...map.values()].sort((a, b) => b.revenue - a.revenue).slice(0, limit);
}

/** حركة صنف خلال فترة: مبيعات، مشتريات، تالف، تسويات، ورصيد أول وآخر الفترة. */
export function itemMovement(state, productId, fromKey, toKey) {
  const result = { sold: 0, purchased: 0, damaged: 0, adjusted: 0, opening: 0, closing: 0 };
  const movements = state.stockMovements
    .filter((m) => m.productId === productId)
    .slice()
    .sort((a, b) => new Date(a.datetime) - new Date(b.datetime));

  for (const movement of movements) {
    const key = dateKey(movement.datetime);
    if (key < fromKey) {
      result.opening = round(result.opening + movement.qty);
    } else if (key <= toKey) {
      if (movement.type === 'sale') result.sold = round(result.sold + Math.abs(movement.qty));
      else if (movement.type === 'purchase') result.purchased = round(result.purchased + movement.qty);
      else if (movement.type === 'damaged') result.damaged = round(result.damaged + Math.abs(movement.qty));
      else result.adjusted = round(result.adjusted + movement.qty);
      result.closing = round(result.closing + movement.qty);
    }
  }
  result.closing = round(result.opening + result.closing);
  return result;
}

/* ---------------- الموردين والمصروفات ---------------- */

export function supplierTotals(state, supplierId) {
  const purchases = state.purchases.filter((p) => p.supplierId === supplierId);
  const total = round(purchases.reduce((sum, p) => sum + p.total, 0));
  const paidOnInvoices = round(purchases.reduce((sum, p) => sum + (p.paid || 0), 0));
  const payments = round(
    state.supplierPayments.filter((p) => p.supplierId === supplierId).reduce((sum, p) => sum + p.amount, 0),
  );
  return {
    purchases,
    total,
    paid: round(paidOnInvoices + payments),
    balance: round(total - paidOnInvoices - payments),
  };
}

export function expensesBetween(state, fromKey, toKey) {
  return state.expenses
    .filter((expense) => inRange(expense.datetime, fromKey, toKey))
    .slice()
    .sort((a, b) => new Date(b.datetime) - new Date(a.datetime));
}

export function expensesByType(state, fromKey, toKey) {
  const map = new Map();
  for (const expense of expensesBetween(state, fromKey, toKey)) {
    map.set(expense.type, round((map.get(expense.type) || 0) + expense.amount));
  }
  return [...map.entries()].map(([type, amount]) => ({ type, amount })).sort((a, b) => b.amount - a.amount);
}

/* ---------------- لوحة التحكم ---------------- */

export function dashboardData(state) {
  const today = todayKey();
  const yesterday = dateKey(addDays(new Date(), -1));
  const todayStats = rangeStats(state, today, today);
  const yesterdayStats = rangeStats(state, yesterday, yesterday);
  return {
    today,
    todayStats,
    yesterdayStats,
    lowStock: lowStockItems(state),
    outOfStock: outOfStockItems(state),
    expiring: expiryItems(state),
    stockValue: stockValue(state),
    heldCount: heldSales(state).length,
    week: salesByDay(state, 7),
  };
}
