/* فاتورة الكاشير — ٨٠ مم حرارية. تُطبع من صفحة الكاشير أو تُعرض كمعاينة. */

import { money, fmtDate, fmtTime } from '../core/format.js';
import { renderBarcode } from './barcode.js';

const METHOD_LABELS = { cash: 'كاش', visa: 'فيزا', wallet: 'محفظة إلكترونية', credit: 'آجل' };

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

/** يبني عنصر الفاتورة كاملًا (يستخدم في الطباعة والمعاينة). */
export function buildReceipt(sale, state) {
  const currency = state.settings.currency;
  const wrapper = document.createElement('div');
  wrapper.className = 'receipt';

  const lines = sale.lines
    .map(
      (line) => `
      <tr>
        <td>${esc(line.name)}</td>
        <td class="c">${line.qty}</td>
        <td class="e">${money(line.price, '')}</td>
        <td class="e">${money(line.qty * line.price - (line.discount || 0), '')}</td>
      </tr>`,
    )
    .join('');

  wrapper.innerHTML = `
    <div class="receipt__head">
      <div class="receipt__store">${esc(state.settings.storeName)}</div>
      ${state.settings.storeNameEn ? `<div class="receipt__sub">${esc(state.settings.storeNameEn)}</div>` : ''}
      ${state.settings.phone ? `<div class="receipt__sub">${esc(state.settings.phone)}</div>` : ''}
      ${state.settings.address ? `<div class="receipt__sub">${esc(state.settings.address)}</div>` : ''}
    </div>
    <div class="receipt__meta">
      <span>فاتورة: ${esc(sale.number || '—')}</span>
      <span>${esc(fmtDate(sale.datetime))}</span>
    </div>
    <div class="receipt__meta">
      <span>الوقت: ${esc(fmtTime(sale.datetime))}</span>
      <span>الأصناف: ${sale.lines.length} — القطع: ${sale.lines.reduce((sum, line) => sum + line.qty, 0)}</span>
    </div>
    <table class="receipt__table">
      <thead>
        <tr><th>الصنف</th><th class="c">كمية</th><th class="e">سعر</th><th class="e">إجمالي</th></tr>
      </thead>
      <tbody>${lines}</tbody>
    </table>
    <div class="receipt__totals">
      <div class="receipt__line"><span>الإجمالي قبل الخصم</span><span>${money(sale.subtotal, currency)}</span></div>
      ${sale.discount ? `<div class="receipt__line"><span>الخصم</span><span>- ${money(sale.discount, currency)}</span></div>` : ''}
      <div class="receipt__line receipt__line--total"><span>الإجمالي</span><span>${money(sale.total, currency)}</span></div>
      <div class="receipt__line"><span>طريقة الدفع</span><span>${esc(METHOD_LABELS[sale.paymentMethod] || '—')}</span></div>
      <div class="receipt__line"><span>المدفوع</span><span>${money(sale.paid, currency)}</span></div>
      ${sale.change > 0 ? `<div class="receipt__line"><span>الباقي</span><span>${money(sale.change, currency)}</span></div>` : ''}
      ${sale.paymentMethod === 'credit' ? `<div class="receipt__line"><span>الباقي على العميل</span><span>${money(Math.max(0, sale.total - (sale.paid || 0)), currency)}</span></div>` : ''}
    </div>
    <div class="receipt__barcode"><svg class="receipt-barcode"></svg></div>
    <div class="receipt__foot">
      <div>شكرًا لتعاملكم معنا</div>
      <div>الأسعار تشمل ضريبة القيمة المضافة</div>
    </div>
    <div class="receipt__brand">
      <div>سند لتطوير البرمجيات | Sanad Digital</div>
      <div>تم تطوير النظام بواسطة: م/ محمد الدباح</div>
      <div>لحلول إدارة المحلات والسوبر ماركت</div>
      <div>واتساب / اتصال: 01501084747</div>
    </div>`;

  const svg = wrapper.querySelector('.receipt-barcode');
  renderBarcode(svg, sale.number || sale.id, { height: 42, width: 1.4 });
  return wrapper;
}

function printArea() {
  let area = document.getElementById('print-area');
  if (!area) {
    area = document.createElement('div');
    area.id = 'print-area';
    document.body.append(area);
  }
  return area;
}

/** يطبع الفاتورة على الطابعة الحرارية عبر نافذة الطباعة. */
export function printReceipt(sale, state) {
  const area = printArea();
  area.innerHTML = '';
  area.append(buildReceipt(sale, state));
  const cleanup = () => {
    area.innerHTML = '';
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  window.print();
  setTimeout(cleanup, 60000);
}

/** معاينة الفاتورة داخل نافذة منبثقة على الشاشة. */
export function previewReceipt(sale, state) {
  return buildReceipt(sale, state);
}
