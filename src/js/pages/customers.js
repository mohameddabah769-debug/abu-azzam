/* العملاء والآجل: رصيد كل عميل، حد ائتمان اختياري، وتحصيل دفعات. */

import { getState } from '../core/store.js';
import { addCustomer, updateCustomer, addCustomerPayment } from '../core/actions.js';
import { customerBalance, customerCredit, customerPaid, totalReceivables } from '../core/calc.js';
import { money, fmtDateTime, toNumber } from '../core/format.js';
import { h, card, table, badge, toast, attempt, field, modal, pageHeader, statCard, confirmDialog } from '../ui/components.js';
import { iconElement } from '../ui/icons.js';

export function customersPage(container) {
  const state = getState();
  const currency = state.settings.currency;
  const customers = (state.customers || []).slice().sort((a, b) => customerBalance(state, b.id) - customerBalance(state, a.id));

  const nameInput = h('input', { class: 'input', placeholder: 'اسم العميل' });
  const phoneInput = h('input', { class: 'input', placeholder: 'رقم التليفون (اختياري)', dir: 'ltr' });
  const limitInput = h('input', { class: 'input', type: 'number', min: '0', step: '50', placeholder: 'بدون حد' });

  const submit = () => {
    const result = attempt(() => addCustomer({ name: nameInput.value, phone: phoneInput.value, limit: limitInput.value }));
    if (result) {
      toast(`اتضاف العميل ${result.name}`);
      nameInput.value = '';
      phoneInput.value = '';
      limitInput.value = '';
    }
  };

  function invoiceDetail(sale, customer) {
    const currency = state.settings.currency;
    const dialog = modal({
      title: `فاتورة ${sale.number}`,
      wide: true,
      body: [
        h(
          'div',
          { class: 'invoice-head' },
          h('div', {}, h('div', { class: 'small muted', text: 'العميل' }), h('strong', { text: customer.name })),
          h('div', {}, h('div', { class: 'small muted', text: 'التاريخ' }), h('strong', { text: fmtDateTime(sale.datetime) })),
          h('div', {}, h('div', { class: 'small muted', text: 'طريقة الدفع' }), h('strong', { text: sale.status === 'credit' ? 'آجل' : sale.paymentMethod === 'cash' ? 'كاش' : sale.paymentMethod === 'visa' ? 'فيزا' : 'محفظة' })),
        ),
        table({
          columns: [
            { key: 'name', label: 'الصنف' },
            { key: 'qty', label: 'الكمية', align: 'end', render: (row) => h('span', { text: String(row.qty) }) },
            { key: 'price', label: 'السعر', align: 'end', render: (row) => h('span', { text: money(row.price, currency) }) },
            { key: 'total', label: 'الإجمالي', align: 'end', render: (row) => h('strong', { text: money(row.qty * row.price - (row.discount || 0), currency) }) },
          ],
          rows: sale.lines.map((line) => ({ ...line, name: line.name || 'صنف' })),
          footer: [
            h('strong', { text: 'الإجمالي' }),
            `${sale.lines.reduce((sum, line) => sum + line.qty, 0)} قطعة`,
            sale.discount ? `خصم ${money(sale.discount, currency)}` : '',
            h('strong', { text: money(sale.total, currency) }),
          ],
        }),
      ],
      footer: [h('button', { class: 'btn', type: 'button', onclick: () => dialog.close() }, 'إغلاق')],
    });
  }

  function statement(customer) {
    const sales = state.sales.filter((sale) => sale.customerId === customer.id);
    const payments = (state.customerPayments || []).filter((payment) => payment.customerId === customer.id);
    const rows = [
      ...sales.map((sale) => ({
        datetime: sale.datetime,
        label: `فاتورة ${sale.number} — ${sale.lines.length} صنف / ${sale.lines.reduce((sum, line) => sum + line.qty, 0)} قطعة`,
        amount: sale.total,
        kind: 'debit',
        sale,
        note: '',
      })),
      ...payments.map((payment) => ({
        datetime: payment.datetime,
        label: 'تحصيل',
        amount: payment.amount,
        kind: 'credit',
        sale: null,
        note: payment.note || '',
        method: payment.method === 'visa' ? 'فيزا' : payment.method === 'wallet' ? 'محفظة' : 'كاش',
      })),
    ].sort((a, b) => new Date(b.datetime) - new Date(a.datetime));

    const dialog = modal({
      title: `كشف حساب ${customer.name}`,
      wide: true,
      body: [
        h('div', { class: 'grid grid--stats' }, statCard({ label: 'إجمالي الآجل', value: money(customerCredit(state, customer.id), currency), icon: 'receipt' }), statCard({ label: 'إجمالي المدفوع', value: money(customerPaid(state, customer.id), currency), icon: 'money' }), statCard({ label: 'الباقي عليه', value: money(customerBalance(state, customer.id), currency), icon: 'wallet', tone: customerBalance(state, customer.id) > 0 ? 'warn' : 'accent' })),
        table({
          columns: [
            { key: 'datetime', label: 'التاريخ', render: (row) => h('span', { text: fmtDateTime(row.datetime) }) },
            {
              key: 'label',
              label: 'البيان',
              render: (row) =>
                row.sale
                  ? h('button', { class: 'link-btn', type: 'button', onclick: () => invoiceDetail(row.sale, customer) }, row.label, h('span', { class: 'link-btn__hint', text: 'افتح الفاتورة' }))
                  : h('div', {}, h('div', { text: `${row.label} — ${row.method || 'كاش'}` }), row.note ? h('div', { class: 'small muted', text: row.note }) : null),
            },
            { key: 'amount', label: 'المبلغ', align: 'end', render: (row) => h('strong', { class: row.kind === 'credit' ? 't-ok' : '', text: `${row.kind === 'credit' ? '−' : '+'} ${money(row.amount, currency)}` }) },
          ],
          rows,
          empty: 'مفيش حركات على العميل ده',
        }),
      ],
      footer: [h('button', { class: 'btn', type: 'button', onclick: () => dialog.close() }, 'إغلاق')],
    });
  }

  function collect(customer) {
    const balance = customerBalance(state, customer.id);
    const amountInput = h('input', { class: 'input', type: 'number', min: '0', step: '0.5', value: String(Math.max(0, balance)) });
    const noteInput = h('input', { class: 'input', placeholder: 'ملاحظة (اختياري)' });
    const dialog = modal({
      title: `تحصيل من ${customer.name}`,
      body: [
        h('div', { class: 'row-line' }, h('span', { text: 'الباقي عليه' }), h('strong', { text: money(balance, currency) })),
        field('المبلغ المحصّل', amountInput),
        field('ملاحظة', noteInput),
      ],
      footer: [
        h('button', {
          class: 'btn btn--primary',
          type: 'button',
          onclick: () => {
            const result = attempt(() => addCustomerPayment({ customerId: customer.id, amount: amountInput.value, note: noteInput.value }));
            if (result) {
              toast(`اتحصل ${money(result.amount, currency)}`);
              dialog.close();
            }
          },
        }, 'تسجيل التحصيل'),
        h('button', { class: 'btn', type: 'button', onclick: () => dialog.close() }, 'إلغاء'),
      ],
    });
  }

  function editLimit(customer) {
    const limitField = h('input', { class: 'input', type: 'number', min: '0', step: '50', value: customer.limit === null ? '' : String(customer.limit), placeholder: 'بدون حد' });
    const phoneField = h('input', { class: 'input', value: customer.phone || '', dir: 'ltr' });
    const dialog = modal({
      title: `تعديل ${customer.name}`,
      body: [field('التليفون', phoneField), field('حد الائتمان', limitField, 'سيبه فاضي = بدون حد')],
      footer: [
        h('button', {
          class: 'btn btn--primary',
          type: 'button',
          onclick: () => {
            const limit = limitField.value === '' ? null : toNumber(limitField.value);
            if (attempt(() => updateCustomer(customer.id, { phone: phoneField.value.trim(), limit }))) {
              toast('اتحفظ');
              dialog.close();
            }
          },
        }, 'حفظ'),
        h('button', { class: 'btn', type: 'button', onclick: () => dialog.close() }, 'إلغاء'),
      ],
    });
  }

  container.append(
    pageHeader({ title: 'العملاء والآجل', subtitle: `${customers.length} عميل` }),
    h(
      'div',
      { class: 'grid grid--stats' },
      statCard({ label: 'إجمالي الآجل على العملاء', value: money(totalReceivables(state), currency), icon: 'wallet', tone: totalReceivables(state) > 0 ? 'warn' : 'accent' }),
      statCard({ label: 'عدد العملاء', value: String(customers.length), icon: 'users' }),
      statCard({ label: 'عملاء عليهم رصيد', value: String(customers.filter((customer) => customerBalance(state, customer.id) > 0).length), icon: 'receipt' }),
      statCard({ label: 'تحصيلات الشهر', value: money((state.customerPayments || []).filter((p) => p.datetime.slice(0, 7) === new Date().toISOString().slice(0, 7)).reduce((sum, p) => sum + p.amount, 0), currency), icon: 'money' }),
    ),
    card({
      title: 'عميل جديد',
      body: [
        h('div', { class: 'form-grid' }, field('الاسم', nameInput), field('التليفون', phoneInput), field('حد الائتمان', limitInput, 'اختياري — سيبه فاضي يعني بدون حد')),
        h('div', { class: 'toolbar mt-12' }, h('div', { class: 'spacer' }), h('button', { class: 'btn btn--primary', type: 'button', onclick: submit }, iconElement('plus'), 'إضافة العميل')),
      ],
    }),
    card({
      title: 'العملاء',
      flush: true,
      body: table({
        columns: [
          {
            key: 'name',
            label: 'العميل',
            render: (row) => {
              const lastSale = state.sales.filter((sale) => sale.customerId === row.id).slice().sort((a, b) => new Date(b.datetime) - new Date(a.datetime))[0];
              const lastPayment = (state.customerPayments || []).filter((payment) => payment.customerId === row.id).slice().sort((a, b) => new Date(b.datetime) - new Date(a.datetime))[0];
              return h(
                'div',
                {},
                h('strong', { text: row.name }),
                row.phone ? h('div', { class: 'small muted', text: row.phone }) : null,
                h('div', { class: 'small muted', text: lastSale ? `آخر فاتورة ${lastSale.number} — ${money(lastSale.total, currency)}` : 'مفيش فواتير' }),
                h('div', { class: 'small muted', text: lastPayment ? `آخر دفعة ${money(lastPayment.amount, currency)} — ${fmtDateTime(lastPayment.datetime)}` : 'مفيش دفعات' }),
              );
            },
          },
          { key: 'limit', label: 'حد الائتمان', render: (row) => h('span', { text: row.limit === null ? 'بدون حد' : money(row.limit, currency) }) },
          { key: 'credit', label: 'إجمالي الآجل', align: 'end', render: (row) => h('span', { text: money(customerCredit(state, row.id), currency) }) },
          { key: 'paid', label: 'المدفوع', align: 'end', render: (row) => h('span', { text: money(customerPaid(state, row.id), currency) }) },
          {
            key: 'balance',
            label: 'الباقي عليه',
            align: 'end',
            render: (row) => {
              const balance = customerBalance(state, row.id);
              const over = row.limit !== null && balance > row.limit;
              return h('span', {}, h('strong', { text: money(balance, currency) }), over ? badge('تجاوز الحد', 'danger') : null);
            },
          },
          {
            key: 'actions',
            label: '',
            align: 'end',
            render: (row) =>
              h(
                'div',
                { class: 'toolbar' },
                h('button', { class: 'btn btn--sm', type: 'button', onclick: () => collect(row) }, iconElement('money'), 'تحصيل'),
                h('button', { class: 'btn btn--sm btn--ghost', type: 'button', onclick: () => statement(row) }, 'كشف حساب'),
                h('button', { class: 'btn btn--sm btn--ghost btn--icon', type: 'button', title: 'تعديل', onclick: () => editLimit(row) }, iconElement('edit')),
              ),
          },
        ],
        rows: customers,
        empty: 'مفيش عملاء لسه — ضيف أول عميل من فوق',
      }),
    }),
  );
}
