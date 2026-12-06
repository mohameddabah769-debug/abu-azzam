/* تشغيل التطبيق: القائمة، الراوتر، الوضع الليلي/النهاري، وتحديث الصفحات. */

import { getState, subscribe } from './core/store.js';
import { updateSettings } from './core/actions.js';
import { lowStockItems } from './core/calc.js';
import { fmtDate } from './core/format.js';
import { h, isModalOpen, toast } from './ui/components.js';
import { iconElement } from './ui/icons.js';

import { dashboardPage } from './pages/dashboard.js';
import { posPage } from './pages/pos.js';
import { productsPage } from './pages/products.js';
import { purchasesPage } from './pages/purchases.js';
import { suppliersPage } from './pages/suppliers.js';
import { expensesPage } from './pages/expenses.js';
import { reportsPage } from './pages/reports.js';
import { settingsPage } from './pages/settings.js';

export const ROUTES = [
  { id: 'dashboard', title: 'لوحة التحكم', icon: 'dashboard', render: dashboardPage, group: 'المتابعة' },
  { id: 'pos', title: 'الكاشير', icon: 'cart', render: posPage, group: 'البيع' },
  { id: 'products', title: 'المنتجات والمخزون', icon: 'box', render: productsPage, group: 'المخزون' },
  { id: 'purchases', title: 'المشتريات', icon: 'truck', render: purchasesPage, group: 'المخزون' },
  { id: 'suppliers', title: 'الموردين', icon: 'users', render: suppliersPage, group: 'المخزون' },
  { id: 'expenses', title: 'المصروفات والخزينة', icon: 'wallet', render: expensesPage, group: 'المالية' },
  { id: 'reports', title: 'التقارير', icon: 'chart', render: reportsPage, group: 'المالية' },
  { id: 'settings', title: 'الإعدادات', icon: 'settings', render: settingsPage, group: 'النظام' },
];

const view = document.getElementById('view');
const sidebar = document.getElementById('sidebar');
const topbar = document.getElementById('topbar');

let currentId = 'dashboard';
let renderQueued = false;

function routeIdFromHash() {
  const id = location.hash.replace(/^#\/?/, '');
  return ROUTES.some((route) => route.id === id) ? id : 'dashboard';
}

export function navigate(id) {
  if (routeIdFromHash() === id) {
    currentId = id;
    renderPage();
  } else {
    location.hash = `#/${id}`;
  }
}

function renderSidebar() {
  const state = getState();
  const lowCount = lowStockItems(state).length;
  sidebar.innerHTML = '';

  const brand = h(
    'div',
    { class: 'brand' },
    h('div', { class: 'brand__mark', text: 'أ' }),
    h('div', {}, h('div', { class: 'brand__name', text: state.settings.storeName }), h('div', { class: 'brand__sub', text: 'نقاط بيع وإدارة مخزون' })),
  );
  sidebar.append(brand);

  const nav = h('nav', { class: 'nav' });
  let lastGroup = null;
  for (const route of ROUTES) {
    if (route.group !== lastGroup) {
      nav.append(h('div', { class: 'nav__label', text: route.group }));
      lastGroup = route.group;
    }
    const link = h(
      'a',
      { href: `#/${route.id}`, class: route.id === currentId ? 'is-active' : '' },
      iconElement(route.icon),
      h('span', { text: route.title }),
    );
    if (route.id === 'products' && lowCount) {
      link.append(h('span', { class: 'nav__badge', text: String(lowCount) }));
    }
    nav.append(link);
  }
  sidebar.append(nav);
  sidebar.append(
    h(
      'div',
      { class: 'sidebar__foot' },
      h('div', { text: 'البيانات محفوظة على الجهاز' }),
      h('div', { text: 'نسخة ' + (state.meta.version || 1) }),
    ),
  );
}

function renderTopbar() {
  const state = getState();
  const route = ROUTES.find((r) => r.id === currentId);
  const isDark = state.settings.theme === 'dark';
  topbar.innerHTML = '';
  topbar.append(
    h('div', {}, h('div', { class: 'topbar__title', text: route ? route.title : '' }), h('div', { class: 'topbar__meta', text: `${fmtDate(new Date())} — ${state.settings.storeName}` })),
    h('div', { class: 'topbar__spacer' }),
    h(
      'div',
      { class: 'topbar__actions' },
      h('button', { class: 'btn btn--primary', onclick: () => navigate('pos') }, iconElement('plus'), 'بيع جديد'),
      h(
        'button',
        {
          class: 'btn btn--icon',
          title: isDark ? 'الوضع النهاري' : 'الوضع الليلي',
          'aria-label': isDark ? 'الوضع النهاري' : 'الوضع الليلي',
          onclick: () => {
            const theme = isDark ? 'light' : 'dark';
            document.documentElement.setAttribute('data-theme', theme);
            updateSettings({ theme });
          },
        },
        iconElement(isDark ? 'sun' : 'moon'),
      ),
    ),
  );
}

function renderPage() {
  const route = ROUTES.find((r) => r.id === currentId) || ROUTES[0];
  view.innerHTML = '';
  document.title = `${route.title} — ${getState().settings.storeName}`;
  try {
    route.render(view, { navigate });
  } catch (error) {
    console.error(error);
    view.append(h('div', { class: 'alert' }, 'حصل خطأ في تحميل الصفحة. جرّب تحديث الصفحة أو استيراد نسخة احتياطية.'));
  }
  renderSidebar();
  renderTopbar();
}

function renderAll() {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => {
    renderQueued = false;
    renderPage();
  });
}

function applyTheme() {
  document.documentElement.setAttribute('data-theme', getState().settings.theme || 'light');
}

window.addEventListener('hashchange', () => {
  const next = routeIdFromHash();
  if (next !== currentId) {
    currentId = next;
    renderPage();
    window.scrollTo({ top: 0 });
  }
});

subscribe((state, meta) => {
  applyTheme();
  renderAll();
  if (meta && meta.storageError) toast('تعذر الحفظ في المتصفح — المساحة ممكن تكون مليانة', 'error');
});

applyTheme();
currentId = routeIdFromHash();
renderPage();

// تركيز حقل الباركود لو الصفحة الحالية هي الكاشير بعد أي إعادة رسم
window.addEventListener('focus', () => {
  if (currentId === 'pos' && !isModalOpen()) {
    const input = document.getElementById('barcode-input');
    if (input && document.activeElement === document.body) input.focus();
  }
});
