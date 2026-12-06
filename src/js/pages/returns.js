/* المرتجعات: إرجاع أصناف من فاتورة، وكل سطر يتحدد يرجع للمخزون ولا تالف. */

import { getState } from '../core/store.js';
import { createReturn, deleteReturn, returnedQty } from '../core/actions.js';
import { rangeStats, returnsBetween, productById } from '../core/calc.js';
import { money, fmtDateTime, todayKey, toNumber } from '../core/format.js';
import { h, card, table, badge, toast, attempt, field, pageHeader, statCard, confirmDialog } from '../ui/components.js';
import { iconElement } from '../ui/icons.js';

export function returnsPage(container) {
  const state = getState();
  const currency = state.settings.currency;
  const today = todayKey();
  const monthStart = `${today.slice(0, 7)}-01`;
  const todayStats = rangeStats(state, today, today);
  const monthStats = rangeStats(state, monthStart, today);
  const monthReturns = returnsBetween(state, monthStart, today);

  const invoiceInput = h('input', { class: 'input', placeholder: 'رقم الفاتورة مثال INV-0003' });
  const noteInput = h('input', { class: 'input', placeholder: 'سبب الإرجاع (اختياري)' });
  const refundSelect = h(
    'select',
    { class: 'select' },
    h('option', { value: 'cash', text: 'رد المبلغ كاش' }),
    h('option', { value: 'none', text: 'بدون رد مبلغ (استبدال)' }),
  );
  const linesBox = h('div', { class: 'mt-12' });
  const picked = new Map();
  let currentSale = null;

  function renderLines() {
    linesBox.innerHTML = '';
    if (!currentSale) return;
    const returned = returnedQty(state, currentSale.id);
    const rows = currentSale.lines.map((line) => {
      const already = returned.get(line.productId) || 0;
      const remaining = Math.max(0, line.qty - already);
      const qtyInput = h('input', { class: 'input input--qty', type: 'number', min: '0', max: String(remaining), step: '1', value: picked.get(line.productId)?.qty ?? 0, style: { width: '76px' } });
      const restockSelect = h(
        'select',
        { class: 'select', style: { minWidth: '132px' } },
        h('option', { value: 'stock', text: 'يرجع للمخزون' }),
        h('option', { value: 'damaged', text: 'تالف' }),
      );
      if (picked.get(line.productId)?.restock === false) restockSelect.value = 'damaged';
      const valueCell = h('td', { class: 'num', text: money(0, currency) });
      const refreshValue = () => {
        const qty = Math.min(Math.max(0, toNumber(qtyInput.value)), remaining);
        valueCell.textContent = money(qty * line.price, currency);
      };
      refreshValue();
      qtyInput.addEventListener('input', () => {
        picked.set(line.productId, { qty: Math.min(toNumber(qtyInput.value), remaining), restock: restockSelect.value !== 'damaged' });
        refreshValue();
      });
      restockSelect.addEventListener('change', () => {
        const current = picked.get(line.productId) || { qty: toNumber(qtyInput.value) };
        picked.set(line.productId, { qty: current.qty, restock: restockSelect.value !== 'damaged' });
      });
      return h(
        'tr',
        {},
        h('td', {}, h('div', { text: line.name }), h('div', { class: 'small muted', text: `سعر ${money(line.price, currency)}` })),
        h('td', { class: 'num', text: String(line.qty) }),
        h('td', { class: 'num', text: already ? String(already) : '—' }),
        h('td', {}, qtyInput),
        h('td', {}, restockSelect),
        valueCell,
      );
    });

    linesBox.append(
      h('div', { class: 'small muted', text: `فاتورة ${currentSale.number} — ${fmtDateTime(currentSale.datetime)} — الإجمالي ${money(currentSale.total, currency)}` }),
      h(
        'div',
        { class: 'table-wrap mt-12' },
        h(
          'table',
          { class: 'table' },
          h('thead', {}, h('tr', {}, ['الصنف', 'المباع', 'مرتجع قبل كده', 'كمية الإرجاع', 'المصير', 'قيمة الإرجاع'].map((label) => h('th', { text: label })))),
          h('tbody', {}, ...rows),
        ),
      ),
    );
  }

  function loadSale() {
    const query = invoiceInput.value.trim().toUpperCase();
    const sale = state.sales.find((item) => item.status === 'paid' && (String(item.number).toUpperCase() === query || item.id === query));
    if (!sale) {
      currentSale = null;
      picked.clear();
      linesBox.innerHTML = '';
      toast('مفيش فاتورة بالرقم ده', 'error');
      return;
    }
    currentSale = sale;
    picked.clear();
    renderLines();
  }

  invoiceInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') loadSale();
  });

  const confirmReturn = () => {
    if (!currentSale) {
      toast('حمّل الفاتورة الأول', 'error');
      return;
    }
    const lines = [...picked.entries()]
      .filter(([, value]) => value.qty > 0)
      .map(([productId, value]) => ({ productId, qty: value.qty, restock: value.restock !== false }));
    if (!lines.length) {
      toast('حدد كمية الإرجاع لصنف واحد على الأقل', 'error');
      return;
    }
    const result = attempt(() =>
      createReturn({ saleId: currentSale.id, lines, refundMethod: refundSelect.value, note: noteInput.value }),
    );
    if (result) {
      toast(`اتسجل المرتجع ${result.number} — ${money(result.total, currency)}`);
      currentSale = null;
      picked.clear();
      invoiceInput.value = '';
      noteInput.value = '';
      linesBox.innerHTML = '';
    }
  };

  const monthRows = monthReturns
    .slice()
    .sort((a, b) => new Date(b.datetime) - new Date(a.datetime))
    .map((doc) => ({
      ...doc,
      items: doc.lines.reduce((sum, line) => sum + line.qty, 0),
      damaged: doc.lines.filter((line) => !line.restock).reduce((sum, line) => sum + line.qty, 0),
    }));

  container.append(
    pageHeader({ title: 'المرتجعات', subtitle: `${monthReturns.length} مرتجع هذا الشهر` }),
    h(
      'div',
      { class: 'grid grid--stats' },
      statCard({ label: 'مرتجعات اليوم', value: money(todayStats.returnsTotal, currency), hint: `${todayStats.returnsCount} مرتجع`, icon: 'refresh', tone: 'warn' }),
      statCard({ label: 'مرتجعات الشهر', value: money(monthStats.returnsTotal, currency), hint: `${monthStats.returnsCount} مرتجع`, icon: 'refresh' }),
      statCard({ label: 'صافي مبيعات الشهر', value: money(monthStats.netRevenue, currency), hint: `بعد خصم ${money(monthStats.returnsTotal, currency)} مرتجعات`, icon: 'money', tone: 'primary' }),
      statCard({
        label: 'صافي ربح الشهر',
        value: money(monthStats.netProfit, currency),
        hint: 'بعد المرتجعات والمصروفات',
        icon: 'chart',
        tone: monthStats.netProfit < 0 ? 'danger' : 'accent',
      }),
    ),
    card({
      title: 'مرتجع جديد',
      body: [
        h(
          'div',
          { class: 'form-grid' },
          field('رقم الفاتورة', invoiceInput, 'اكتب رقم الفاتورة واضغط Enter أو «تحميل»'),
          field('رد المبلغ', refundSelect),
          field('ملاحظة', noteInput),
          h('div', { style: { display: 'flex', alignItems: 'flex-end' } }, h('button', { class: 'btn', type: 'button', onclick: loadSale }, iconElement('search'), 'تحميل الفاتورة')),
        ),
        linesBox,
        h(
          'div',
          { class: 'toolbar mt-12' },
          h('p', { class: 'small muted', style: { margin: '0' } }, 'الأصناف اللي ترجع للمخزون بتزيد الكمية تلقائيًا. التالف بيخصم من الربح من غير ما يرجع للمخزون.'),
          h('div', { class: 'spacer' }),
          h('button', { class: 'btn btn--primary', type: 'button', onclick: confirmReturn }, iconElement('check'), 'تسجيل المرتجع'),
        ),
      ],
    }),
    card({
      title: 'مرتجعات الشهر',
      flush: true,
      body: table({
        columns: [
          { key: 'number', label: 'الرقم', render: (row) => h('strong', { text: row.number }) },
          { key: 'datetime', label: 'التاريخ', render: (row) => h('span', { text: fmtDateTime(row.datetime) }) },
          { key: 'saleNumber', label: 'الفاتورة', render: (row) => h('span', { text: row.saleNumber || '—' }) },
          { key: 'items', label: 'القطع', align: 'end', render: (row) => h('span', { text: String(row.items) }) },
          { key: 'damaged', label: 'تالف', align: 'end', render: (row) => (row.damaged ? badge(`${row.damaged}`, 'warn') : h('span', { class: 'muted', text: '—' })) },
          { key: 'total', label: 'القيمة', align: 'end', render: (row) => h('strong', { text: money(row.total, currency) }) },
          { key: 'refund', label: 'رد المبلغ', render: (row) => h('span', { text: row.refundMethod === 'cash' ? 'كاش' : 'بدون رد' }) },
          {
            key: 'actions',
            label: '',
            align: 'end',
            render: (row) =>
              h(
                'button',
                {
                  class: 'btn btn--sm btn--ghost btn--icon',
                  type: 'button',
                  title: 'حذف المرتجع',
                  onclick: async () => {
                    const confirmed = await confirmDialog({
                      title: 'حذف مرتجع',
                      message: `هيتشال المرتجع ${row.number} وحركات المخزون اللي اتولدت منه. متأكد؟`,
                      confirmText: 'حذف',
                      danger: true,
                    });
                    if (confirmed && attempt(() => deleteReturn(row.id))) toast('اتحذف المرتجع');
                  },
                },
                iconElement('trash'),
              ),
          },
        ],
        rows: monthRows,
        empty: 'مفيش مرتجعات الشهر ده',
      }),
    }),
  );
}
