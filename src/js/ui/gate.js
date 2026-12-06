/* شاشة القفل: مفيش أي شاشة من النظام بتظهر قبل تسجيل الدخول. */

import { isCloudConfigured } from '../config.js';
import { signIn, signUp, cachedProfile } from '../core/cloud.js';
import { h } from './components.js';

/** بتتعرض بدل التطبيق كله. onDone بيتنادى بعد نجاح الدخول. */
export function renderGate({ onDone }) {
  document.getElementById('app').style.display = 'none';

  const emailInput = h('input', { class: 'input', type: 'email', autocomplete: 'username', placeholder: 'you@example.com', dir: 'ltr' });
  const passwordInput = h('input', { class: 'input', type: 'password', autocomplete: 'current-password', placeholder: '••••••••', dir: 'ltr' });
  const storeInput = h('input', { class: 'input', placeholder: 'اسم المحل' });
  const errorBox = h('div', { class: 'gate__error', style: { display: 'none' } });
  const submitBtn = h('button', { class: 'btn btn--primary gate__submit', type: 'submit' }, 'دخول');
  const title = h('div', { class: 'gate__title', text: 'تسجيل الدخول' });
  const subtitle = h('div', { class: 'gate__sub', text: 'ادخل بحساب المحل عشان تفتح النظام.' });
  const storeField = h('label', { class: 'field', style: { display: 'none' } }, h('span', { class: 'field__label', text: 'اسم المحل' }), storeInput);
  const toggleBtn = h('button', { class: 'btn btn--ghost btn--sm', type: 'button', text: 'أول مرة؟ إنشاء حساب محل جديد' });
  const statusLine = h('div', { class: 'gate__status' });

  let mode = 'signin';

  function setMode(next) {
    mode = next;
    const signup = mode === 'signup';
    title.textContent = signup ? 'إنشاء حساب محل' : 'تسجيل الدخول';
    subtitle.textContent = signup ? 'أول حساب في المحل بيكون المالك، وبعد كده يضيف الكاشير من الإعدادات.' : 'ادخل بحساب المحل عشان تفتح النظام.';
    submitBtn.textContent = signup ? 'إنشاء الحساب' : 'دخول';
    storeField.style.display = signup ? 'flex' : 'none';
    toggleBtn.textContent = signup ? 'عندي حساب — دخول' : 'أول مرة؟ إنشاء حساب محل جديد';
    errorBox.style.display = 'none';
  }

  function showError(message) {
    errorBox.textContent = message;
    errorBox.style.display = 'block';
  }

  toggleBtn.addEventListener('click', () => setMode(mode === 'signin' ? 'signup' : 'signin'));

  const form = h(
    'form',
    {
      class: 'gate__form',
      onsubmit: async (event) => {
        event.preventDefault();
        errorBox.style.display = 'none';
        const email = emailInput.value.trim();
        const password = passwordInput.value;
        if (!email || !email.includes('@')) return showError('اكتب إيميل صحيح');
        if (!password) return showError('اكتب كلمة السر');
        submitBtn.disabled = true;
        submitBtn.textContent = 'بيدخل…';
        try {
          if (mode === 'signin') await signIn(email, password);
          else await signUp(email, password, storeInput.value.trim());
          onDone();
        } catch (error) {
          showError(error.message || 'تعذر تسجيل الدخول');
        } finally {
          submitBtn.disabled = false;
          submitBtn.textContent = mode === 'signup' ? 'إنشاء الحساب' : 'دخول';
        }
      },
    },
    h('label', { class: 'field' }, h('span', { class: 'field__label', text: 'الإيميل' }), emailInput),
    h('label', { class: 'field' }, h('span', { class: 'field__label', text: 'كلمة السر' }), passwordInput),
    storeField,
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
  if (cached && isCloudConfigured()) emailInput.value = cached.email || '';
  setTimeout(() => emailInput.focus(), 40);
  return gate;
}
