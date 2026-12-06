/* ملصقات الباركود — ٣ ملصقات في الصف، مقاس مناسب للملصقات اللاصقة. */

import { money } from '../core/format.js';
import { renderBarcode } from './barcode.js';

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

/** items: [{ product, copies }] */
export function buildLabels(items, state) {
  const wrapper = document.createElement('div');
  wrapper.className = 'labels';
  const currency = state.settings.currency;

  for (const item of items) {
    const { product } = item;
    for (let copy = 0; copy < item.copies; copy += 1) {
      const label = document.createElement('div');
      label.className = 'label';
      label.innerHTML = `
        <div class="label__name">${esc(product.name)}</div>
        <div class="label__price">${money(product.price, '')} <small>${esc(currency)}</small></div>
        <div class="label__barcode"><svg class="label-barcode"></svg></div>
        <div class="label__code">${esc(product.barcode || '')}</div>`;
      wrapper.append(label);
      renderBarcode(label.querySelector('.label-barcode'), product.barcode || product.id, { height: 34, width: 1.2 });
    }
  }
  return wrapper;
}

export function printLabels(items, state) {
  let area = document.getElementById('print-area');
  if (!area) {
    area = document.createElement('div');
    area.id = 'print-area';
    document.body.append(area);
  }
  area.innerHTML = '';
  area.append(buildLabels(items, state));
  const cleanup = () => {
    area.innerHTML = '';
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  window.print();
  setTimeout(cleanup, 60000);
}
