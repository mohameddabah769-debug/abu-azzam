/* إدارة المستخدمين: المالك يضيف كاشير بالإيميل، والكاشير بيدخل بحسابه. */

import { inviteUser, listInvites, removeInvite, getCloudStatus } from '../core/cloud.js';
import { h, modal, toast, field } from './components.js';
import { iconElement } from './icons.js';

export function usersModal() {
  const status = getCloudStatus();
  const listBox = h('div', { class: 'stack' });

  const emailInput = h('input', { class: 'input', type: 'email', placeholder: 'cashier@example.com' });
  const roleSelect = h('select', { class: 'input' }, h('option', { value: 'cashier', text: 'كاشير' }), h('option', { value: 'owner', text: 'مالك' }));

  async function refresh() {
    listBox.innerHTML = '';
    if (!status.configured || !status.session) {
      listBox.append(h('p', { class: 'small muted', text: 'المستخدمين بيظبطوا بعد ما تسجّل دخول للمزامنة.' }));
      return;
    }
    listBox.append(h('p', { class: 'small muted', text: 'اكتب إيميل الكاشير هنا، وهو يعمل حساب بنفس الإيميل فيدخل على نفس المحل أوتوماتيك.' }));
    try {
      const invites = await listInvites();
      if (!invites.length) {
        listBox.append(h('p', { class: 'small', text: 'مفيش مستخدمين مضافين لسه.' }));
      } else {
        for (const invite of invites) {
          listBox.append(
            h(
              'div',
              { class: 'row-line' },
              h('span', {}, h('strong', { text: invite.email }), h('span', { class: 'small muted', text: ` — ${invite.role === 'owner' ? 'مالك' : 'كاشير'}` })),
              h(
                'button',
                {
                  class: 'btn btn--sm btn--danger',
                  type: 'button',
                  onclick: async () => {
                    try {
                      await removeInvite(invite.id);
                      toast('اتشال');
                      refresh();
                    } catch (error) {
                      toast(error.message, 'error');
                    }
                  },
                },
                iconElement('trash'),
                'شيل',
              ),
            ),
          );
        }
      }
    } catch (error) {
      listBox.append(h('div', { class: 'alert', text: error.message }));
    }
  }

  const dialog = modal({
    title: 'المستخدمون',
    body: [
      h('div', { class: 'form-grid' }, field('إيميل المستخدم', emailInput), field('الصلاحية', roleSelect)),
      h(
        'div',
        { class: 'toolbar mt-12' },
        h('div', { class: 'spacer' }),
        h(
          'button',
          {
            class: 'btn btn--primary',
            type: 'button',
            onclick: async () => {
              const email = emailInput.value.trim();
              if (!email || !email.includes('@')) {
                toast('اكتب إيميل صحيح', 'error');
                return;
              }
              try {
                await inviteUser(email, roleSelect.value);
                emailInput.value = '';
                toast('اتضاف — خليه يعمل حساب بنفس الإيميل');
                refresh();
              } catch (error) {
                toast(error.message, 'error');
              }
            },
          },
          iconElement('plus'),
          'إضافة',
        ),
      ),
      h('div', { class: 'divider' }),
      listBox,
    ],
    footer: [h('button', { class: 'btn', type: 'button', onclick: () => dialog.close() }, 'إغلاق')],
  });
  refresh();
}
