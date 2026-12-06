/* المصروفات والخزينة: تسجيل مصروفات يومية ومتابعتها. */

import { getState } from '../core/store.js';
import { addExpense, deleteExpense, EXPENSE_TYPES } from '../core/actions.js';
import { expensesBetween, expensesByType, rangeStats } from '../core/calc.js';
import { money, fmtDate, todayKey, toNumber } from '../core/format.js';
import { h, card, table, badge, toast, attempt, field, pageHeader, statCard, confirmDialog } from '../ui/components.js';
import { iconElement } from '../ui/icons.js';

export function expensesPage(container) {
  const state = getState();
  const currency = state.settings.currency;
  const today = todayKey();
  const monthStart = `${today.slice(0, 7)}-01`;
  const todayStats = rangeStats(state, today, today);
  const monthStats = rangeStats(state, monthStart, today);
  const monthExpenses = expensesBetween(state, monthStart, today);
  const byType = expensesByType(state, monthStart, today);

  const typeSelect = h('select', { class: 'select' }, ...EXPENSE_TYPES.map((type) => h('option', { value: type, text: type })));
  const amountInput = h('input', { class: 'input', type: 'number', step: '0.5', placeholder: '0' });
  const noteInput = h('input', { class: 'input', placeholder: 'بيان المصروف' });
  const dateInput = h('input', { class: 'input', type: 'date', value: today });

  const submit = () => {
    const result = attempt(() =>
      addExpense({
        type: typeSelect.value,
        amount: toNumber(amountInput.value),
        note: noteInput.value,
        datetime: dateInput.value ? new Date(`${dateInput.value}T12:00:00`).toISOString() : new Date().toISOString(),
      }),
    );
    if (result) {
      amountInput.value = '';
      noteInput.value = '';
      toast('اتسجل المصروف');
    }
  };

  amountInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') submit();
  });

  container.append(
    pageHeader({ title: 'المصروفات والخزينة', subtitle: `${monthExpenses.length} مصروف هذا الشهر` }),
    h(
      'div',
      { class: 'grid grid--stats' },
      statCard({ label: 'مصروفات اليوم', value: money(todayStats.expenses, currency), icon: 'wallet', tone: 'warn' }),
      statCard({ label: 'مصروفات الشهر', value: money(monthStats.expenses, currency), icon: 'wallet' }),
      statCard({ label: 'مبيعات الشهر', value: money(monthStats.revenue, currency), icon: 'money', tone: 'primary' }),
      statCard({
        label: 'صافي الشهر',
        value: money(monthStats.netProfit, currency),
        hint: 'بعد تكلفة البضاعة والمصروفات',
        icon: 'chart',
        tone: monthStats.netProfit < 0 ? 'danger' : 'accent',
      }),
    ),
    card({
      title: 'تسجيل مصروف',
      body: h(
        'div',
        {},
        h('div', { class: 'form-grid' }, field('النوع', typeSelect), field('المبلغ', amountInput), field('البيان', noteInput), field('التاريخ', dateInput)),
        h('div', { class: 'toolbar mt-12' }, h('div', { class: 'spacer' }), h('button', { class: 'btn btn--primary', type: 'button', onclick: submit }, iconElement('plus'), 'إضافة المصروف')),
      ),
    }),
    h(
      'div',
      { class: 'grid grid--2' },
      card({
        title: 'مصروفات الشهر حسب النوع',
        flush: true,
        body: table({
          columns: [
            { key: 'type', label: 'النوع' },
            { key: 'amount', label: 'الإجمالي', align: 'end', render: (row) => h('strong', { text: money(row.amount, currency) }) },
          ],
          rows: byType,
          empty: 'مفيش مصروفات هذا الشهر',
        }),
      }),
      card({
        title: 'آخر المصروفات',
        flush: true,
        body: table({
          columns: [
            { key: 'datetime', label: 'التاريخ', render: (row) => fmtDate(row.datetime) },
            { key: 'type', label: 'النوع', render: (row) => badge(row.type, 'info') },
            { key: 'note', label: 'البيان', render: (row) => h('span', { class: 'small muted', text: row.note || '—' }) },
            { key: 'amount', label: 'المبلغ', align: 'end', render: (row) => money(row.amount, currency) },
            {
              key: 'actions',
              label: '',
              render: (row) =>
                h(
                  'button',
                  {
                    class: 'btn btn--sm btn--ghost',
                    type: 'button',
                    title: 'حذف',
                    onclick: async () => {
                      const confirmed = await confirmDialog({
                        title: 'حذف مصروف',
                        message: `تحذف مصروف ${row.type} بقيمة ${money(row.amount, currency)}؟`,
                        confirmText: 'حذف',
                        danger: true,
                      });
                      if (confirmed && attempt(() => deleteExpense(row.id))) toast('اتحذف المصروف');
                    },
                  },
                  iconElement('trash'),
                ),
            },
          ],
          rows: monthExpenses.slice(0, 8),
          empty: 'مفيش مصروفات هذا الشهر',
        }),
      }),
    ),
  );
}
