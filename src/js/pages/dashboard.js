/* لوحة التحكم: أرقام اليوم، تنبيهات المخزون والصلاحية، وآخر الفواتير. */

import { getState } from '../core/store.js';
import { dashboardData, paymentBreakdown, productQty, saleCogs } from '../core/calc.js';
import { money, fmtDate, fmtTime, todayKey, daysUntil } from '../core/format.js';
import { h, card, table, badge, statCard, barChart, pageHeader, emptyState } from '../ui/components.js';

export function dashboardPage(container, ctx) {
  const state = getState();
  const currency = state.settings.currency;
  const data = dashboardData(state);
  const today = todayKey();
  const payments = paymentBreakdown(state, today, today);
  const { todayStats, yesterdayStats } = data;

  container.append(
    pageHeader({
      title: 'لوحة التحكم',
      subtitle: `${fmtDate(new Date())} — كل الأرقام محسوبة من الحركات المسجلة`,
      actions: [
        h('button', { class: 'btn', onclick: () => ctx.navigate('reports') }, 'التقارير'),
        h('button', { class: 'btn btn--primary', onclick: () => ctx.navigate('pos') }, 'فتح الكاشير'),
      ],
    }),
  );

  container.append(
    h(
      'div',
      { class: 'grid grid--stats' },
      statCard({
        label: 'مبيعات اليوم',
        value: money(todayStats.netRevenue, currency),
        hint: `${todayStats.invoiceCount} فاتورة — ${todayStats.itemsSold} قطعة${todayStats.returnsTotal ? ` — مرتجعات ${money(todayStats.returnsTotal, currency)}` : ''}`,
        icon: 'money',
        tone: 'primary',
      }),
      statCard({
        label: 'صافي ربح اليوم',
        value: money(todayStats.netProfit, currency),
        hint: `ربح إجمالي ${money(todayStats.grossProfit, currency)}${todayStats.returnsTotal ? ` − مرتجعات ${money(todayStats.returnsTotal, currency)}` : ''} − مصروفات ${money(todayStats.expenses, currency)}`,
        icon: 'chart',
        tone: todayStats.netProfit < 0 ? 'danger' : 'accent',
      }),
      statCard({
        label: 'قيمة المخزون',
        value: money(data.stockValue, currency),
        hint: `${state.products.length} صنف بسعر التكلفة`,
        icon: 'box',
      }),
      statCard({
        label: 'تنبيهات',
        value: `${data.lowStock.length + data.expiring.length}`,
        hint: `${data.lowStock.length} نواقص — ${data.expiring.length} قرب انتهاء الصلاحية`,
        icon: 'alert',
        tone: data.outOfStock.length ? 'danger' : 'warn',
      }),
    ),
  );

  const chartCard = card({
    title: 'مبيعات آخر ٧ أيام',
    subtitle: 'بالجنيه',
    body: barChart(data.week),
    actions: h('button', { class: 'btn btn--sm', onclick: () => ctx.navigate('reports') }, 'تفاصيل'),
  });

  const summaryRows = [
    ['مبيعات أمس', money(yesterdayStats.revenue, currency)],
    ['فواتير أمس', `${yesterdayStats.invoiceCount}`],
    ['متوسط الفاتورة اليوم', money(todayStats.avgInvoice, currency)],
    ['تحصيل كاش اليوم', money(payments.cash, currency)],
    ['تحصيل فيزا اليوم', money(payments.visa, currency)],
    ['فواتير معلقة', `${data.heldCount}`],
  ];

  const summaryCard = card({
    title: 'ملخص سريع',
    body: h(
      'div',
      { style: { display: 'flex', flexDirection: 'column', gap: '10px' } },
      ...summaryRows.map(([label, value]) =>
        h('div', { class: 'row-line' }, h('span', { text: label }), h('strong', { class: 'mono-num', text: value })),
      ),
    ),
  });

  container.append(h('div', { class: 'grid grid--2' }, chartCard, summaryCard));

  const lowStockCard = card({
    title: 'أصناف تحت حد الطلب',
    subtitle: `${data.lowStock.length} صنف`,
    flush: true,
    actions: h('button', { class: 'btn btn--sm', onclick: () => ctx.navigate('products') }, 'المخزون'),
    body: table({
      columns: [
        {
          key: 'name',
          label: 'الصنف',
          render: (row) => h('div', {}, h('div', { class: 't-strong', text: row.product.name }), h('div', { class: 't-muted', text: row.product.barcode })),
        },
        {
          key: 'qty',
          label: 'المتاح',
          align: 'end',
          render: (row) => h('strong', { class: row.qty <= 0 ? 'badge badge--danger' : 'badge badge--warn', text: `${row.qty}` }),
        },
        { key: 'min', label: 'الحد الأدنى', align: 'end', render: (row) => row.product.minQty },
        {
          key: 'status',
          label: 'الحالة',
          render: (row) => (row.qty <= 0 ? badge('خلص', 'danger') : badge('قرب يخلص', 'warn')),
        },
      ],
      rows: data.lowStock.slice(0, 6),
      empty: 'كل الأصناف فوق حد الطلب',
    }),
  });

  const expiryCard = card({
    title: 'قرب انتهاء الصلاحية',
    subtitle: `خلال ${state.settings.expiryAlertDays} يوم`,
    flush: true,
    body: table({
      columns: [
        {
          key: 'name',
          label: 'الصنف',
          render: (row) => h('div', {}, h('div', { class: 't-strong', text: row.product.name }), h('div', { class: 't-muted', text: `صلاحية ${fmtDate(row.product.expiryDate)}` })),
        },
        { key: 'qty', label: 'المتاح', align: 'end', render: (row) => row.qty },
        {
          key: 'days',
          label: 'باقي',
          align: 'end',
          render: (row) => badge(row.days <= 0 ? 'منتهي' : `${row.days} يوم`, row.days <= 7 ? 'danger' : 'warn'),
        },
      ],
      rows: data.expiring.slice(0, 6),
      empty: 'مفيش أصناف قرب انتهاء الصلاحية',
    }),
  });

  container.append(h('div', { class: 'grid grid--even' }, lowStockCard, expiryCard));

  const recent = state.sales
    .filter((sale) => sale.status === 'paid')
    .slice()
    .sort((a, b) => new Date(b.datetime) - new Date(a.datetime))
    .slice(0, 6);

  container.append(
    card({
      title: 'آخر الفواتير',
      flush: true,
      actions: h('button', { class: 'btn btn--sm', onclick: () => ctx.navigate('pos') }, 'بيع جديد'),
      body: table({
        columns: [
          { key: 'number', label: 'الفاتورة', render: (row) => h('strong', { text: row.number }) },
          { key: 'time', label: 'الوقت', render: (row) => fmtTime(row.datetime) },
          { key: 'items', label: 'القطع', align: 'end', render: (row) => row.lines.reduce((sum, line) => sum + line.qty, 0) },
          {
            key: 'method',
            label: 'الدفع',
            render: (row) => badge(row.paymentMethod === 'cash' ? 'كاش' : row.paymentMethod === 'visa' ? 'فيزا' : 'محفظة', 'info'),
          },
          { key: 'total', label: 'الإجمالي', align: 'end', render: (row) => h('strong', { text: money(row.total, currency) }) },
        ],
        rows: recent,
        empty: 'مفيش فواتير لسه',
      }),
    }),
  );
}
