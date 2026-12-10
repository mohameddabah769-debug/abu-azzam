/* المشتريات: فواتير شراء بتزوّد المخزون وتحدّث متوسط التكلفة وتواريخ الصلاحية. */

import { getState } from '../core/store.js';
import { createPurchase } from '../core/actions.js';
import { supplierName, qtyMap, supplierTotals } from '../core/calc.js';
import { money, fmtDate, toNumber, dateKey } from '../core/format.js';
import { h, card, table, badge, modal, toast, attempt, field, pageHeader, statCard } from '../ui/components.js';
import { iconElement } from '../ui/icons.js';

export function purchasesPage(container) {
  const state = getState();
  const currency = state.settings.currency;
  const purchases = state.purchases.slice().sort((a, b) => new Date(b.datetime) - new Date(a.datetime));
  const totalPurchases = purchases.reduce((sum, purchase) => sum + purchase.total, 0);
  // المستحق = أرصدة الموردين بعد خصم كل الدفعات (مش مدفوعات الفواتير بس)
  const totalDue = state.suppliers.reduce((sum, supplier) => sum + supplierTotals(state, supplier.id).balance, 0);

  container.append(
    pageHeader({
      title: 'المشتريات',
      subtitle: `${purchases.length} فاتورة — إجمالي ${money(totalPurchases, currency)}`,
      actions: [h('button', { class: 'btn btn--primary', type: 'button', onclick: () => purchaseModal() }, iconElement('plus'), 'فاتورة مشتريات')],
    }),
    h(
      'div',
      { class: 'grid grid--stats' },
      statCard({ label: 'إجمالي المشتريات', value: money(totalPurchases, currency), icon: 'truck', tone: 'primary' }),
      statCard({ label: 'المستحق للموردين', value: money(totalDue, currency), icon: 'wallet', tone: totalDue > 0 ? 'warn' : '' }),
      statCard({ label: 'أصناف في المخزن', value: `${state.products.length}`, icon: 'box' }),
    ),
    card({
      title: 'فواتير المشتريات',
      flush: true,
      body: table({
        columns: [
          { key: 'number', label: 'الفاتورة', render: (purchase) => h('strong', { text: purchase.number }) },
          { key: 'datetime', label: 'التاريخ', render: (purchase) => fmtDate(purchase.datetime) },
          { key: 'supplier', label: 'المورد', render: (purchase) => supplierName(state, purchase.supplierId) },
          { key: 'items', label: 'أصناف', align: 'end', render: (purchase) => purchase.lines.length },
          { key: 'total', label: 'الإجمالي', align: 'end', render: (purchase) => money(purchase.total, currency) },
          { key: 'paid', label: 'مدفوع', align: 'end', render: (purchase) => money(purchase.paid, currency) },
          {
            key: 'due',
            label: 'الحالة',
            align: 'end',
            render: (purchase) => (purchase.due > 0 ? badge(`آجل ${money(purchase.due, currency)}`, 'warn') : badge('مسددة', 'ok')),
          },
          {
            key: 'actions',
            label: '',
            render: (purchase) => h('button', { class: 'btn btn--sm btn--ghost', type: 'button', onclick: () => detailModal(purchase) }, 'تفاصيل'),
          },
        ],
        rows: purchases,
        empty: 'مفيش فواتير مشتريات لسه',
      }),
    }),
  );

  function detailModal(purchase) {
    const dialog = modal({
      title: `فاتورة مشتريات ${purchase.number}`,
      wide: true,
      body: [
        h('div', { class: 'toolbar' },
          h('span', { class: 'small muted', text: `المورد: ${supplierName(state, purchase.supplierId)}` }),
          h('div', { class: 'spacer' }),
          h('span', { class: 'small muted', text: fmtDate(purchase.datetime) }),
        ),
        table({
          columns: [
            { key: 'name', label: 'الصنف' },
            { key: 'qty', label: 'الكمية', align: 'end' },
            { key: 'cost', label: 'سعر الشراء', align: 'end', render: (line) => money(line.cost, currency) },
            { key: 'total', label: 'الإجمالي', align: 'end', render: (line) => money(line.qty * line.cost, currency) },
            { key: 'expiry', label: 'الصلاحية', render: (line) => (line.expiryDate ? fmtDate(line.expiryDate) : '—') },
          ],
          rows: purchase.lines,
        }),
        h('div', { class: 'row-line row-line--total' }, h('span', { text: 'إجمالي الفاتورة' }), h('strong', { text: money(purchase.total, currency) })),
        h('div', { class: 'row-line' }, h('span', { text: 'المدفوع' }), h('span', { text: money(purchase.paid, currency) })),
        h('div', { class: 'row-line' }, h('span', { text: 'المتبقي' }), h('span', { text: money(purchase.due, currency) })),
      ],
      footer: [h('button', { class: 'btn', type: 'button', onclick: () => dialog.close() }, 'إغلاق')],
    });
  }

  function purchaseModal() {
    const available = qtyMap(state);
    const supplierSelect = h(
      'select',
      { class: 'select' },
      ...state.suppliers.map((supplier) => h('option', { value: supplier.id, text: supplier.name })),
    );
    const linesHost = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px' } });
    const totalLabel = h('strong', { class: 'mono-num', text: money(0, currency) });
    const paidInput = h('input', { class: 'input', type: 'number', step: '0.5', value: '0' });
    const notesInput = h('input', { class: 'input', placeholder: 'ملاحظة على الفاتورة (اختياري)' });

    const rows = [];

    const recalc = () => {
      const total = rows.reduce((sum, row) => sum + toNumber(row.qty.value) * toNumber(row.cost.value), 0);
      totalLabel.textContent = money(total, currency);
    };

    const addRow = () => {
      const productSelect = h(
        'select',
        { class: 'select' },
        ...state.products.map((product) => h('option', { value: product.id, text: `${product.name} — متاح ${available.get(product.id) || 0}` })),
      );
      const qtyInput = h('input', { class: 'input', type: 'number', min: '1', step: '1', value: '1' });
      const costInput = h('input', { class: 'input', type: 'number', step: '0.01', value: String(state.products[0] ? state.products[0].cost : 0) });
      const expiryInput = h('input', { class: 'input', type: 'date' });
      const rowEl = h(
        'div',
        { class: 'form-grid', style: { gridTemplateColumns: '1.6fr .7fr .7fr .9fr auto', alignItems: 'end' } },
        productSelect,
        qtyInput,
        costInput,
        expiryInput,
        h('button', { class: 'btn btn--ghost btn--sm', type: 'button', title: 'حذف السطر', onclick: () => { rowEl.remove(); const index = rows.findIndex((row) => row.el === rowEl); if (index > -1) rows.splice(index, 1); recalc(); } }, iconElement('x')),
      );
      const row = { el: rowEl, productSelect, qty: qtyInput, cost: costInput, expiry: expiryInput };
      rows.push(row);

      productSelect.addEventListener('change', () => {
        const product = state.products.find((item) => item.id === productSelect.value);
        if (product) costInput.value = String(product.cost);
        recalc();
      });
      qtyInput.addEventListener('input', recalc);
      costInput.addEventListener('input', recalc);
      linesHost.append(rowEl);
      recalc();
    };

    addRow();

    const dialog = modal({
      title: 'فاتورة مشتريات جديدة',
      wide: true,
      body: [
        field('المورد', supplierSelect),
        h('div', { class: 'section-title', text: 'الأصناف' }),
        linesHost,
        h('button', { class: 'btn btn--sm', type: 'button', onclick: addRow }, iconElement('plus'), 'سطر جديد'),
        h('div', { class: 'row-line row-line--total' }, h('span', { text: 'الإجمالي' }), totalLabel),
        h('div', { class: 'form-grid' }, field('المدفوع الآن', paidInput, 'سيبها صفر لو الفاتورة آجلة'), field('ملاحظات', notesInput)),
      ],
      footer: [
        h(
          'button',
          {
            class: 'btn btn--primary',
            type: 'button',
            onclick: () => {
              const lines = rows.map((row) => ({
                productId: row.productSelect.value,
                qty: toNumber(row.qty.value),
                cost: toNumber(row.cost.value),
                expiryDate: row.expiry.value ? new Date(`${row.expiry.value}T12:00:00`).toISOString() : null,
              }));
              const result = attempt(() => createPurchase({ supplierId: supplierSelect.value, lines, paid: toNumber(paidInput.value), notes: notesInput.value }));
              if (result) {
                dialog.close();
                toast(`اتسجلت ${result.number} — ${money(result.total, currency)}`);
              }
            },
          },
          'حفظ الفاتورة',
        ),
        h('button', { class: 'btn', type: 'button', onclick: () => dialog.close() }, 'إلغاء'),
      ],
    });
  }
}
