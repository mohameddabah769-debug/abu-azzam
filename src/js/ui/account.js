/* الحساب والمزامنة: شريط الحالة، نافذة تسجيل الدخول، وإدارة الجلسة. */

import { isCloudConfigured, CLOUD_CONFIG } from '../config.js';
import { signIn, signUp, signOut, syncNow, getCloudStatus, subscribeCloud, currentSession, changePassword } from '../core/cloud.js';
import { queueSize } from '../core/outbox.js';
import { fmtDateTime } from '../core/format.js';
import { h, modal, toast, field, attempt, confirmDialog } from './components.js';
import { iconElement } from './icons.js';

function label(status) {
  if (!status.configured) return { text: 'محلي', tone: 'muted', hint: 'مفيش سحابة مظبوطة — كل البيانات على الجهاز' };
  if (!status.session) return { text: 'غير متصل', tone: 'muted', hint: 'سجّل الدخول عشان البيانات تترفع وتتزامن' };
  if (status.syncing) return { text: 'بيزامن…', tone: 'info', hint: 'بيرفع وينزّل التغييرات' };
  if (!status.online) return { text: 'بدون نت', tone: 'warn', hint: 'الشغل مستمر محليًا والعمليات هتترفع لما النت يرجع' };
  if (status.lastError) return { text: 'مشكلة مزامنة', tone: 'danger', hint: status.lastError };
  return { text: 'متزامن', tone: 'ok', hint: status.lastSyncAt ? `آخر مزامنة ${fmtDateTime(status.lastSyncAt)}` : 'متصل بالسيرفر' };
}

export function syncPill() {
  const status = getCloudStatus();
  const info = label(status);
  const pill = h(
    'button',
    { class: 'btn btn--sm', id: 'sync-pill', type: 'button', title: info.hint, onclick: () => accountModal() },
    h('span', { class: `dot dot--${info.tone}` }),
    info.text,
    status.pending ? h('span', { class: 'badge badge--warn', text: String(status.pending) }) : null,
  );
  return pill;
}

export function refreshSyncPill() {
  const current = document.getElementById('sync-pill');
  if (!current) return;
  const fresh = syncPill();
  current.replaceWith(fresh);
}

export function accountModal() {
  const status = getCloudStatus();
  const session = currentSession();

  if (!status.configured) {
    const dialog = modal({
      title: 'المزامنة الأونلاين',
      body: [
        h('p', { class: 'small', text: 'النظام شغال دلوقتي محلي على الجهاز. عشان المالك يشوف المبيعات من موبايله، محتاج مشروع Supabase (مجاني) وخطوتين:' }),
        h('ol', { class: 'small', style: { paddingInlineStart: '18px', display: 'grid', gap: '6px' } },
          h('li', { text: 'اعمل مشروع على supabase.com (مجاني) وافتح SQL Editor وشغّل ملف supabase/schema.sql.' }),
          h('li', { text: 'من Project Settings ← API خد Project URL و anon public key وحطهم في src/js/config.js.' }),
        ),
        h('p', { class: 'small muted', text: 'بعد كده تسجّل دخول من نفس النافذة، والكاشير بيدخل بدعوة من المالك.' }),
      ],
      footer: [h('button', { class: 'btn', type: 'button', onclick: () => dialog.close() }, 'تمام')],
    });
    return;
  }

  if (session) {
    const dialog = modal({
      title: 'الحساب والمزامنة',
      body: [
        h('div', { class: 'row-line' }, h('span', { text: 'الإيميل' }), h('strong', { text: session.user ? session.user.email : '—' })),
        h('div', { class: 'row-line' }, h('span', { text: 'الدور' }), h('strong', { text: status.profile ? (status.profile.role === 'owner' ? 'مالك' : 'كاشير') : '—' })),
        h('div', { class: 'row-line' }, h('span', { text: 'آخر مزامنة' }), h('strong', { text: status.lastSyncAt ? fmtDateTime(status.lastSyncAt) : 'لسه' })),
        h('div', { class: 'row-line' }, h('span', { text: 'عمليات مستنية الرفع' }), h('strong', { text: String(queueSize()) })),
        status.lastError ? h('div', { class: 'alert' }, status.lastError) : null,
      ],
      footer: [
        h('button', { class: 'btn btn--primary', type: 'button', onclick: async () => { const result = await syncNow({ force: true }); toast(result.ok ? `تمت المزامنة (${result.pushed} رفع، ${result.pulled} تنزيل)` : 'المزامنة مش ناجحة دلوقتي', result.ok ? 'ok' : 'error'); dialog.close(); } }, iconElement('refresh'), 'مزامنة الآن'),
        h('button', { class: 'btn', type: 'button', onclick: () => { dialog.close(); passwordModal(); } }, 'تغيير كلمة السر'),
        h('button', { class: 'btn', type: 'button', onclick: async () => { await signOut(); toast('اتسجل الخروج'); dialog.close(); location.reload(); } }, 'تسجيل خروج'),
        h('button', { class: 'btn', type: 'button', onclick: () => dialog.close() }, 'إغلاق'),
      ],
    });
    return;
  }

  const emailInput = h('input', { class: 'input', type: 'email', autocomplete: 'username', placeholder: 'you@example.com' });
  const passwordInput = h('input', { class: 'input', type: 'password', autocomplete: 'current-password', placeholder: '••••••••' });
  const storeInput = h('input', { class: 'input', placeholder: 'اسم المحل' });
  const signupBox = h('div', { style: { display: 'none' } }, field('اسم المحل', storeInput));
  let mode = 'signin';

  const title = h('div', { class: 'section-title', text: 'تسجيل الدخول' });
  const submitBtn = h('button', { class: 'btn btn--primary', type: 'button' }, 'دخول');

  const confirmAdopt = (localSales) =>
    confirmDialog({
      title: 'الجهاز فيه بيانات',
      message: `الجهاز ده فيه ${localSales} فاتورة محلية، والسحابة فيها بيانات المحل. عايز تستبدل بيانات الجهاز ببيانات المحل؟ لو مش متأكد الغِ العملية وصدّر نسخة احتياطية الأول.`,
      confirmText: 'استبدال ببيانات المحل',
      danger: true,
    });

  submitBtn.addEventListener('click', async () => {
    submitBtn.disabled = true;
    try {
      if (mode === 'signin') {
        await signIn(emailInput.value.trim(), passwordInput.value, { confirmAdopt });
        toast('تم تسجيل الدخول');
      } else {
        await signUp(emailInput.value.trim(), passwordInput.value, storeInput.value.trim(), { confirmAdopt });
        toast('اتعمل الحساب');
      }
      dialog.close();
    } catch (error) {
      toast(error.message || 'تعذر تسجيل الدخول', 'error');
    } finally {
      submitBtn.disabled = false;
    }
  });

  const dialog = modal({
    title: 'الدخول للمزامنة',
    body: [
      h('p', { class: 'small muted', text: 'المالك بيدخل بحسابه ويشوف كل حاجة من أي جهاز. الكاشير بيدخل بحساب اتعمله بدعوة من المالك.' }),
      field('الإيميل', emailInput),
      field('كلمة السر', passwordInput),
      signupBox,
      h('button', {
        class: 'btn btn--ghost btn--sm',
        type: 'button',
        text: 'معنديش حساب — أعمل حساب محل جديد',
        onclick: (event) => {
          mode = mode === 'signin' ? 'signup' : 'signin';
          signupBox.style.display = mode === 'signup' ? 'flex' : 'none';
          title.textContent = mode === 'signup' ? 'حساب محل جديد' : 'تسجيل الدخول';
          submitBtn.textContent = mode === 'signup' ? 'إنشاء الحساب' : 'دخول';
          event.target.textContent = mode === 'signup' ? 'عندي حساب — دخول' : 'معنديش حساب — أعمل حساب محل جديد';
        },
      }),
    ],
    footer: [submitBtn, h('button', { class: 'btn', type: 'button', onclick: () => dialog.close() }, 'إلغاء')],
  });
  setTimeout(() => emailInput.focus(), 30);
}


/** تغيير كلمة السر من جوه النظام (بتتغير في حساب Supabase نفسه). */
export function passwordModal() {
  const pass = h('input', { class: 'input', type: 'password', autocomplete: 'new-password', dir: 'ltr', placeholder: 'كلمة السر الجديدة' });
  const confirm = h('input', { class: 'input', type: 'password', autocomplete: 'new-password', dir: 'ltr', placeholder: 'تأكيد كلمة السر' });
  const save = h('button', { class: 'btn btn--primary', type: 'button' }, 'حفظ');
  const dialog = modal({
    title: 'تغيير كلمة السر',
    body: [
      h('p', { class: 'small muted', text: 'كلمة السر دي بتبقى كلمة سر حسابك في النظام — هتحتاجها في الدخول على أي جهاز.' }),
      field('كلمة السر الجديدة', pass),
      field('تأكيد كلمة السر', confirm),
    ],
    footer: [save, h('button', { class: 'btn', type: 'button', onclick: () => dialog.close() }, 'إلغاء')],
  });
  save.addEventListener('click', async () => {
    if (pass.value.length < 6) return toast('كلمة السر لازم 6 حروف على الأقل', 'error');
    if (pass.value !== confirm.value) return toast('كلمتين السر مش زي بعض', 'error');
    save.disabled = true;
    try {
      await changePassword(pass.value);
      toast('اتغيرت كلمة السر');
      dialog.close();
    } catch (error) {
      toast(error.message || 'تعذر تغيير كلمة السر', 'error');
    } finally {
      save.disabled = false;
    }
  });
}
