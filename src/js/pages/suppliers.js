/* الموردين: الأرصدة الآجلة، المدفوعات، وكشف حساب مختصر. */

import { getState } from '../core/store.js';
import { addSupplier, updateSupplier, addSupplierPayment } from '../core/actions.js';
import { supplierTotals } from '../core/calc.js';
import { money, fmtDate, fmtDateTime, toNumber } from '../core/format.js';
import { h, card, table, badge, modal, toast, attempt, field, pageHeader, statCard } from '../ui/components.js';
import { iconElement } from '../ui/icons.js';

export function suppliersPage(container) {
  const state = getState();
  const currency = state.settings.currency;
  const totals = state.suppliers.map((supplier) => ({ supplier, ...supplierTotals(state, supplier.id) }));
  const totalBalance = totals.reduce((sum, row) => sum + row.balance, 0);

  container.append(
    pageHeader({
      title: 'الموردين',
      subtitle: `${state.suppliers.length} مورد — إجمالي المستحق ${money(totalBalance, currency)}`,
      actions: [h('button', { class: 'btn btn--primary', type: 'button', onclick: () => supplierModal() }, iconElement('plus'), 'مورد جديد')],
    }),
    h(
      'div',
      { class: 'grid grid--stats' },
      statCard({ label: 'إجمالي المشتريات', value: money(totals.reduce((sum, row) => sum + row.total, 0), currency), icon: 'truck', tone: 'primary' }),
      statCard({ label: 'المدفوع', value: money(totals.reduce((sum, row) => sum + row.paid, 0), currency), icon: 'check' }),
      statCard({ label: 'المستحق الآجل', value: money(totalBalance, currency), icon: 'wallet', tone: totalBalance > 0 ? 'warn' : '' }),
    ),
    card({
      title: 'أرصدة الموردين',
      flush: true,
      body: table({
        columns: [
          {
            key: 'name',
            label: 'المورد',
            render: (row) => h('div', {}, h('div', { class: 't-strong', text: row.supplier.name }), h('div', { class: 't-muted', text: row.supplier.phone || 'بدون رقم' })),
          },
          { key: 'count', label: 'فواتير', align: 'end', render: (row) => row.purchases.length },
          { key: 'total', label: 'المشتريات', align: 'end', render: (row) => money(row.total, currency) },
          { key: 'paid', label: 'المدفوع', align: 'end', render: (row) => money(row.paid, currency) },
          {
            key: 'balance',
            label: 'المستحق',
            align: 'end',
            render: (row) => h('strong', { style: { color: row.balance > 0 ? 'var(--warn)' : 'var(--ok)' }, text: money(row.balance, currency) }),
          },
          {
            key: 'actions',
            label: '',
            render: (row) =>
              h(
                'div',
                { class: 'flex' },
                h('button', { class: 'btn btn--sm', type: 'button', onclick: () => paymentModal(row.supplier) }, 'دفع'),
                h('button', { class: 'btn btn--sm btn--ghost', type: 'button', onclick: () => statementModal(row) }, 'كشف'),
                h('button', { class: 'btn btn--sm btn--ghost', type: 'button', title: 'تعديل', onclick: () => supplierModal(row.supplier) }, iconElement('edit')),
              ),
          },
        ],
        rows: totals,
        empty: 'مفيش موردين مسجلين',
      }),
    }),
  );

  function supplierModal(supplier = null) {
    const isEdit = Boolean(supplier);
    const nameInput = h('input', { class: 'input', value: supplier ? supplier.name : '' });
    const phoneInput = h('input', { class: 'input', value: supplier ? supplier.phone : '', placeholder: '01xxxxxxxxx' });
    const notesInput = h('input', { class: 'input', value: supplier ? supplier.notes : '', placeholder: 'نوع التوريد أو مواعيده' });

    const dialog = modal({
      title: isEdit ? 'تعديل مورد' : 'مورد جديد',
      body: [field('اسم المورد', nameInput), field('رقم التليفون', phoneInput), field('ملاحظات', notesInput)],
      footer: [
        h(
          'button',
          {
            class: 'btn btn--primary',
            type: 'button',
            onclick: () => {
              const payload = { name: nameInput.value, phone: phoneInput.value, notes: notesInput.value };
              const result = isEdit ? attempt(() => updateSupplier(supplier.id, payload)) : attempt(() => addSupplier(payload));
              if (result) {
                dialog.close();
                toast(isEdit ? 'اتعدّل المورد' : 'اتضاف المورد');
              }
            },
          },
          isEdit ? 'حفظ' : 'إضافة',
        ),
        h('button', { class: 'btn', type: 'button', onclick: () => dialog.close() }, 'إلغاء'),
      ],
    });
    setTimeout(() => nameInput.focus(), 30);
  }

  function paymentModal(supplier) {
    const balance = supplierTotals(state, supplier.id).balance;
    const amountInput = h('input', { class: 'input', type: 'number', step: '0.5', value: String(balance > 0 ? balance : '') });
    const methodSelect = h(
      'select',
      { class: 'select' },
      h('option', { value: 'cash', text: 'كاش' }),
      h('option', { value: 'visa', text: 'فيزا' }),
      h('option', { value: 'wallet', text: 'محفظة إلكترونية' }),
    );
    const noteInput = h('input', { class: 'input', placeholder: 'ملاحظة (اختياري)' });

    const dialog = modal({
      title: `دفعة لمورد — ${supplier.name}`,
      body: [h('div', { class: 'row-line' }, h('span', { text: 'المستحق الحالي' }), h('strong', { text: money(balance, currency) })), field('المبلغ', amountInput), field('طريقة الدفع', methodSelect), field('ملاحظة', noteInput)],
      footer: [
        h(
          'button',
          {
            class: 'btn btn--primary',
            type: 'button',
            onclick: () => {
              const result = attempt(() => addSupplierPayment({ supplierId: supplier.id, amount: toNumber(amountInput.value), method: methodSelect.value, note: noteInput.value }));
              if (result) {
                dialog.close();
                toast('اتسجلت الدفعة');
              }
            },
          },
          'تسجيل الدفعة',
        ),
        h('button', { class: 'btn', type: 'button', onclick: () => dialog.close() }, 'إلغاء'),
      ],
    });
  }

  function statementModal(row) {
    const { supplier, purchases, total, paid, balance } = row;
    const payments = state.supplierPayments.filter((payment) => payment.supplierId === supplier.id);
    const dialog = modal({
      title: `كشف حساب — ${supplier.name}`,
      wide: true,
      body: [
        h('div', { class: 'grid grid--stats' },
          statCard({ label: 'المشتريات', value: money(total, currency), icon: 'truck' }),
          statCard({ label: 'المدفوع', value: money(paid, currency), icon: 'check' }),
          statCard({ label: 'المستحق', value: money(balance, currency), icon: 'wallet', tone: balance > 0 ? 'warn' : '' }),
        ),
        h('div', { class: 'section-title', text: 'فواتير المشتريات' }),
        table({
          columns: [
            { key: 'number', label: 'الفاتورة' },
            { key: 'datetime', label: 'التاريخ', render: (purchase) => fmtDate(purchase.datetime) },
            { key: 'total', label: 'الإجمالي', align: 'end', render: (purchase) => money(purchase.total, currency) },
            { key: 'paid', label: 'مدفوع', align: 'end', render: (purchase) => money(purchase.paid, currency) },
            { key: 'due', label: 'باقي', align: 'end', render: (purchase) => (purchase.due > 0 ? badge(money(purchase.due, currency), 'warn') : badge('مسددة', 'ok')) },
          ],
          rows: purchases,
          empty: 'مفيش فواتير مشتريات',
        }),
        h('div', { class: 'section-title', text: 'المدفوعات' }),
        table({
          columns: [
            { key: 'datetime', label: 'التاريخ', render: (payment) => fmtDateTime(payment.datetime) },
            { key: 'method', label: 'الطريقة', render: (payment) => (payment.method === 'cash' ? 'كاش' : payment.method === 'visa' ? 'فيزا' : 'محفظة') },
            { key: 'note', label: 'ملاحظة' },
            { key: 'amount', label: 'المبلغ', align: 'end', render: (payment) => money(payment.amount, currency) },
          ],
          rows: payments,
          empty: 'مفيش مدفوعات مسجلة',
        }),
      ],
      footer: [h('button', { class: 'btn', type: 'button', onclick: () => dialog.close() }, 'إغلاق')],
    });
  }
}
