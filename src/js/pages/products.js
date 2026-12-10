/* المنتجات والمخزون: إضافة وتعديل، جرد، تالف، وطباعة ملصقات باركود. */

import { getState } from '../core/store.js';
import { addProduct, updateProduct, adjustStock, setProductActive } from '../core/actions.js';
import { qtyMap, categoryName } from '../core/calc.js';
import { money, fmtDate, daysUntil, toNumber, dateKey } from '../core/format.js';
import { h, card, table, badge, modal, toast, attempt, field, pageHeader, emptyState } from '../ui/components.js';
import { iconElement } from '../ui/icons.js';
import { printLabels } from '../print/labels.js';

const ui = { query: '', category: 'all', filter: 'all' };

export function productsPage(container, ctx) {
  const state = getState();
  const currency = state.settings.currency;
  const available = qtyMap(state);
  const alertDays = state.settings.expiryAlertDays;

  const rows = state.products
    .filter((product) => (ui.category === 'all' ? true : product.categoryId === ui.category))
    .filter((product) => {
      const qty = available.get(product.id) || 0;
      if (ui.filter === 'low') return qty <= product.minQty;
      if (ui.filter === 'expiring') {
        const days = product.expiryDate ? daysUntil(product.expiryDate) : null;
        return days !== null && days <= alertDays;
      }
      if (ui.filter === 'out') return qty <= 0;
      return true;
    })
    .filter((product) => {
      const term = ui.query.trim().toLowerCase();
      if (!term) return true;
      return product.name.toLowerCase().includes(term) || (product.barcode || '').includes(term);
    })
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name, 'ar'));

  const search = h('input', {
    class: 'input input--search',
    type: 'search',
    placeholder: 'ابحث بالاسم أو الباركود',
    value: ui.query,
    oninput: (event) => { ui.query = event.target.value; rerender(); },
  });

  const categorySelect = h(
    'select',
    {
      class: 'select',
      style: { width: '180px' },
      onchange: (event) => { ui.category = event.target.value; rerender(); },
    },
    h('option', { value: 'all', text: 'كل الأقسام' }),
    ...state.categories.map((category) => h('option', { value: category.id, text: category.name, selected: ui.category === category.id })),
  );

  const filterSeg = h(
    'div',
    { class: 'seg' },
    ...[
      ['all', 'الكل'],
      ['low', 'نواقص'],
      ['expiring', 'قرب الانتهاء'],
      ['out', 'خلص'],
    ].map(([value, label]) =>
      h('button', { class: ui.filter === value ? 'is-active' : '', type: 'button', text: label, onclick: () => { ui.filter = value; rerender(); } }),
    ),
  );

  container.append(
    pageHeader({
      title: 'المنتجات والمخزون',
      subtitle: `${state.products.length} صنف — ${state.categories.length} أقسام`,
      actions: [
        h('button', { class: 'btn', type: 'button', onclick: () => labelsModal() }, iconElement('barcode'), 'ملصقات باركود'),
        h('button', { class: 'btn btn--primary', type: 'button', onclick: () => productModal() }, iconElement('plus'), 'صنف جديد'),
      ],
    }),
    h('div', { class: 'toolbar' }, h('div', { class: 'search' }, iconElement('search'), search), categorySelect, filterSeg, h('div', { class: 'spacer' }), h('span', { class: 'small muted', text: `${rows.length} نتيجة` })),
    card({
      flush: true,
      body: table({
        columns: [
          {
            key: 'name',
            label: 'الصنف',
            render: (product) =>
              h(
                'div',
                {},
                h('div', { class: 't-strong', text: product.name }),
                h('div', { class: 't-muted', text: `${product.barcode || 'بدون باركود'} — ${categoryName(state, product.categoryId)}` }),
              ),
          },
          { key: 'cost', label: 'الشراء', align: 'end', render: (product) => money(product.cost, currency) },
          { key: 'price', label: 'البيع', align: 'end', render: (product) => h('strong', { text: money(product.price, currency) }) },
          {
            key: 'qty',
            label: 'المتاح',
            align: 'end',
            render: (product) => {
              const qty = available.get(product.id) || 0;
              const kind = qty <= 0 ? 'danger' : qty <= product.minQty ? 'warn' : 'ok';
              return badge(String(qty), kind);
            },
          },
          { key: 'minQty', label: 'الحد الأدنى', align: 'end', render: (product) => product.minQty },
          {
            key: 'expiry',
            label: 'الصلاحية',
            render: (product) => {
              if (!product.expiryDate) return h('span', { class: 'muted', text: '—' });
              const days = daysUntil(product.expiryDate);
              return h('div', { class: 'flex' }, h('span', { class: 'small', text: fmtDate(product.expiryDate) }), days <= alertDays ? badge(days <= 0 ? 'منتهي' : `${days} يوم`, days <= 7 ? 'danger' : 'warn') : null);
            },
          },
          {
            key: 'actions',
            label: '',
            render: (product) =>
              h(
                'div',
                { class: 'flex' },
                h('button', { class: 'btn btn--sm btn--ghost', type: 'button', title: 'تعديل', onclick: () => productModal(product) }, iconElement('edit')),
                h('button', { class: 'btn btn--sm btn--ghost', type: 'button', title: 'جرد / تالف', onclick: () => stockModal(product) }, iconElement('box')),
                h('button', { class: 'btn btn--sm btn--ghost', type: 'button', title: 'ملصق', onclick: () => labelsModal(product) }, iconElement('barcode')),
              ),
          },
        ],
        rows,
        empty: state.products.length ? 'مفيش أصناف مطابقة للفلتر ده' : 'لسه مفيش أصناف — اضغط «صنف جديد» عشان تضيف أول صنف',
      }),
    }),
  );

  function rerender() {
    container.innerHTML = '';
    productsPage(container, ctx);
  }

  /* ---------------- نافذة الصنف ---------------- */
  function productModal(product = null) {
    const isEdit = Boolean(product);
    const nameInput = h('input', { class: 'input', value: product ? product.name : '' });
    const barcodeInput = h('input', { class: 'input', value: product ? product.barcode : '', placeholder: 'امسح الباركود أو اكتبه' });
    const categoryInput = h(
      'select',
      { class: 'select' },
      ...state.categories.map((category) => h('option', { value: category.id, text: category.name, selected: product && product.categoryId === category.id })),
    );
    const costInput = h('input', { class: 'input', type: 'number', step: '0.01', value: product ? String(product.cost) : '' });
    const priceInput = h('input', { class: 'input', type: 'number', step: '0.01', value: product ? String(product.price) : '' });
    const minInput = h('input', { class: 'input', type: 'number', step: '1', value: product ? String(product.minQty) : '5' });
    const expiryInput = h('input', { class: 'input', type: 'date', value: product && product.expiryDate ? dateKey(product.expiryDate) : '' });
    const qtyInput = h('input', { class: 'input', type: 'number', step: '1', value: '0', placeholder: '0' });

    const body = [
      field('اسم الصنف', nameInput),
      h('div', { class: 'form-grid' }, field('الباركود', barcodeInput), field('القسم', categoryInput)),
      h('div', { class: 'form-grid' }, field('سعر الشراء', costInput), field('سعر البيع', priceInput)),
      h('div', { class: 'form-grid' }, field('حد الطلب الأدنى', minInput), field('تاريخ الصلاحية', expiryInput)),
    ];
    if (!isEdit) body.push(field('الكمية الافتتاحية', qtyInput, 'الكمية اللي عندك دلوقتي في المحل'));

    const dialog = modal({
      title: isEdit ? 'تعديل صنف' : 'صنف جديد',
      body,
      footer: [
        h(
          'button',
          {
            class: 'btn btn--primary',
            type: 'button',
            onclick: () => {
              const payload = {
                name: nameInput.value,
                barcode: barcodeInput.value,
                categoryId: categoryInput.value,
                cost: toNumber(costInput.value),
                price: toNumber(priceInput.value),
                minQty: toNumber(minInput.value),
                expiryDate: expiryInput.value ? new Date(expiryInput.value).toISOString() : null,
              };
              const result = isEdit
                ? attempt(() => updateProduct(product.id, payload))
                : attempt(() => addProduct({ ...payload, qty: toNumber(qtyInput.value) }));
              if (result) {
                dialog.close();
                toast(isEdit ? 'اتعدّل الصنف' : 'اتضاف الصنف');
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

  /* ---------------- نافذة الجرد / التالف ---------------- */
  function stockModal(product) {
    const current = available.get(product.id) || 0;
    const modeSeg = h('div', { class: 'seg' });
    let mode = 'stocktake';
    const qtyInput = h('input', { class: 'input', type: 'number', step: '1', value: String(current) });
    const noteInput = h('input', { class: 'input', placeholder: 'سبب أو ملاحظة (اختياري)' });
    const hint = h('div', { class: 'small muted', text: `الرصيد الحالي في النظام: ${current}` });

    const renderMode = () => {
      modeSeg.innerHTML = '';
      for (const [value, label] of [['stocktake', 'جرد'], ['damaged', 'تالف']]) {
        modeSeg.append(h('button', { class: mode === value ? 'is-active' : '', type: 'button', text: label, onclick: () => { mode = value; qtyInput.value = mode === 'stocktake' ? String(current) : '1'; hint.textContent = mode === 'stocktake' ? `الرصيد الحالي في النظام: ${current}` : 'اكتب الكمية التالفة اللي هتتخصم من الرصيد'; renderMode(); } }));
      }
    };
    renderMode();

    const dialog = modal({
      title: `حركة مخزون — ${product.name}`,
      body: [modeSeg, field('الكمية', qtyInput), noteInput, hint],
      footer: [
        h(
          'button',
          {
            class: 'btn btn--primary',
            type: 'button',
            onclick: () => {
              const result = attempt(() => adjustStock({ productId: product.id, type: mode, qty: toNumber(qtyInput.value), note: noteInput.value }));
              if (result) {
                dialog.close();
                toast(mode === 'stocktake' ? `اتسجل الجرد — الفرق ${result.delta}` : 'اتسجل التالف');
              }
            },
          },
          'تسجيل الحركة',
        ),
        h('button', { class: 'btn', type: 'button', onclick: () => dialog.close() }, 'إلغاء'),
      ],
    });
  }

  /* ---------------- نافذة الملصقات ---------------- */
  function labelsModal(preset = null) {
    const select = h(
      'select',
      { class: 'select' },
      ...state.products.map((product) => h('option', { value: product.id, text: `${product.name} — ${product.barcode}`, selected: preset && preset.id === product.id })),
    );
    const copiesInput = h('input', { class: 'input', type: 'number', min: '1', max: '60', value: '6' });

    const dialog = modal({
      title: 'طباعة ملصقات باركود',
      body: [field('الصنف', select), field('عدد الملصقات', copiesInput, '٦ ملصقات في الصفحة')],
      footer: [
        h(
          'button',
          {
            class: 'btn btn--primary',
            type: 'button',
            onclick: () => {
              const product = state.products.find((item) => item.id === select.value);
              const copies = Math.max(1, Math.min(60, toNumber(copiesInput.value)));
              dialog.close();
              printLabels([{ product, copies }], getState());
            },
          },
          'طباعة',
        ),
        h('button', { class: 'btn', type: 'button', onclick: () => dialog.close() }, 'إلغاء'),
      ],
    });
  }
}
