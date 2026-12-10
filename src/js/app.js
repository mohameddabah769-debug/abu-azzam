/* تشغيل التطبيق: القائمة، الراوتر، الوضع الليلي/النهاري، وتحديث الصفحات. */

import { getState, subscribe, setLocalChangeHandler } from './core/store.js';
import { updateSettings } from './core/actions.js';
import { lowStockItems } from './core/calc.js';
import { fmtDate } from './core/format.js';
import { h, isModalOpen, toast } from './ui/components.js';
import { iconElement } from './ui/icons.js';

import { dashboardPage } from './pages/dashboard.js';
import { posPage } from './pages/pos.js';
import { returnsPage } from './pages/returns.js';
import { customersPage } from './pages/customers.js';
import { productsPage } from './pages/products.js';
import { purchasesPage } from './pages/purchases.js';
import { suppliersPage } from './pages/suppliers.js';
import { expensesPage } from './pages/expenses.js';
import { reportsPage } from './pages/reports.js';
import { settingsPage } from './pages/settings.js';
import { staffPage } from './pages/staff.js';
import { initCloud, startAutoSync, trackLocalChange, subscribeCloud, isOwner, hasPermission, getCloudStatus, currentSession } from './core/cloud.js';
import { isCloudConfigured } from './config.js';
import { renderGate } from './ui/gate.js';
import { syncPill, refreshSyncPill, accountModal } from './ui/account.js';

export const ROUTES = [
  { id: 'dashboard', title: 'لوحة التحكم', icon: 'dashboard', render: dashboardPage, group: 'المتابعة', ownerOnly: true, permission: 'reports' },
  { id: 'pos', title: 'الكاشير', icon: 'cart', render: posPage, group: 'البيع', permission: 'sale' },
  { id: 'returns', title: 'المرتجعات', icon: 'refresh', render: returnsPage, group: 'البيع', permission: 'returns' },
  { id: 'products', title: 'المنتجات والمخزون', icon: 'box', render: productsPage, group: 'المخزون', permission: 'products' },
  { id: 'purchases', title: 'المشتريات', icon: 'truck', render: purchasesPage, group: 'المخزون', permission: 'purchases' },
  { id: 'suppliers', title: 'الموردين', icon: 'users', render: suppliersPage, group: 'المخزون', permission: 'purchases' },
  { id: 'customers', title: 'العملاء والآجل', icon: 'users', render: customersPage, group: 'المالية', permission: 'sale' },
  { id: 'expenses', title: 'المصروفات والخزينة', icon: 'wallet', render: expensesPage, group: 'المالية', permission: 'purchases' },
  { id: 'reports', title: 'التقارير', icon: 'chart', render: reportsPage, group: 'المالية', permission: 'reports' },
  { id: 'staff', title: 'فريق العمل', icon: 'users', render: staffPage, group: 'النظام', ownerOnly: true, permission: 'staff' },
  { id: 'settings', title: 'الإعدادات', icon: 'settings', render: settingsPage, group: 'النظام', ownerOnly: true },
];

const view = document.getElementById('view');
const sidebar = document.getElementById('sidebar');
const topbar = document.getElementById('topbar');

let currentId = 'dashboard';
let renderQueued = false;

function visibleRoutes() {
  if (isOwner()) return ROUTES;
  const allowed = ROUTES.filter((route) => !route.ownerOnly && (!route.permission || hasPermission(route.permission)));
  return allowed.length ? allowed : ROUTES.filter((route) => route.id === 'pos');
}

function routeIdFromHash() {
  const id = location.hash.replace(/^#\/?/, '');
  return visibleRoutes().some((route) => route.id === id) ? id : 'dashboard';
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
  for (const route of visibleRoutes()) {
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
  const cloud = getCloudStatus();
  const footerText = !cloud.configured
    ? 'البيانات محفوظة على الجهاز'
    : cloud.session
      ? cloud.profile && cloud.profile.role === 'cashier'
        ? 'متصل كمحاسب'
        : 'متزامن مع السحابة'
      : 'السحابة مش متصلة';
  sidebar.append(
    h(
      'div',
      { class: 'sidebar__foot' },
      h('div', { text: footerText }),
      h('div', { text: 'نسخة ' + (state.meta.version || 1) }),
    ),
  );
}

function renderTopbar() {
  const state = getState();
  const route = visibleRoutes().find((r) => r.id === currentId) || visibleRoutes()[0];
  const isDark = state.settings.theme === 'dark';
  topbar.innerHTML = '';
  topbar.append(
    h('div', {}, h('div', { class: 'topbar__title', text: route ? route.title : '' }), h('div', { class: 'topbar__meta', text: `${fmtDate(new Date())} — ${state.settings.storeName}` })),
    h('div', { class: 'topbar__spacer' }),
    h(
      'div',
      { class: 'topbar__actions' },
      h('button', { class: 'btn btn--primary', onclick: () => navigate('pos') }, iconElement('plus'), 'بيع جديد'),
      syncPill(),
      h('button', { class: 'btn btn--icon', title: 'الحساب والمزامنة', 'aria-label': 'الحساب والمزامنة', onclick: () => accountModal() }, iconElement('users')),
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
  const allowed = visibleRoutes();
  const route = allowed.find((r) => r.id === currentId) || allowed[0];
  if (route.id !== currentId) {
    currentId = route.id;
    history.replaceState(null, '', `#/${route.id}`);
  }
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

function boot() {
  currentId = routeIdFromHash();
  renderPage();
}

// القفل: مفيش شاشة من النظام بتظهر قبل تسجيل الدخول
if (!currentSession()) {
  renderGate({ onDone: () => location.reload() });
} else {
  boot();
}

// المزامنة: أي تغيير محلي يتسجل في طابور الرفع، والواجهة تتحدث مع حالة السحابة
setLocalChangeHandler(trackLocalChange);
let lastRole = null;
subscribeCloud(() => {
  refreshSyncPill();
  const role = getCloudStatus().profile ? getCloudStatus().profile.role : null;
  if (role !== lastRole) {
    lastRole = role;
    renderPage();
  } else {
    renderSidebar();
  }
});
initCloud()
  .then(() => startAutoSync({ intervalMs: 20000 }))
  .catch((error) => console.warn('sync init failed', error));

// تركيز حقل الباركود لو الصفحة الحالية هي الكاشير بعد أي إعادة رسم
window.addEventListener('focus', () => {
  if (currentId === 'pos' && !isModalOpen()) {
    const input = document.getElementById('barcode-input');
    if (input && document.activeElement === document.body) input.focus();
  }
});
