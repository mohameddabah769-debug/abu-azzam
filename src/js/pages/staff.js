/* فريق العمل: المالك يضيف أعضاء باسم وباسورد وصلاحيات — من غير إيميل ولا دعوات. */

import { listStaff, createStaffMember, setStaffPermissions, setStaffActive, setStaffPassword, getCloudStatus } from '../core/cloud.js';
import { PERMISSIONS, permissionLabel } from '../core/permissions.js';
import { h, card, table, badge, modal, toast, field, pageHeader, emptyState, confirmDialog } from '../ui/components.js';
import { iconElement } from '../ui/icons.js';

function permissionChecks(selected = []) {
  const boxes = new Map();
  const grid = h('div', { class: 'perm-grid' });
  for (const perm of PERMISSIONS) {
    const input = h('input', { type: 'checkbox', value: perm.key, checked: selected.includes(perm.key) });
    boxes.set(perm.key, input);
    grid.append(
      h(
        'label',
        { class: 'perm-item' },
        input,
        h('span', {}, h('span', { class: 'perm-item__label', text: perm.label }), h('span', { class: 'small muted', text: perm.hint })),
      ),
    );
  }
  return {
    grid,
    values: () => [...boxes.entries()].filter(([, input]) => input.checked).map(([key]) => key),
  };
}

function permissionBadges(list) {
  if (!list || !list.length) return h('span', { class: 'small muted', text: 'بدون صلاحيات' });
  return h('div', { class: 'chips' }, ...list.map((key) => badge(permissionLabel(key))));
}

export function staffPage(container) {
  const body = h('div', { class: 'stack' });
  let members = [];

  const addBtn = h('button', { class: 'btn btn--primary', type: 'button', onclick: () => openAdd() }, iconElement('plus'), 'إضافة عضو');

  container.append(
    h(
      'div',
      { class: 'stack' },
      pageHeader({
        title: 'فريق العمل',
        subtitle: 'الأعضاء بيدخلوا بالاسم وكود المحل. الصلاحيات بتتنفذ في قاعدة البيانات نفسها.',
        actions: [addBtn],
      }),
      body,
    ),
  );

  function renderList() {
    body.innerHTML = '';
    const status = getCloudStatus();
    if (!status.configured || !status.session) {
      body.append(card({ title: 'فريق العمل', body: h('p', { class: 'small muted', text: 'إدارة الفريق بتحتاج تسجيل دخول ونت.' }) }));
      return;
    }
    if (!members.length) {
      body.append(card({ title: 'مفيش أعضاء لسه', body: emptyState('ضيف أول عضو من زرار «إضافة عضو» — الاسم والباسورد والصلاحيات بس.', 'users') }));
      return;
    }
    const rows = members.map((member) => ({
      ...member,
      key: member.id,
    }));
    body.append(
      card({
        title: `الأعضاء (${members.length})`,
        flush: true,
        body: table({
          columns: [
            {
              key: 'name',
              label: 'الاسم',
              render: (row) =>
                h(
                  'div',
                  {},
                  h('strong', { text: row.name || '—' }),
                  row.role === 'owner' ? h('span', { class: 'small muted', text: ' — المالك' }) : null,
                ),
            },
            { key: 'permissions', label: 'الصلاحيات', render: (row) => (row.role === 'owner' ? badge('كل الصلاحيات') : permissionBadges(row.permissions)) },
            {
              key: 'active',
              label: 'الحالة',
              render: (row) => badge(row.active ? 'نشط' : 'موقوف', row.active ? 'ok' : 'danger'),
            },
            {
              key: 'actions',
              label: 'إجراءات',
              render: (row) =>
                row.role === 'owner'
                  ? h('span', { class: 'small muted', text: '—' })
                  : h(
                      'div',
                      { class: 'row-actions' },
                      h('button', { class: 'btn btn--sm', type: 'button', onclick: () => openPerms(row) }, 'الصلاحيات'),
                      h('button', { class: 'btn btn--sm', type: 'button', onclick: () => openPassword(row) }, 'الباسورد'),
                      h(
                        'button',
                        {
                          class: `btn btn--sm ${row.active ? 'btn--danger' : ''}`,
                          type: 'button',
                          onclick: () => toggleActive(row),
                        },
                        row.active ? 'إيقاف' : 'تشغيل',
                      ),
                    ),
            },
          ],
          rows,
          empty: 'مفيش أعضاء',
        }),
      }),
    );
  }

  async function refresh() {
    try {
      members = await listStaff();
    } catch (error) {
      members = [];
      body.innerHTML = '';
      body.append(h('div', { class: 'alert', text: error.message }));
      return;
    }
    renderList();
  }

  function openAdd() {
    const nameInput = h('input', { class: 'input', placeholder: 'مثلاً: أحمد' });
    const passwordInput = h('input', { class: 'input', type: 'text', placeholder: '٦ حروف على الأقل', dir: 'ltr' });
    const perms = permissionChecks(['sale']);
    const dialog = modal({
      title: 'إضافة عضو',
      body: [
        h('p', { class: 'small muted', text: 'العضو بيدخل من تبويب «عضو فريق» بكود المحل + الاسم + الباسورد. مفيش إيميل ولا دعوة.' }),
        h('div', { class: 'form-grid' }, field('الاسم', nameInput), field('الباسورد', passwordInput)),
        h('div', { class: 'mt-12' }, h('div', { class: 'field__label mb-8', text: 'الصلاحيات' }), perms.grid),
      ],
      footer: [
        h('button', { class: 'btn', type: 'button', onclick: () => dialog.close() }, 'إلغاء'),
        h(
          'button',
          {
            class: 'btn btn--primary',
            type: 'button',
            onclick: async (event) => {
              const button = event.currentTarget;
              const chosen = perms.values();
              if (!nameInput.value.trim()) return toast('اكتب اسم العضو', 'error');
              if (passwordInput.value.length < 6) return toast('الباسورد لازم ٦ حروف على الأقل', 'error');
              if (!chosen.length) return toast('اختار صلاحية واحدة على الأقل', 'error');
              button.disabled = true;
              button.textContent = 'بيضيف…';
              try {
                await createStaffMember({ name: nameInput.value.trim(), password: passwordInput.value, permissions: chosen });
                dialog.close();
                toast('اتضاف العضو — يقدر يدخل بالاسم دلوقتي');
                refresh();
              } catch (error) {
                toast(error.message, 'error');
              } finally {
                button.disabled = false;
                button.textContent = 'إضافة';
              }
            },
          },
          'إضافة',
        ),
      ],
    });
  }

  function openPerms(member) {
    const perms = permissionChecks(member.permissions || []);
    const dialog = modal({
      title: `صلاحيات ${member.name}`,
      body: [h('div', { class: 'field__label mb-8', text: 'الصلاحيات' }), perms.grid],
      footer: [
        h('button', { class: 'btn', type: 'button', onclick: () => dialog.close() }, 'إلغاء'),
        h(
          'button',
          {
            class: 'btn btn--primary',
            type: 'button',
            onclick: async (event) => {
              const button = event.currentTarget;
              button.disabled = true;
              try {
                await setStaffPermissions(member.id, perms.values());
                dialog.close();
                toast('اتحفظت الصلاحيات');
                refresh();
              } catch (error) {
                toast(error.message, 'error');
              } finally {
                button.disabled = false;
              }
            },
          },
          'حفظ',
        ),
      ],
    });
  }

  function openPassword(member) {
    const passwordInput = h('input', { class: 'input', type: 'text', placeholder: 'الباسورد الجديد', dir: 'ltr' });
    const dialog = modal({
      title: `تغيير باسورد ${member.name}`,
      body: [field('الباسورد الجديد', passwordInput, '٦ حروف على الأقل. العضو هيستخدمه في الدخول من أول مرة.')],
      footer: [
        h('button', { class: 'btn', type: 'button', onclick: () => dialog.close() }, 'إلغاء'),
        h(
          'button',
          {
            class: 'btn btn--primary',
            type: 'button',
            onclick: async (event) => {
              const button = event.currentTarget;
              if (passwordInput.value.length < 6) return toast('الباسورد لازم ٦ حروف على الأقل', 'error');
              button.disabled = true;
              try {
                await setStaffPassword(member.id, passwordInput.value);
                dialog.close();
                toast('اتغيّر الباسورد');
              } catch (error) {
                toast(error.message, 'error');
              } finally {
                button.disabled = false;
              }
            },
          },
          'حفظ',
        ),
      ],
    });
  }

  async function toggleActive(member) {
    if (member.active) {
      const ok = await confirmDialog({
        title: 'إيقاف العضو',
        message: `إيقاف ${member.name}؟ مش هيقدر يدخل ولا يكتب أي حاجة لحد ما تشغّله تاني.`,
        confirmText: 'إيقاف',
        danger: true,
      });
      if (!ok) return;
    }
    try {
      await setStaffActive(member.id, !member.active);
      toast(member.active ? 'اتوقف العضو' : 'اتشغّل العضو');
      refresh();
    } catch (error) {
      toast(error.message, 'error');
    }
  }

  renderList();
  refresh();
}
