/* الإعدادات: بيانات المحل، الوضع، النسخ الاحتياطي، وإعادة ضبط المصنع. */

import { getState } from '../core/store.js';
import { updateSettings, exportBackupJson, importBackupJson, resetToSeed } from '../core/actions.js';
import { money, fmtDateTime, todayKey } from '../core/format.js';
import { stockValue, rangeStats } from '../core/calc.js';
import { h, card, toast, attempt, field, pageHeader, confirmDialog, downloadFile, statCard } from '../ui/components.js';
import { iconElement } from '../ui/icons.js';
import { accountModal } from '../ui/account.js';
import { getCloudStatus, isOwner } from '../core/cloud.js';

export function settingsPage(container, ctx) {
  const state = getState();
  const settings = state.settings;
  const currency = settings.currency;

  const nameInput = h('input', { class: 'input', value: settings.storeName });
  const nameEnInput = h('input', { class: 'input', value: settings.storeNameEn || '' });
  const phoneInput = h('input', { class: 'input', value: settings.phone || '', placeholder: 'رقم المحل (يظهر على الفاتورة)' });
  const addressInput = h('input', { class: 'input', value: settings.address || '', placeholder: 'عنوان المحل' });
  const currencyInput = h('input', { class: 'input', value: settings.currency || 'ج.م' });
  const expiryInput = h('input', { class: 'input', type: 'number', min: '0', step: '1', value: String(settings.expiryAlertDays) });

  const saveSettings = () => {
    const result = attempt(() =>
      updateSettings({
        storeName: nameInput.value.trim() || settings.storeName,
        storeNameEn: nameEnInput.value.trim(),
        phone: phoneInput.value.trim(),
        address: addressInput.value.trim(),
        currency: currencyInput.value.trim() || 'ج.م',
        expiryAlertDays: Number(expiryInput.value) || 30,
      }),
    );
    if (result) toast('اتحفظت الإعدادات');
  };

  const fileInput = h('input', {
    type: 'file',
    accept: 'application/json,.json',
    style: { display: 'none' },
    onchange: async (event) => {
      const file = event.target.files && event.target.files[0];
      if (!file) return;
      const confirmed = await confirmDialog({
        title: 'استيراد نسخة احتياطية',
        message: 'الاستيراد هيستبدل كل البيانات الحالية بالنسخة اللي في الملف. تأكد إنك صدّرت نسخة من البيانات الحالية الأول.',
        confirmText: 'استيراد',
        danger: true,
      });
      if (!confirmed) {
        event.target.value = '';
        return;
      }
      const text = await file.text();
      if (attempt(() => importBackupJson(text))) toast('اتستوردت النسخة الاحتياطية');
      event.target.value = '';
    },
  });

  const themeSeg = h('div', { class: 'seg' });
  const renderTheme = () => {
    themeSeg.innerHTML = '';
    for (const [value, label] of [['light', 'نهاري'], ['dark', 'ليلي']]) {
      themeSeg.append(
        h('button', {
          class: getState().settings.theme === value ? 'is-active' : '',
          type: 'button',
          text: label,
          onclick: () => {
            document.documentElement.setAttribute('data-theme', value);
            updateSettings({ theme: value });
            renderTheme();
          },
        }),
      );
    }
  };
  renderTheme();

  const autoPrintToggle = h('input', {
    type: 'checkbox',
    checked: Boolean(settings.autoPrint),
    onchange: (event) => {
      updateSettings({ autoPrint: event.target.checked });
      toast(event.target.checked ? 'الطباعة التلقائية شغالة' : 'الطباعة التلقائية اتقفلت');
    },
  });

  const today = todayKey();
  const monthStart = `${today.slice(0, 7)}-01`;
  const month = rangeStats(state, monthStart, today);

  container.append(
    pageHeader({ title: 'الإعدادات', subtitle: 'بيانات المحل، الطباعة، والنسخ الاحتياطي' }),
    h(
      'div',
      { class: 'grid grid--stats' },
      statCard({ label: 'قيمة المخزون', value: money(stockValue(state), currency), icon: 'box' }),
      statCard({ label: 'مبيعات الشهر', value: money(month.revenue, currency), icon: 'money', tone: 'primary' }),
      statCard({ label: 'عدد الحركات', value: String(state.stockMovements.length), icon: 'refresh' }),
      statCard({ label: 'آخر تحديث', value: settings.updatedAt ? fmtDateTime(settings.updatedAt) : '—', icon: 'clock' }),
    ),
    card({
      title: 'بيانات المحل',
      body: [
        h('div', { class: 'form-grid' }, field('اسم المحل (عربي)', nameInput), field('الاسم بالإنجليزي', nameEnInput)),
        h('div', { class: 'form-grid' }, field('رقم التليفون', phoneInput), field('العنوان', addressInput)),
        h('div', { class: 'form-grid' }, field('العملة', currencyInput), field('تنبيه الصلاحية (أيام)', expiryInput, 'الأصناف اللي باقي لها أقل من كده تظهر في التنبيهات')),
        h('div', { class: 'toolbar mt-12' }, h('div', { class: 'spacer' }), h('button', { class: 'btn btn--primary', type: 'button', onclick: saveSettings }, 'حفظ الإعدادات')),
      ],
    }),
    h(
      'div',
      { class: 'grid grid--even' },
      card({
        title: 'العرض والطباعة',
        body: [
          h('div', { class: 'row-line' }, h('span', { text: 'وضع الواجهة' }), themeSeg),
          h('div', { class: 'row-line mt-12' }, h('span', { text: 'طباعة الفاتورة تلقائيًا بعد البيع' }), autoPrintToggle),
          h('p', { class: 'small muted mt-12', text: 'الفاتورة مصممة لطابعة حرارية ٨٠ مم. من نافذة الطباعة اختار الطابعة ومقاس الورق ٨٠ مم.' }),
        ],
      }),
      card({
        title: 'النسخ الاحتياطي',
        body: [
          h('p', { class: 'small muted', text: 'البيانات محفوظة في المتصفح على الجهاز ده. صدّر نسخة JSON بانتظام، واستخدمها للنقل لجهاز تاني أو للاسترجاع.' }),
          h(
            'div',
            { class: 'toolbar mt-12' },
            h(
              'button',
              {
                class: 'btn btn--primary',
                type: 'button',
                onclick: () => {
                  downloadFile(`abu-azzam-backup-${todayKey()}.json`, exportBackupJson());
                  toast('اتصدّرت النسخة الاحتياطية');
                },
              },
              iconElement('download'),
              'تصدير نسخة',
            ),
            h('button', { class: 'btn', type: 'button', onclick: () => fileInput.click() }, iconElement('upload'), 'استيراد نسخة'),
            fileInput,
          ),
        ],
      }),
    ),
    card({
      title: 'كود المحل والفريق',
      body: [
        (() => {
          const cloud = getCloudStatus();
          const line = !cloud.configured
            ? 'الشغل محلي على الجهاز. لو عايز المالك يتابع من موبايله والكاشير يشتغل من جهاز تاني، اضبط السحابة من زر الحساب فوق.'
            : cloud.session
              ? `متصل${cloud.profile && cloud.profile.name ? ' — ' + cloud.profile.name : ''}${cloud.profile && cloud.profile.role ? ' (' + (cloud.profile.role === 'owner' ? 'مالك' : 'كاشير') + ')' : ''}`
              : 'السحابة مظبوطة بس مش مسجّل دخول.';
          return h('p', { class: 'small muted', text: line });
        })(),
        (() => {
          const profile = getCloudStatus().profile;
          const code = profile && profile.stores && profile.stores.code ? profile.stores.code : '';
          if (!code) return h('p', { class: 'small muted', text: 'كود المحل بيظهر بعد أول دخول ونت.' });
          return h(
            'div',
            { class: 'store-code' },
            h('div', { class: 'small muted', text: 'كود المحل — اديه لأعضاء فريقك عشان يدخلوا بالاسم:' }),
            h('div', { class: 'store-code__value', dir: 'ltr', text: code }),
          );
        })(),
        h(
          'div',
          { class: 'toolbar mt-12' },
          isOwner() ? h('button', { class: 'btn btn--primary', type: 'button', onclick: () => ctx.navigate('staff') }, iconElement('users'), 'فريق العمل') : null,
          h('button', { class: 'btn', type: 'button', onclick: () => accountModal() }, iconElement('refresh'), 'الحساب والمزامنة'),
        ),
      ],
    }),
    card({
      title: 'إعادة ضبط بيانات المصنع',
      body: [
        h('p', { class: 'small muted', text: 'بترجّع النظام لبيانات أبو عزام التأسيسية (٢٤ صنف، ٦ أقسام، ٣ موردين، فواتير تجريبية). أي بيانات أضفتها هتتمسح — صدّر نسخة الأول.' }),
        h(
          'div',
          { class: 'toolbar mt-12' },
          h(
            'button',
            {
              class: 'btn btn--danger',
              type: 'button',
              onclick: async () => {
                const confirmed = await confirmDialog({
                  title: 'إعادة ضبط بيانات المصنع',
                  message: 'كل البيانات الحالية هتتمسح وترجع بيانات المصنع الأصلية. متأكد؟',
                  confirmText: 'إعادة الضبط',
                  danger: true,
                });
                if (confirmed && attempt(() => resetToSeed())) toast('اترجعت بيانات المصنع');
              },
            },
            iconElement('refresh'),
            'إعادة الضبط',
          ),
        ),
      ],
    }),
  );
}
