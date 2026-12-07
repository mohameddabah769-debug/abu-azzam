/* شاشة القفل: مفيش أي شاشة من النظام بتظهر قبل تسجيل الدخول. */

import { isCloudConfigured } from '../config.js';
import { signIn, signUp, cachedProfile, linkDevice, isOwner, resolveStaffEmail } from '../core/cloud.js';
import { startClean, updateSettings } from '../core/actions.js';
import { getState } from '../core/store.js';
import { h, modal, field, toast } from './components.js';

const SETUP_KEY = 'abu-azzam-setup.v1';

/** بعد أول دخول على الجهاز: اختيار البداية (نضيف افتراضيًا أو بيانات تجريبية). */
function afterLogin(onDone, typedStoreName) {
  if (localStorage.getItem(SETUP_KEY) || !isOwner()) {
    return linkDevice().then(() => onDone());
  }

  return new Promise((resolve) => {
    const cleanRadio = h('input', { type: 'radio', name: 'start-mode', value: 'clean', checked: true });
    const demoRadio = h('input', { type: 'radio', name: 'start-mode', value: 'demo' });
    const nameInput = h('input', { class: 'input', value: typedStoreName || getState().settings.storeName || '' });

    const option = (radio, title, desc) =>
      h(
        'label',
        { class: 'start-option' },
        radio,
        h('div', {}, h('div', { class: 'start-option__title', text: title }), h('div', { class: 'small muted', text: desc })),
      );

    const dialog = modal({
      title: 'ابدأ إزاي؟',
      body: [
        h('p', { class: 'small muted', text: 'ده أول دخول على الجهاز. اختار بداية المحل — الاختيار بيتم مرة واحدة قبل أي رفع للسحابة.' }),
        option(cleanRadio, 'ابدأ نضيف (مُستحسن)', 'مفيش أصناف ولا فواتير. تضيف أصنافك بنفسك من شاشة المنتجات، ومفيش أي بيانات تجريبية تترفع للسحابة.'),
        option(demoRadio, 'ابدأ ببيانات تجريبية', '٢٤ صنف و٣ فواتير تجريبية للتجربة والتدريب. البيانات دي هتترفع على السحابة وتظهر على كل الأجهزة.'),
        h('div', { class: 'mt-12' }, field('اسم المحل', nameInput)),
      ],
      footer: [
        h('button', {
          class: 'btn btn--primary',
          type: 'button',
          onclick: async () => {
            const clean = cleanRadio.checked;
            const storeName = nameInput.value.trim();
            dialog.close();
            if (clean) startClean(storeName ? { storeName } : {});
            else if (storeName) updateSettings({ storeName });
            localStorage.setItem(SETUP_KEY, clean ? 'clean' : 'demo');
            await linkDevice().catch(() => {});
            toast(clean ? 'بدأت نضيف — ضيف أصنافك من شاشة المنتجات' : 'بدأت ببيانات تجريبية');
            resolve();
            onDone();
          },
        }, 'ابدأ'),
      ],
      dismissible: false,
    });
  });
}

/** بتتعرض بدل التطبيق كله. onDone بيتنادى بعد نجاح الدخول. */
export function renderGate({ onDone }) {
  document.getElementById('app').style.display = 'none';

  // المالك: إيميل + باسورد
  const emailInput = h('input', { class: 'input', type: 'email', autocomplete: 'username', placeholder: 'you@example.com', dir: 'ltr' });
  // عضو الفريق: كود المحل + الاسم + باسورد
  const codeInput = h('input', { class: 'input', placeholder: 'SANAD-XXXX', dir: 'ltr', autocapitalize: 'characters' });
  const nameInput = h('input', { class: 'input', placeholder: 'اسمك زي ما المالك كتبه', dir: 'auto' });
  // محل جديد: اسم المحل + كود التفعيل
  const storeInput = h('input', { class: 'input', placeholder: 'اسم المحل' });
  const activationInput = h('input', { class: 'input', placeholder: 'SANAD-XXXX', dir: 'ltr', autocapitalize: 'characters' });

  const passwordInput = h('input', { class: 'input', type: 'password', autocomplete: 'current-password', placeholder: '••••••••', dir: 'ltr' });
  const errorBox = h('div', { class: 'gate__error', style: { display: 'none' } });
  const submitBtn = h('button', { class: 'btn btn--primary gate__submit', type: 'submit' }, 'دخول');
  const title = h('div', { class: 'gate__title', text: 'تسجيل الدخول' });
  const subtitle = h('div', { class: 'gate__sub', text: 'ادخل بحساب المحل عشان تفتح النظام.' });
  const statusLine = h('div', { class: 'gate__status' });

  const ownerField = h('label', { class: 'field' }, h('span', { class: 'field__label', text: 'إيميل المالك' }), emailInput);
  const codeField = h('label', { class: 'field' }, h('span', { class: 'field__label', text: 'كود المحل' }), codeInput);
  const nameField = h('label', { class: 'field' }, h('span', { class: 'field__label', text: 'اسمك في الفريق' }), nameInput);
  const storeField = h('label', { class: 'field', style: { display: 'none' } }, h('span', { class: 'field__label', text: 'اسم المحل' }), storeInput);
  const activationField = h('label', { class: 'field', style: { display: 'none' } }, h('span', { class: 'field__label', text: 'كود التفعيل (من سند)' }), activationInput);
  const passwordField = h('label', { class: 'field' }, h('span', { class: 'field__label', text: 'كلمة السر' }), passwordInput);

  const ownerTab = h('button', { class: 'btn btn--sm btn--ghost', type: 'button', text: 'المالك' });
  const staffTab = h('button', { class: 'btn btn--sm btn--ghost', type: 'button', text: 'عضو فريق' });
  const tabs = h('div', { class: 'gate__tabs' }, ownerTab, staffTab);
  const toggleBtn = h('button', { class: 'btn btn--ghost btn--sm', type: 'button', text: 'أول مرة؟ إنشاء حساب محل جديد' });

  let mode = 'owner';

  function setMode(next) {
    mode = next;
    const signup = mode === 'signup';
    const staff = mode === 'staff';
    title.textContent = signup ? 'إنشاء حساب محل' : 'تسجيل الدخول';
    subtitle.textContent = signup
      ? 'إنشاء محل جديد محتاج كود تفعيل من سند. أول حساب في المحل بيكون المالك.'
      : staff
        ? 'اكتب كود المحل اللي المالك بيديه لك، واسمك، وكلمة السر.'
        : 'المالك يدخل بإيميله وكلمة السر.';
    submitBtn.textContent = signup ? 'إنشاء الحساب' : 'دخول';
    ownerField.style.display = mode === 'owner' ? 'flex' : 'none';
    codeField.style.display = staff ? 'flex' : 'none';
    nameField.style.display = staff ? 'flex' : 'none';
    storeField.style.display = signup ? 'flex' : 'none';
    activationField.style.display = signup ? 'flex' : 'none';
    tabs.style.display = signup ? 'none' : 'flex';
    ownerTab.className = `btn btn--sm ${mode === 'owner' ? 'btn--primary' : 'btn--ghost'}`;
    staffTab.className = `btn btn--sm ${staff ? 'btn--primary' : 'btn--ghost'}`;
    toggleBtn.textContent = signup ? 'عندي حساب — دخول' : 'أول مرة؟ إنشاء حساب محل جديد';
    errorBox.style.display = 'none';
  }

  function showError(message) {
    errorBox.textContent = message;
    errorBox.style.display = 'block';
  }

  ownerTab.addEventListener('click', () => setMode('owner'));
  staffTab.addEventListener('click', () => setMode('staff'));
  toggleBtn.addEventListener('click', () => setMode(mode === 'signup' ? 'owner' : 'signup'));

  const form = h(
    'form',
    {
      class: 'gate__form',
      onsubmit: async (event) => {
        event.preventDefault();
        errorBox.style.display = 'none';
        const password = passwordInput.value;
        submitBtn.disabled = true;
        submitBtn.textContent = 'بيدخل…';
        try {
          if (mode === 'signup') {
            const email = emailInput.value.trim();
            if (!email || !email.includes('@')) throw new Error('اكتب إيميل صحيح');
            if (!storeInput.value.trim()) throw new Error('اكتب اسم المحل');
            if (!activationInput.value.trim()) throw new Error('اكتب كود التفعيل اللي جالك من سند');
            if (!password) throw new Error('اكتب كلمة السر');
            await signUp(email, password, storeInput.value.trim(), { activationCode: activationInput.value.trim(), deferLink: true });
            await afterLogin(onDone, storeInput.value.trim());
          } else if (mode === 'staff') {
            if (!codeInput.value.trim()) throw new Error('اكتب كود المحل');
            if (!nameInput.value.trim()) throw new Error('اكتب اسمك');
            if (!password) throw new Error('اكتب كلمة السر');
            const email = await resolveStaffEmail(codeInput.value.trim(), nameInput.value.trim());
            await signIn(email, password, { deferLink: true });
            await afterLogin(onDone);
          } else {
            const email = emailInput.value.trim();
            if (!email || !email.includes('@')) throw new Error('اكتب إيميل صحيح');
            if (!password) throw new Error('اكتب كلمة السر');
            await signIn(email, password, { deferLink: true });
            await afterLogin(onDone);
          }
        } catch (error) {
          showError(error.message || 'تعذر تسجيل الدخول');
        } finally {
          submitBtn.disabled = false;
          submitBtn.textContent = mode === 'signup' ? 'إنشاء الحساب' : 'دخول';
        }
      },
    },
    tabs,
    ownerField,
    codeField,
    nameField,
    storeField,
    activationField,
    passwordField,
    errorBox,
    submitBtn,
  );

  const card = h(
    'div',
    { class: 'gate__card' },
    h(
      'div',
      { class: 'gate__brand' },
      h('div', { class: 'brand__mark', text: 'أ' }),
      h('div', {}, h('div', { class: 'brand__name', text: 'أبو عزام' }), h('div', { class: 'brand__sub', text: 'نقاط بيع وإدارة مخزون' })),
    ),
    title,
    subtitle,
    form,
    toggleBtn,
    statusLine,
  );

  const gate = h('div', { class: 'gate', id: 'gate' }, card);

  if (!isCloudConfigured()) {
    form.style.display = 'none';
    toggleBtn.style.display = 'none';
    title.textContent = 'النظام مقفول';
    subtitle.textContent = 'لازم يتظبط مشروع Supabase الأول (الرابط والمفتاح في src/js/config.js) عشان تقدر تدخل.';
    statusLine.append(h('div', { class: 'gate__note', text: 'من غير ضبط المشروع مفيش حسابات دخول، والنظام مش بيفتح.' }));
  } else {
    statusLine.append(h('div', { class: 'gate__note', text: 'أول دخول على الجهاز محتاج نت مرة واحدة. بعد كده الجهاز بيفضل داخل حتى لو النت قطع.' }));
  }

  document.body.append(gate);

  const cached = cachedProfile();
  if (cached && isCloudConfigured() && cached.role === 'owner') emailInput.value = cached.email || '';
  setMode('owner');
  setTimeout(() => emailInput.focus(), 40);
  return gate;
}
