/* مكونات الواجهة المشتركة: عناصر، جداول، نوافذ، تنبيهات، رسم بياني. */

import { iconElement } from './icons.js';

/** إنشاء عنصر DOM بسرعة. */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key === 'html') el.innerHTML = value;
    else if (key === 'text') el.textContent = value;
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else if (key === 'style' && typeof value === 'object') Object.assign(el.style, value);
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key === 'value' && ['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName)) el.value = value;
    else if (value === true) el.setAttribute(key, '');
    else el.setAttribute(key, value);
  }
  appendChildren(el, children);
  return el;
}

export function appendChildren(parent, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false || child === '') continue;
    parent.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return parent;
}

/* ---------------- تنبيهات قصيرة ---------------- */

export function toast(message, kind = 'ok') {
  const host = document.getElementById('toasts');
  if (!host) return;
  const node = h('div', { class: `toast${kind === 'error' ? ' toast--error' : kind === 'warn' ? ' toast--warn' : ''}`, text: message });
  host.append(node);
  setTimeout(() => {
    node.style.transition = 'opacity .2s';
    node.style.opacity = '0';
    setTimeout(() => node.remove(), 220);
  }, kind === 'error' ? 4200 : 2600);
}

/** يغلّف أي عملية بتعديل بيانات: يظهر الخطأ كتنبيه بدل ما يكسر الصفحة. */
export function attempt(fn) {
  try {
    return fn();
  } catch (error) {
    console.error(error);
    toast(error.userMessage || error.message || 'حصل خطأ غير متوقع', 'error');
    return null;
  }
}

/* ---------------- نوافذ ---------------- */

export function modal({ title, body, footer = null, wide = false, dismissible = true }) {
  const root = document.getElementById('modal-root');
  const backdrop = h('div', { class: 'modal-backdrop' });
  const close = () => {
    backdrop.remove();
    document.removeEventListener('keydown', onKey);
  };
  const onKey = (event) => {
    if (event.key === 'Escape' && dismissible) close();
  };
  const dialog = h(
    'div',
    { class: `modal${wide ? ' modal--wide' : ''}`, role: 'dialog', 'aria-modal': 'true' },
    h(
      'div',
      { class: 'modal__head' },
      h('h3', { text: title }),
      h('div', { class: 'spacer' }),
      dismissible ? h('button', { class: 'btn btn--ghost btn--icon', onclick: close, 'aria-label': 'إغلاق', type: 'button' }, iconElement('x')) : null,
    ),
    h('div', { class: 'modal__body' }, body),
    footer ? h('div', { class: 'modal__foot' }, footer) : null,
  );
  backdrop.append(dialog);
  backdrop.addEventListener('mousedown', (event) => {
    if (event.target === backdrop && dismissible) close();
  });
  root.append(backdrop);
  document.addEventListener('keydown', onKey);
  return { close, dialog };
}

export function confirmDialog({ title = 'تأكيد', message, confirmText = 'تأكيد', danger = false }) {
  return new Promise((resolve) => {
    const { close } = modal({
      title,
      body: h('p', { class: 'small', text: message }),
      footer: [
        h('button', {
          class: `btn ${danger ? 'btn--danger' : 'btn--primary'}`,
          text: confirmText,
          onclick: () => {
            close();
            resolve(true);
          },
        }),
        h('button', { class: 'btn', text: 'إلغاء', onclick: () => { close(); resolve(false); } }),
      ],
      dismissible: true,
    });
  });
}

export function isModalOpen() {
  return Boolean(document.querySelector('.modal-backdrop'));
}

/* ---------------- عناصر عرض ---------------- */

export function badge(text, kind = '') {
  return h('span', { class: `badge${kind ? ` badge--${kind}` : ''}`, text });
}

export function statCard({ label, value, hint, icon = 'box', tone = '' }) {
  return h(
    'div',
    { class: `stat${tone ? ` stat--${tone}` : ''}` },
    h('div', { class: 'stat__label' }, label),
    h('div', { class: 'stat__value', text: value }),
    hint ? h('div', { class: 'stat__hint', text: hint }) : null,
    h('div', { class: 'stat__icon' }, iconElement(icon)),
  );
}

export function emptyState(text, iconName = 'box') {
  return h('div', { class: 'empty' }, iconElement(iconName), h('div', { text }));
}

export function card({ title, actions = null, body, flush = false, subtitle = null }) {
  return h(
    'section',
    { class: 'card' },
    title
      ? h(
          'div',
          { class: 'card__head' },
          h('h3', { text: title }),
          subtitle ? h('span', { class: 'small muted', text: subtitle }) : null,
          h('div', { class: 'spacer' }),
          actions || null,
        )
      : null,
    h('div', { class: `card__body${flush ? ' card__body--flush' : ''}` }, body),
  );
}

export function field(label, control, hint = null) {
  return h('div', { class: 'field' }, h('label', { text: label }), control, hint ? h('span', { class: 'hint', text: hint }) : null);
}

export function table({ columns, rows, footer = null, empty = 'مفيش بيانات لعرضها' }) {
  if (!rows.length) return emptyState(empty);
  const head = h('thead', {}, h('tr', {}, ...columns.map((column) => h('th', { class: column.align === 'end' ? 'num' : '' }, column.label))));
  const body = h(
    'tbody',
    {},
    ...rows.map((row) =>
      h(
        'tr',
        {},
        ...columns.map((column) => {
          const cell = h('td', { class: [column.align === 'end' ? 'num' : '', column.className || ''].join(' ').trim() });
          appendChildren(cell, [typeof column.render === 'function' ? column.render(row) : row[column.key]]);
          return cell;
        }),
      ),
    ),
  );
  const foot = footer
    ? h('tfoot', {}, h('tr', {}, ...footer.map((value, index) => h('td', { class: columns[index] && columns[index].align === 'end' ? 'num' : '' }, value))))
    : null;
  return h('div', { class: 'table-wrap' }, h('table', { class: 'table' }, head, body, foot));
}

/** رسم بياني بسيط بالأعمدة (SVG) — بيتحسب من الأرقام الحقيقية. */
export function barChart(rows, { height = 190 } = {}) {
  const width = 640;
  const padding = { top: 18, bottom: 28, left: 10, right: 10 };
  const innerWidth = width - padding.left - padding.right;
  const innerHeight = height - padding.top - padding.bottom;
  const max = Math.max(...rows.map((row) => row.total), 1);
  const step = innerWidth / Math.max(rows.length, 1);
  const barWidth = Math.min(46, step * 0.5);

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('class', 'chart');
  svg.setAttribute('preserveAspectRatio', 'none');

  for (let i = 0; i <= 3; i += 1) {
    const y = padding.top + (innerHeight / 3) * i;
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', padding.left);
    line.setAttribute('x2', width - padding.right);
    line.setAttribute('y1', y);
    line.setAttribute('y2', y);
    line.setAttribute('class', 'grid-line');
    svg.append(line);
  }

  rows.forEach((row, index) => {
    const barHeight = row.total > 0 ? Math.max(3, (row.total / max) * innerHeight) : 0;
    const x = width - padding.right - (index + 1) * step + (step - barWidth) / 2;
    const y = padding.top + innerHeight - barHeight;

    if (barHeight > 0) {
      const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      rect.setAttribute('x', x);
      rect.setAttribute('y', y);
      rect.setAttribute('width', barWidth);
      rect.setAttribute('height', barHeight);
      rect.setAttribute('rx', 5);
      rect.setAttribute('class', 'bar');
      const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
      title.textContent = `${row.label}: ${Math.round(row.total)}`;
      rect.append(title);
      svg.append(rect);
    }

    const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    label.setAttribute('x', x + barWidth / 2);
    label.setAttribute('y', height - 8);
    label.setAttribute('text-anchor', 'middle');
    label.textContent = row.label;
    svg.append(label);

    if (row.total > 0) {
      const value = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      value.setAttribute('x', x + barWidth / 2);
      value.setAttribute('y', y - 6);
      value.setAttribute('text-anchor', 'middle');
      value.textContent = Math.round(row.total).toLocaleString('en-US');
      svg.append(value);
    }
  });

  return svg;
}

export function downloadFile(filename, content, type = 'application/json') {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = h('a', { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function pageHeader({ title, subtitle = null, actions = [] }) {
  return h(
    'div',
    { class: 'toolbar' },
    h('div', {}, subtitle ? h('div', { class: 'small muted', text: subtitle }) : h('div', { text: title })),
    h('div', { class: 'spacer' }),
    ...actions,
  );
}
