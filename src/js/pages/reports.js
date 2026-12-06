/* التقارير: مبيعات وأرباح بالفترة والقسم، حركة صنف، والمصروفات. */

import { getState } from '../core/store.js';
import { rangeStats, salesByDay, salesByCategory, topProducts, itemMovement, paymentBreakdown, productById } from '../core/calc.js';
import { money, dateKey, addDays, todayKey, fmtDate } from '../core/format.js';
import { h, card, table, statCard, pageHeader, field, emptyState } from '../ui/components.js';

const ui = {
  from: dateKey(addDays(new Date(), -6)),
  to: todayKey(),
  productId: '',
};

export function reportsPage(container) {
  const state = getState();
  const currency = state.settings.currency;
  const stats = rangeStats(state, ui.from, ui.to);
  const days = salesByDay(state, 7);
  const categories = salesByCategory(state, ui.from, ui.to);
  const top = topProducts(state, ui.from, ui.to, 8);
  const payments = paymentBreakdown(state, ui.from, ui.to);
  const product = ui.productId ? productById(state, ui.productId) : null;
  const movement = product ? itemMovement(state, product.id, ui.from, ui.to) : null;

  const fromInput = h('input', { class: 'input', type: 'date', value: ui.from, onchange: (event) => { ui.from = event.target.value || ui.from; rerender(); } });
  const toInput = h('input', { class: 'input', type: 'date', value: ui.to, onchange: (event) => { ui.to = event.target.value || ui.to; rerender(); } });

  const preset = (label, from, to) => h('button', { class: 'btn btn--sm', type: 'button', text: label, onclick: () => { ui.from = from; ui.to = to; rerender(); } });

  container.append(
    pageHeader({
      title: 'التقارير',
      subtitle: `${fmtDate(ui.from)} — ${fmtDate(ui.to)}`,
      actions: [
        preset('اليوم', todayKey(), todayKey()),
        preset('أمس', dateKey(addDays(new Date(), -1)), dateKey(addDays(new Date(), -1))),
        preset('آخر ٧ أيام', dateKey(addDays(new Date(), -6)), todayKey()),
        preset('هذا الشهر', `${todayKey().slice(0, 7)}-01`, todayKey()),
      ],
    }),
    h(
      'div',
      { class: 'toolbar' },
      h('div', { style: { width: '170px' } }, field('من', fromInput)),
      h('div', { style: { width: '170px' } }, field('إلى', toInput)),
      h('div', { class: 'spacer' }),
      h('span', { class: 'small muted', text: `${stats.invoiceCount} فاتورة — ${stats.itemsSold} قطعة` }),
    ),
    h(
      'div',
      { class: 'grid grid--stats' },
      statCard({ label: 'صافي المبيعات', value: money(stats.netRevenue, currency), hint: stats.returnsTotal ? `بعد مرتجعات ${money(stats.returnsTotal, currency)}` : 'مفيش مرتجعات', icon: 'money', tone: 'primary' }),
      statCard({ label: 'تكلفة البضاعة', value: money(stats.cogs, currency), icon: 'box' }),
      statCard({ label: 'الربح الإجمالي', value: money(stats.grossProfit, currency), icon: 'chart', tone: 'accent' }),
      statCard({ label: 'المصروفات', value: money(stats.expenses, currency), icon: 'wallet', tone: 'warn' }),
      statCard({ label: 'المرتجعات', value: money(stats.returnsTotal, currency), hint: `${stats.returnsCount} مرتجع`, icon: 'refresh' }),
      statCard({ label: 'صافي الربح', value: money(stats.netProfit, currency), hint: `متوسط الفاتورة ${money(stats.avgInvoice, currency)}`, icon: 'check', tone: stats.netProfit < 0 ? 'danger' : 'accent' }),
    ),
    h(
      'div',
      { class: 'grid grid--even' },
      card({
        title: 'المبيعات حسب اليوم',
        flush: true,
        body: table({
          columns: [
            { key: 'label', label: 'اليوم' },
            { key: 'date', label: 'التاريخ', render: (row) => fmtDate(row.date) },
            { key: 'invoices', label: 'فواتير', align: 'end' },
            { key: 'total', label: 'المبيعات', align: 'end', render: (row) => money(row.total, currency) },
            { key: 'profit', label: 'ربح إجمالي', align: 'end', render: (row) => money(row.profit, currency) },
          ],
          rows: days,
        }),
      }),
      card({
        title: 'المبيعات حسب القسم',
        flush: true,
        body: table({
          columns: [
            { key: 'name', label: 'القسم' },
            { key: 'qty', label: 'قطع', align: 'end' },
            { key: 'revenue', label: 'المبيعات', align: 'end', render: (row) => money(row.revenue, currency) },
            { key: 'profit', label: 'الربح', align: 'end', render: (row) => h('strong', { text: money(row.profit, currency) }) },
          ],
          rows: categories,
          empty: 'مفيش مبيعات في الفترة دي',
        }),
      }),
    ),
    h(
      'div',
      { class: 'grid grid--even' },
      card({
        title: 'أعلى الأصناف مبيعًا',
        flush: true,
        body: table({
          columns: [
            { key: 'name', label: 'الصنف' },
            { key: 'qty', label: 'قطع', align: 'end' },
            { key: 'revenue', label: 'المبيعات', align: 'end', render: (row) => money(row.revenue, currency) },
            { key: 'profit', label: 'الربح', align: 'end', render: (row) => money(row.profit, currency) },
          ],
          rows: top,
          empty: 'مفيش مبيعات في الفترة دي',
        }),
      }),
      card({
        title: 'التحصيل حسب طريقة الدفع',
        body: h(
          'div',
          { style: { display: 'flex', flexDirection: 'column', gap: '10px' } },
          h('div', { class: 'row-line' }, h('span', { text: 'كاش' }), h('strong', { text: money(payments.cash, currency) })),
          h('div', { class: 'row-line' }, h('span', { text: 'فيزا' }), h('strong', { text: money(payments.visa, currency) })),
          h('div', { class: 'row-line' }, h('span', { text: 'محفظة إلكترونية' }), h('strong', { text: money(payments.wallet, currency) })),
          h('div', { class: 'row-line row-line--total' }, h('span', { text: 'الإجمالي' }), h('strong', { text: money(payments.cash + payments.visa + payments.wallet, currency) })),
        ),
      }),
    ),
    card({
      title: 'حركة صنف',
      subtitle: 'رصيد أول وآخر الفترة وكل الحركات',
      body: [
        h(
          'div',
          { class: 'toolbar' },
          h(
            'select',
            {
              class: 'select',
              style: { maxWidth: '340px' },
              onchange: (event) => { ui.productId = event.target.value; rerender(); },
            },
            h('option', { value: '', text: 'اختار صنف' }),
            ...state.products.map((item) => h('option', { value: item.id, text: item.name, selected: ui.productId === item.id })),
          ),
        ),
        product
          ? h(
              'div',
              { class: 'grid grid--stats mt-12' },
              statCard({ label: 'رصيد أول الفترة', value: String(movement.opening), icon: 'box' }),
              statCard({ label: 'مشتريات', value: String(movement.purchased), icon: 'truck', tone: 'accent' }),
              statCard({ label: 'مبيعات', value: String(movement.sold), icon: 'cart', tone: 'primary' }),
              statCard({ label: 'تالف', value: String(movement.damaged), icon: 'trash', tone: movement.damaged ? 'danger' : '' }),
              statCard({ label: 'رصيد آخر الفترة', value: String(movement.closing), icon: 'check' }),
            )
          : emptyState('اختار صنف لعرض حركته', 'box'),
      ],
    }),
  );

  function rerender() {
    container.innerHTML = '';
    reportsPage(container);
  }
}
