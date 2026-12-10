/* شاشة الكاشير: مسح باركود، سلة، خصم، دفع، تعليق فاتورة، وطباعة. */

import { getState } from '../core/store.js';
import { createSale, holdSale, deleteHeldSale, PAYMENT_METHODS } from '../core/actions.js';
import { qtyMap, heldSales, categoryName, round, customerBalance } from '../core/calc.js';
import { money, toNumber, fmtTime } from '../core/format.js';
import { h, card, badge, modal, toast, attempt, emptyState, field, isModalOpen } from '../ui/components.js';
import { iconElement } from '../ui/icons.js';
import { printReceipt } from '../print/receipt.js';

const cart = { lines: [], discount: 0 };
let keyHandler = null;

function matches(product, query) {
  const term = query.trim().toLowerCase();
  if (!term) return true;
  return product.name.toLowerCase().includes(term) || (product.barcode || '').includes(term);
}

export function posPage(container, ctx) {
  const state = getState();
  const currency = state.settings.currency;
  const available = qtyMap(state);
  const products = state.products.filter((product) => product.active !== false);

  /* ---------- البحث والباركود ---------- */
  const searchInput = h('input', {
    class: 'input input--search',
    id: 'barcode-input',
    type: 'search',
    autocomplete: 'off',
    placeholder: 'امسح الباركود أو اكتب اسم الصنف ثم Enter',
    'aria-label': 'بحث أو باركود',
  });

  const resultsHost = h('div', { class: 'pos__results' });

  const searchRow = h(
    'div',
    { class: 'pos__scan' },
    h('div', { class: 'search' }, iconElement('search'), searchInput),
    h('button', { class: 'btn', type: 'button', onclick: () => { searchInput.value = ''; renderResults(''); searchInput.focus(); } }, 'مسح'),
  );

  const leftCard = card({
    title: 'الأصناف',
    subtitle: `${products.length} صنف متاح`,
    body: [searchRow, resultsHost],
    actions: h('div', { class: 'kbd-hint' }, h('span', {}, h('kbd', { text: 'Enter' }), ' إضافة'), h('span', {}, h('kbd', { text: 'F2' }), ' دفع'), h('span', {}, h('kbd', { text: 'F4' }), ' تعليق'), h('span', {}, h('kbd', { text: 'Esc' }), ' مسح السلة')),
  });

  /* ---------- السلة ---------- */
  const cartList = h('div', { class: 'cart__list' });
  const cartFoot = h('div', { class: 'cart__foot' });
  const cartCard = h(
    'section',
    { class: 'card cart' },
    h(
      'div',
      { class: 'card__head' },
      h('h3', { text: 'الفاتورة الحالية' }),
      h('div', { class: 'spacer' }),
      h('button', { class: 'btn btn--ghost btn--sm', type: 'button', onclick: () => clearCart() }, 'مسح'),
    ),
    cartList,
    cartFoot,
  );

  container.append(h('div', { class: 'pos' }, leftCard, cartCard));

  /* ---------- الفواتير المعلقة ---------- */
  const held = heldSales(state);
  if (held.length) {
    container.append(
      card({
        title: 'فواتير معلقة',
        subtitle: `${held.length} فاتورة`,
        flush: true,
        body: h(
          'div',
          { class: 'table-wrap' },
          h(
            'table',
            { class: 'table' },
            h('thead', {}, h('tr', {}, h('th', { text: 'الوقت' }), h('th', { text: 'الأصناف' }), h('th', { class: 'num', text: 'الإجمالي' }), h('th', { text: '' }))),
            h(
              'tbody',
              {},
              ...held.map((sale) =>
                h(
                  'tr',
                  {},
                  h('td', { text: fmtTime(sale.datetime) }),
                  h('td', { text: `${sale.lines.length} صنف — ${sale.lines.reduce((sum, line) => sum + line.qty, 0)} قطعة` }),
                  h('td', { class: 'num' }, h('strong', { text: money(sale.total, currency) })),
                  h(
                    'td',
                    {},
                    h('div', { class: 'flex' },
                      h('button', { class: 'btn btn--sm btn--primary', type: 'button', onclick: () => resumeHeld(sale) }, 'استكمال'),
                      h('button', { class: 'btn btn--sm btn--danger', type: 'button', onclick: () => removeHeld(sale) }, 'حذف'),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      }),
    );
  }

  /* ---------- الوظائف ---------- */
  function computeTotals() {
    const subtotal = round(
      cart.lines.reduce((sum, line) => {
        const product = state.products.find((p) => p.id === line.productId);
        return sum + (product ? product.price * line.qty : 0);
      }, 0),
    );
    const discount = Math.min(cart.discount, subtotal);
    return { subtotal, discount, total: round(subtotal - discount) };
  }

  function addToCart(product) {
    const stock = available.get(product.id) || 0;
    const existing = cart.lines.find((line) => line.productId === product.id);
    const inCart = existing ? existing.qty : 0;
    if (stock <= 0) {
      toast(`${product.name}: الرصيد صفر — البيع ممنوع`, 'error');
      return;
    }
    if (inCart + 1 > stock) {
      toast(`المتاح من ${product.name} ${stock} فقط`, 'error');
      return;
    }
    if (existing) existing.qty += 1;
    else cart.lines.push({ productId: product.id, qty: 1 });
    renderCart();
  }

  function changeQty(productId, delta) {
    const line = cart.lines.find((item) => item.productId === productId);
    if (!line) return;
    const stock = available.get(productId) || 0;
    const next = line.qty + delta;
    if (next <= 0) {
      cart.lines = cart.lines.filter((item) => item.productId !== productId);
    } else if (next > stock) {
      toast(`المتاح ${stock} فقط`, 'error');
      return;
    } else {
      line.qty = next;
    }
    renderCart();
  }

  function removeLine(productId) {
    cart.lines = cart.lines.filter((line) => line.productId !== productId);
    renderCart();
  }

  function clearCart() {
    if (!cart.lines.length) return;
    cart.lines = [];
    cart.discount = 0;
    renderCart();
    toast('اتمسحت السلة');
  }

  function renderResults(query) {
    const filtered = products.filter((product) => matches(product, query)).slice(0, 24);
    resultsHost.innerHTML = '';
    if (!filtered.length) {
      resultsHost.append(
        state.products.length
          ? emptyState('مفيش صنف بالاسم أو الباركود ده', 'search')
          : emptyState('لسه مفيش أصناف في المخزن — ضيف أصنافك من شاشة الأصناف', 'box'),
      );
      return;
    }
    for (const product of filtered) {
      const stock = available.get(product.id) || 0;
      const card = h(
        'button',
        { class: 'pcard', type: 'button', disabled: stock <= 0, onclick: () => { addToCart(product); searchInput.focus(); } },
        h('div', { class: 'pcard__name', text: product.name }),
        h('div', { class: 'pcard__meta', text: `${categoryName(state, product.categoryId)} — متاح ${stock}` }),
        h('div', { class: 'flex' }, h('span', { class: 'pcard__price', text: money(product.price, currency) }), stock <= product.minQty ? badge(stock <= 0 ? 'خلص' : 'ناقص', stock <= 0 ? 'danger' : 'warn') : null),
      );
      resultsHost.append(card);
    }
  }

  function renderCart() {
    const { subtotal, discount, total } = computeTotals();
    cartList.innerHTML = '';
    if (!cart.lines.length) {
      cartList.append(h('div', { class: 'cart__empty' }, 'السلة فاضية — امسح باركود أو اختار صنف'));
    } else {
      for (const line of cart.lines) {
        const product = state.products.find((p) => p.id === line.productId);
        if (!product) continue;
        cartList.append(
          h(
            'div',
            { class: 'cart__row' },
            h(
              'div',
              {},
              h('div', { class: 'cart__name', text: product.name }),
              h('div', { class: 'cart__sub', text: `${money(product.price, currency)} × ${line.qty}` }),
            ),
            h(
              'div',
              { class: 'flex' },
              h(
                'div',
                { class: 'cart__qty' },
                h('button', { type: 'button', onclick: () => changeQty(product.id, -1), 'aria-label': 'تقليل' }, '−'),
                h('span', { text: String(line.qty) }),
                h('button', { type: 'button', onclick: () => changeQty(product.id, 1), 'aria-label': 'زيادة' }, '+'),
              ),
              h('strong', { class: 'cart__line-total', text: money(product.price * line.qty, currency) }),
              h('button', { class: 'btn btn--ghost btn--sm', type: 'button', title: 'حذف', onclick: () => removeLine(product.id) }, iconElement('x')),
            ),
          ),
        );
      }
    }

    cartFoot.innerHTML = '';
    cartFoot.append(
      h('div', { class: 'row-line' }, h('span', { text: 'الإجمالي قبل الخصم' }), h('strong', { class: 'mono-num', text: money(subtotal, currency) })),
      h(
        'div',
        { class: 'row-line' },
        h('span', { text: 'خصم' }),
        h('input', {
          class: 'input',
          type: 'number',
          min: '0',
          step: '1',
          value: String(cart.discount || ''),
          style: { width: '110px', textAlign: 'center' },
          'aria-label': 'خصم',
          oninput: (event) => {
            cart.discount = Math.max(0, toNumber(event.target.value));
            updateTotals();
          },
        }),
      ),
      h('div', { class: 'row-line row-line--total' }, h('span', { text: 'الإجمالي' }), h('strong', { class: 'mono-num', text: money(total, currency) })),
      h(
        'div',
        { class: 'pay-grid' },
        h('button', { class: 'pay-btn', type: 'button', onclick: () => openPayment('cash') }, iconElement('money'), 'كاش'),
        h('button', { class: 'pay-btn', type: 'button', onclick: () => openPayment('visa') }, iconElement('card'), 'فيزا'),
        h('button', { class: 'pay-btn', type: 'button', onclick: () => openPayment('wallet') }, iconElement('phone'), 'محفظة'),
        h('button', { class: 'pay-btn', type: 'button', onclick: () => openCredit() }, iconElement('users'), 'آجل'),
      ),
      h(
        'div',
        { class: 'flex' },
        h('button', { class: 'btn btn--block', type: 'button', onclick: () => doHold() }, iconElement('pause'), 'تعليق (F4)'),
        h('button', { class: 'btn btn--block', type: 'button', onclick: () => clearCart() }, 'إلغاء (Esc)'),
      ),
    );

    function updateTotals() {
      const totals = computeTotals();
      const strong = cartFoot.querySelector('.row-line--total strong');
      if (strong) strong.textContent = money(totals.total, currency);
    }
  }

  function finish(method, paid, customerId = '') {
    const sale = attempt(() =>
      createSale({
        lines: cart.lines.map((line) => ({ productId: line.productId, qty: line.qty })),
        discount: cart.discount,
        paymentMethod: method,
        paid,
        customerId,
      }),
    );
    if (!sale) return;
    cart.lines = [];
    cart.discount = 0;
    toast(`فاتورة ${sale.number} — ${money(sale.total, currency)}`);
    if (getState().settings.autoPrint) printReceipt(sale, getState());
  }

  function openCredit() {
    if (!cart.lines.length) {
      toast('السلة فاضية', 'error');
      return;
    }
    const { total } = computeTotals();
    const customers = (getState().customers || []).slice();
    if (!customers.length) {
      toast('مفيش عملاء — ضيف العميل من صفحة العملاء الأول', 'error');
      return;
    }
    const select = h('select', { class: 'select' }, ...customers.map((customer) => h('option', { value: customer.id, text: `${customer.name}${customer.phone ? ' — ' + customer.phone : ''}` })));
    const warning = h('div', { class: 'small muted mt-12' });
    const refreshWarning = () => {
      const customer = customers.find((item) => item.id === select.value);
      if (!customer) return;
      const balance = customerBalance(getState(), customer.id);
      const next = balance + total;
      warning.textContent =
        customer.limit !== null && next > customer.limit
          ? `تنبيه: الرصيد هيبقى ${money(next, currency)} وهو أكتر من حد الائتمان (${money(customer.limit, currency)}).`
          : `الرصيد بعد الفاتورة: ${money(next, currency)}${customer.limit === null ? ' — بدون حد' : ` من ${money(customer.limit, currency)}`}`;
    };
    select.addEventListener('change', refreshWarning);
    refreshWarning();
    const dialog = modal({
      title: 'بيع آجل',
      body: [h('div', { class: 'small muted', text: 'المطلوب' }), h('div', { class: 'stat__value', text: money(total, currency) }), field('العميل', select), warning],
      footer: [
        h('button', { class: 'btn btn--primary', type: 'button', onclick: () => { dialog.close(); finish('credit', 0, select.value); } }, 'تأكيد الآجل'),
        h('button', { class: 'btn', type: 'button', onclick: () => dialog.close() }, 'إلغاء'),
      ],
    });
  }

  function openPayment(method) {
    if (!cart.lines.length) {
      toast('السلة فاضية', 'error');
      return;
    }
    const { total } = computeTotals();
    if (total <= 0) {
      toast('الإجمالي صفر — راجع الخصم', 'error');
      return;
    }

    if (method !== 'cash') {
      const dialog = modal({
        title: `تحصيل ${PAYMENT_METHODS[method]}`,
        body: h('div', {}, h('div', { class: 'small muted', text: 'المطلوب من العميل' }), h('div', { class: 'stat__value', text: money(total, currency) })),
        footer: [
          h('button', { class: 'btn btn--primary btn--lg', type: 'button', onclick: () => { dialog.close(); finish(method, total); } }, 'تأكيد وطباعة'),
          h('button', { class: 'btn', type: 'button', onclick: () => dialog.close() }, 'إلغاء'),
        ],
      });
      return;
    }

    const paidInput = h('input', { class: 'input', type: 'number', min: '0', step: '0.5', value: String(total) });
    const changeValue = h('strong', { class: 'mono-num', text: money(0, currency) });
    paidInput.addEventListener('input', () => {
      changeValue.textContent = money(Math.max(0, toNumber(paidInput.value) - total), currency);
    });

    const dialog = modal({
      title: 'دفع كاش',
      body: [
        h('div', {}, h('div', { class: 'small muted', text: 'المطلوب' }), h('div', { class: 'stat__value', text: money(total, currency) })),
        field('المبلغ المدفوع', paidInput),
        h('div', { class: 'row-line row-line--total' }, h('span', { text: 'الباقي للعميل' }), changeValue),
      ],
      footer: [
        h(
          'button',
          {
            class: 'btn btn--primary btn--lg',
            type: 'button',
            onclick: () => {
              const paid = toNumber(paidInput.value);
              if (paid < total) {
                toast('المبلغ المدفوع أقل من الإجمالي', 'error');
                return;
              }
              dialog.close();
              finish('cash', paid);
            },
          },
          'تأكيد وطباعة',
        ),
        h('button', { class: 'btn', type: 'button', onclick: () => dialog.close() }, 'إلغاء'),
      ],
    });
    setTimeout(() => { paidInput.focus(); paidInput.select(); }, 30);
  }

  function doHold() {
    if (!cart.lines.length) {
      toast('السلة فاضية', 'error');
      return;
    }
    const sale = attempt(() =>
      holdSale({ lines: cart.lines.map((line) => ({ productId: line.productId, qty: line.qty })), discount: cart.discount }),
    );
    if (!sale) return;
    cart.lines = [];
    cart.discount = 0;
    toast(`الفاتورة اتعُلقت — ${money(sale.total, currency)}`);
  }

  function resumeHeld(sale) {
    if (cart.lines.length) {
      toast('فيه فاتورة مفتوحة في السلة — امسحها الأول', 'warn');
      return;
    }
    if (!attempt(() => deleteHeldSale(sale.id))) return;
    cart.lines = sale.lines.map((line) => ({ productId: line.productId, qty: line.qty }));
    cart.discount = sale.discount || 0;
    toast('تم استرجاع الفاتورة المعلقة');
  }

  function removeHeld(sale) {
    if (attempt(() => deleteHeldSale(sale.id))) toast('اتحذفت الفاتورة المعلقة');
  }

  /* ---------- ربط الأحداث ---------- */
  searchInput.addEventListener('input', () => renderResults(searchInput.value));
  searchInput.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const query = searchInput.value.trim();
    if (!query) return;
    const exact = products.find((product) => product.barcode === query);
    const found = exact || products.filter((product) => matches(product, query));
    if (exact) {
      addToCart(exact);
      searchInput.value = '';
      renderResults('');
    } else if (Array.isArray(found) && found.length === 1) {
      addToCart(found[0]);
      searchInput.value = '';
      renderResults('');
    } else if (Array.isArray(found) && found.length === 0) {
      toast('مفيش صنف بالباركود أو الاسم ده', 'error');
    } else {
      toast('فيه أكتر من نتيجة — اختار الصنف من القائمة', 'warn');
    }
  });

  if (keyHandler) document.removeEventListener('keydown', keyHandler);
  keyHandler = (event) => {
    if (!document.getElementById('barcode-input')) return;
    if (isModalOpen()) return;
    if (event.key === 'F2') {
      event.preventDefault();
      openPayment('cash');
    } else if (event.key === 'F4') {
      event.preventDefault();
      doHold();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      clearCart();
    }
  };
  document.addEventListener('keydown', keyHandler);

  renderResults('');
  renderCart();
  setTimeout(() => {
    if (!isModalOpen()) {
      searchInput.focus();
    }
  }, 20);
}
