import LoginLinkButton from '../components/LoginLinkButton';
import { useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useOrganization } from '../context/OrganizationContext';
import { groupsService, usersService } from '../services';
import { db } from '../services/supabase';
import type { NewAdminInput, OrganizationOption, UserPatch, UserRow } from '../services/usersService';
import { useAsync } from '../hooks/useAsync';
import PageHeader from '../components/PageHeader';
import DataTable, { type Column } from '../components/DataTable';
import { SearchInput, Field, Input, Select } from '../components/Fields';
import Button from '../components/Button';
import Modal from '../components/Modal';
import ProfileFaceEnroll from '../components/ProfileFaceEnroll';
import { ErrorBox, Toast } from '../components/Feedback';
import { ROLE_LABEL } from '../utils/constants';
import { errorMessage } from '../utils/format';
import type { NewUserInput, Role } from '../types';
import { getAcademicAccountEmail, setAcademicAccountEmail, teacherOversightService } from '../services/teacherOversightService';

type UserForm = NewUserInput & { phone: string; job_title: string };

const empty: UserForm = {
  email: '',
  password: '',
  full_name: '',
  role: 'group_leader',
  group_id: null,
  phone: '',
  job_title: ''
};
const emptyAdmin: NewAdminInput = { email: '', password: '', full_name: '', phone: '', job_title: '', organization_id: null };

export default function Users() {
  const { isReadOnly } = useAuth();
  const { activeOrganizationId } = useOrganization();
  const users = useAsync(() => usersService.list(), []);
  const groups = useAsync(() => groupsService.list(false, activeOrganizationId), [activeOrganizationId]);
  const orgs = useAsync<OrganizationOption[]>(() => usersService.listOrganizations(), []);
  const me = useAsync(async () => {
    const uid = (await db().auth.getUser()).data.user?.id ?? null;
    if (!uid) return { id: null as string | null, is_primary: false };
    const { data } = await db().from('profiles').select('is_primary').eq('id', uid).maybeSingle();
    return { id: uid, is_primary: data?.is_primary === true };
  }, []);
  const [q, setQ] = useState('');
  const [form, setForm] = useState<UserForm | null>(null);
  const [adminForm, setAdminForm] = useState<NewAdminInput | null>(null);
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState<UserRow | null>(null);
  const [faceUser, setFaceUser] = useState<UserRow | null>(null);
  const [newPass, setNewPass] = useState('');
  const [toast, setToast] = useState<{ m: string; t: 'ok' | 'err' } | null>(null);
  const [tFullName, setTFullName] = useState('');
  const [tFaceToken, setTFaceToken] = useState('');
  const [academicEmail, setAcademicEmail] = useState(() => getAcademicAccountEmail());

  const handleSaveAcademicEmail = () => {
    try {
      const saved = setAcademicAccountEmail(academicEmail);
      setAcademicEmail(saved);
      notify(`O'quv bo'limi oynasi faqat ${saved} akkauntiga biriktirildi`, 'ok');
    } catch (e: unknown) {
      notify(errorMessage(e), 'err');
    }
  };
  const [teachersList, setTeachersList] = useState(() => teacherOversightService.listTeachers(activeOrganizationId));

  const handleEnrollTeacherFace = () => {
    try {
      const rec = teacherOversightService.enrollTeacher({
        fullName: tFullName,
        faceToken: tFaceToken,
        orgId: activeOrganizationId,
      });
      setTeachersList(teacherOversightService.listTeachers(activeOrganizationId));
      setTFullName('');
      setTFaceToken('');
      notify(`${rec.full_name} Face ID bazasiga qo'shildi`, 'ok');
    } catch (e: unknown) {
      notify(errorMessage(e), 'err');
    }
  };

  const notify = (m: string, t: 'ok' | 'err' = 'ok') => {
    setToast({ m, t });
    setTimeout(() => setToast(null), 2500);
  };

  const all = users.data ?? [];
  const meRow = me.data?.id ? all.find((u) => u.id === me.data?.id) : undefined;
  const isPrimary = me.data?.is_primary === true || meRow?.is_primary === true;
  const adminCount = all.filter((u) => u.role === 'admin').length;
  const showAddAdmin = !isReadOnly && isPrimary && adminCount < 10;
  const minPass = form && form.role !== 'group_leader' ? 10 : 8;

  const rows = useMemo(
    () =>
      all
        .filter((u) => !activeOrganizationId || u.is_primary === true || u.organization_id === activeOrganizationId)
        .filter((u) => (u.full_name + u.email).toLowerCase().includes(q.toLowerCase())),
    [all, q, activeOrganizationId]
  );
  const groupName = (id: string | null) => (groups.data ?? []).find((g) => g.id === id)?.name ?? '—';

  async function create() {
    if (!form) return;
    setBusy(true);
    try {
      if (form.role === 'manaviyatchi' || form.role === 'direktor' || form.role === 'navbatchi') {
        await usersService.createStaff({
          email: form.email,
          password: form.password,
          full_name: form.full_name,
          phone: form.phone,
          job_title: form.job_title,
          role: form.role
        });
      } else {
        await usersService.create(form);
      }
      setForm(null);
      users.reload();
      notify("Foydalanuvchi qo'shildi");
    } catch (e) {
      notify(errorMessage(e), 'err');
    } finally {
      setBusy(false);
    }
  }

  async function createAdmin() {
    if (!adminForm) return;
    setBusy(true);
    try {
      await usersService.createAdmin(adminForm);
      setAdminForm(null);
      users.reload();
      notify("Administrator qo'shildi");
    } catch (e) {
      notify(errorMessage(e), 'err');
    } finally {
      setBusy(false);
    }
  }

  async function adminAction(u: UserRow, action: 'activate' | 'deactivate' | 'delete') {
    const question =
      action === 'delete'
        ? `${u.full_name} administratorini butunlay o'chirasizmi?`
        : action === 'deactivate'
          ? `${u.full_name} administratorini bloklaysizmi?`
          : `${u.full_name} administratorini qayta faollashtirasizmi?`;
    if (!window.confirm(question)) return;
    try {
      await usersService.manageAdmin(u.id, action);
      users.reload();
      notify(
        action === 'delete'
          ? "Administrator o'chirildi"
          : action === 'deactivate'
            ? 'Administrator bloklandi'
            : 'Administrator faollashtirildi'
      );
    } catch (e) {
      notify(errorMessage(e), 'err');
    }
  }

  function openEdit(u: UserRow) {
    setNewPass('');
    setEdit(u);
  }
  function closeEdit() {
    setNewPass('');
    setEdit(null);
  }

  async function saveEdit() {
    if (!edit) return;
    setBusy(true);
    try {
      const patch: UserPatch = { full_name: edit.full_name };
      if (edit.role === 'group_leader') {
        patch.group_id = edit.group_id;
      } else {
        patch.phone = edit.phone?.trim() || null;
        patch.job_title = edit.job_title?.trim() || null;
      }
      await usersService.update(edit.id, patch);
      if (newPass) await usersService.resetPassword(edit.id, newPass);
      closeEdit();
      users.reload();
      notify('Saqlandi');
    } catch (e) {
      notify(errorMessage(e), 'err');
    } finally {
      setBusy(false);
    }
  }

  async function toggle(u: UserRow) {
    if (u.is_active && !window.confirm(`${u.full_name} hisobini o'chirib qo'yasizmi? U tizimga kira olmaydi.`)) return;
    try {
      await usersService.update(u.id, { is_active: !u.is_active });
      users.reload();
    } catch (e) {
      notify(errorMessage(e), 'err');
    }
  }

  const roleText = (u: UserRow) => {
    if (u.role !== 'admin') return u.job_title ? `${ROLE_LABEL[u.role]} · ${u.job_title}` : ROLE_LABEL[u.role];
    const base = u.is_primary ? 'Asosiy administrator' : 'Administrator';
    return u.job_title ? `${base} · ${u.job_title}` : base;
  };

  const adminActions = (u: UserRow) => {
    if (isReadOnly || u.is_primary || u.id === me.data?.id || !isPrimary) {
      return (
        <span className="inline-flex items-center rounded-full bg-indigo-50/70 px-2.5 py-0.5 text-xs font-medium text-indigo-700 ring-1 ring-inset ring-indigo-200/70">
          Himoyalangan
        </span>
      );
    }
    return (
      <div className="flex justify-end gap-1.5">
        <Button variant="ghost" className="px-2.5 py-1 text-xs" onClick={() => adminAction(u, u.is_active ? 'deactivate' : 'activate')}>
          {u.is_active ? 'Bloklash' : 'Faollashtirish'}
        </Button>
        <Button
          variant="ghost"
          className="px-2.5 py-1 text-xs text-rose-600 hover:bg-rose-50 hover:text-rose-700"
          onClick={() => adminAction(u, 'delete')}
        >
          {"O'chirish"}
        </Button>
      </div>
    );
  };

  const cols: Column<UserRow>[] = [
    {
      key: 'n',
      header: 'F.I.Sh.',
      sortBy: (u) => u.full_name,
      render: (u) => <span className="font-semibold text-slate-900">{u.full_name}</span>
    },
    {
      key: 'e',
      header: 'Email',
      sortBy: (u) => u.email,
      render: (u) => <span className="text-slate-600">{u.email}</span>
    },
    {
      key: 'r',
      header: 'Rol',
      sortBy: (u) => roleText(u),
      render: (u) => <span className="font-medium text-slate-700">{roleText(u)}</span>
    },
    {
      key: 'g',
      header: 'Guruh',
      render: (u) => {
        const gn = groupName(u.group_id);
        return gn === '—' ? (
          <span className="text-slate-400">—</span>
        ) : (
          <span className="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-200/70">
            {gn}
          </span>
        );
      }
    },
    {
      key: 's',
      header: 'Holat',
      sortBy: (u) => (u.is_active ? 1 : 0),
      render: (u) => (
        <span
          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${
            u.is_active
              ? 'bg-emerald-50 text-emerald-700 ring-emerald-200/80'
              : 'bg-slate-100 text-slate-500 ring-slate-200/80'
          }`}
        >
          {u.is_active ? 'Faol' : 'Faol emas'}
        </span>
      )
    },
    {
      key: 'a',
      header: '',
      className: 'text-right',
      render: (u) =>
        isReadOnly ? null : u.role === 'admin' ? (
          adminActions(u)
        ) : (
          <div className="flex justify-end gap-1.5">
            <Button variant="ghost" className="px-2.5 py-1 text-xs" onClick={() => setFaceUser(u)}>
              Face ID
            </Button>
            <Button variant="ghost" className="px-2.5 py-1 text-xs" onClick={() => openEdit(u)}>
              Tahrirlash
            </Button>
            <Button
              variant="ghost"
              className={`px-2.5 py-1 text-xs ${
                u.is_active ? 'text-rose-600 hover:bg-rose-50 hover:text-rose-700' : 'text-emerald-700 hover:bg-emerald-50'
              }`}
              onClick={() => toggle(u)}
            >
              {u.is_active ? "O'chirib qo'yish" : 'Faollashtirish'}
            </Button>
          </div>
        )
    }
  ];

  const groupSelect = (value: string | null, onChange: (v: string | null) => void) => (
    <Field label="Guruh">
      <Select value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
        <option value="">Biriktirilmagan</option>
        {(groups.data ?? []).map((g) => (
          <option key={g.id} value={g.id}>
            {g.name}
          </option>
        ))}
      </Select>
    </Field>
  );

  return (
    <>
      <PageHeader
        title="Foydalanuvchilar"
        subtitle="Administratorlar, guruh rahbarlari, ma'naviyatchilar va navbatchilar"
        actions={
          <>
            <SearchInput value={q} onChange={setQ} placeholder="Ism yoki email..." />
            {showAddAdmin && (
              <Button
                variant="secondary"
                onClick={() => {
                  const defaultOrg = (orgs.data ?? []).find((o) => o.code === 4)?.id ?? (orgs.data ?? [])[0]?.id ?? null;
                  setAdminForm({ ...emptyAdmin, organization_id: defaultOrg });
                }}
              >
                + Administrator qo&apos;shish
              </Button>
            )}
            {!isReadOnly && <Button onClick={() => setForm(empty)}>+ Foydalanuvchi qo&apos;shish</Button>}
          </>
        }
      />

      {users.error && <ErrorBox message={users.error} onRetry={users.reload} />}

      <DataTable columns={cols} rows={rows} rowKey={(u) => u.id} loading={users.loading} />

      {adminForm && (
        <Modal title="Administrator qo'shish" onClose={() => setAdminForm(null)}>
          <div className="space-y-4">
            <Field label="F.I.Sh.">
              <Input
                value={adminForm.full_name}
                onChange={(e) => setAdminForm({ ...adminForm, full_name: e.target.value })}
              />
            </Field>
            <Field label="Telefon raqami">
              <Input type="tel" value={adminForm.phone} onChange={(e) => setAdminForm({ ...adminForm, phone: e.target.value })} />
            </Field>
            <Field label="Login (elektron pochta)">
              <Input type="email" value={adminForm.email} onChange={(e) => setAdminForm({ ...adminForm, email: e.target.value })} />
            </Field>
            <Field label="Parol (kamida 10 belgi)">
              <Input
                type="password"
                value={adminForm.password}
                onChange={(e) => setAdminForm({ ...adminForm, password: e.target.value })}
              />
            </Field>
            <Field label="Texnikum">
              <Select
                value={adminForm.organization_id ?? ''}
                onChange={(e) => setAdminForm({ ...adminForm, organization_id: e.target.value || null })}
              >
                {(orgs.data ?? []).map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Lavozimi">
              <Input
                value={adminForm.job_title}
                onChange={(e) => setAdminForm({ ...adminForm, job_title: e.target.value })}
              />
            </Field>
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="secondary" onClick={() => setAdminForm(null)}>
                Bekor qilish
              </Button>
              <Button
                onClick={createAdmin}
                disabled={busy || !adminForm.full_name.trim() || !adminForm.email || adminForm.password.length < 10}
              >
                Qo&apos;shish
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {form && (
        <Modal title="Yangi foydalanuvchi" onClose={() => setForm(null)}>
          <div className="space-y-4">
            <Field label="Rol">
              <Select
                value={form.role}
                onChange={(e) => {
                  const role = e.target.value as Role;
                  setForm({ ...form, role, group_id: role === 'group_leader' ? form.group_id : null });
                }}
              >
                <option value="group_leader">Guruh rahbari</option>
                <option value="manaviyatchi">Ma&apos;naviyatchi</option>
                <option value="direktor">Direktor</option>
                <option value="navbatchi">Navbatchi</option>
              </Select>
            </Field>
            <Field label="F.I.Sh.">
              <Input value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
            </Field>
            <Field label="Email">
              <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </Field>
            <Field label={`Vaqtinchalik parol (kamida ${minPass} belgi)`}>
              <Input
                type="password"
                autoComplete="new-password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
              />
            </Field>
            {form.role === 'group_leader' ? (
              groupSelect(form.group_id, (v) => setForm({ ...form, group_id: v }))
            ) : (
              <>
                <Field label="Telefon raqami">
                  <Input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
                </Field>
                <Field label="Lavozimi">
                  <Input value={form.job_title} onChange={(e) => setForm({ ...form, job_title: e.target.value })} />
                </Field>
              </>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="secondary" onClick={() => setForm(null)}>
                Bekor qilish
              </Button>
              <Button
                onClick={create}
                disabled={busy || !form.full_name.trim() || !form.email || form.password.length < minPass}
              >
                Qo&apos;shish
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {edit && (
        <Modal title="Foydalanuvchini tahrirlash" onClose={closeEdit}>
          <div className="space-y-4">
            <Field label="F.I.Sh.">
              <Input value={edit.full_name} onChange={(e) => setEdit({ ...edit, full_name: e.target.value })} />
            </Field>
            <Field label="Email">
              <Input value={edit.email} disabled />
            </Field>
            <Field label="Rol">
              <Input value={ROLE_LABEL[edit.role]} disabled />
            </Field>
            {(edit.role === 'manaviyatchi' || edit.role === 'navbatchi') && <LoginLinkButton userId={edit.id} />}
            {edit.role === 'group_leader' ? (
              groupSelect(edit.group_id, (v) => setEdit({ ...edit, group_id: v }))
            ) : (
              <>
                <Field label="Telefon raqami">
                  <Input
                    type="tel"
                    value={edit.phone ?? ''}
                    onChange={(e) => setEdit({ ...edit, phone: e.target.value })}
                  />
                </Field>
                <Field label="Lavozimi">
                  <Input
                    value={edit.job_title ?? ''}
                    onChange={(e) => setEdit({ ...edit, job_title: e.target.value })}
                  />
                </Field>
              </>
            )}
            <Field label="Yangi parol (ixtiyoriy, kamida 10 belgi)">
              <Input
                type="password"
                autoComplete="new-password"
                value={newPass}
                onChange={(e) => setNewPass(e.target.value)}
              />
            </Field>
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="secondary" onClick={closeEdit}>
                Bekor qilish
              </Button>
              <Button
                onClick={saveEdit}
                disabled={busy || !edit.full_name.trim() || (newPass.length > 0 && newPass.length < 10)}
              >
                Saqlash
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {faceUser && (
        <Modal title="Profil Face ID ro'yxatga olish" onClose={() => setFaceUser(null)}>
          <ProfileFaceEnroll
            profileId={faceUser.id}
            profileName={faceUser.full_name}
            onSaved={() => {
              notify(`${faceUser.full_name} uchun Face ID saqlandi`, 'ok');
            }}
            onClose={() => setFaceUser(null)}
          />
        </Modal>
      )}

      {toast && <Toast message={toast.m} tone={toast.t} />}
      <div className="mt-6 rounded-2xl border bg-white p-4 shadow-sm">
        <div className="mb-5 rounded-xl border border-indigo-200 bg-indigo-50/50 p-3.5">
          <div className="text-sm font-bold text-indigo-950">O'quv bo'limi oynasi uchun yagona akkaunt</div>
          <p className="mt-0.5 text-xs text-slate-600">Faqat shu email bilan kirgan foydalanuvchi "O'quv bo'limi" oynasini ko'ra oladi.</p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            <Input
              type="email"
              placeholder="oquv.bolimi@texnikum.uz"
              value={academicEmail}
              onChange={(e) => setAcademicEmail(e.target.value)}
              className="min-w-[240px] flex-1 bg-white"
            />
            <Button type="button" onClick={handleSaveAcademicEmail}>Akkauntni saqlash</Button>
          </div>
        </div>
        <h2 className="text-base font-bold text-slate-900">O'qituvchini Face ID'dan ro'yxatga olish</h2>
        <p className="mt-1 text-xs text-slate-500">Kioskda o'qituvchi dars o'tganini tasdiqlashi va reyting yuritishi uchun Face ID tokenini biriktiring.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <Input placeholder="O'qituvchi F.I.Sh." value={tFullName} onChange={(e) => setTFullName(e.target.value)} />
          <Input placeholder="Face ID token (masalan: FACE_T_101)" value={tFaceToken} onChange={(e) => setTFaceToken(e.target.value)} />
          <Button type="button" onClick={handleEnrollTeacherFace}>Face ID ro'yxatga olish</Button>
        </div>
        {teachersList.length > 0 && (
          <div className="mt-4 space-y-1.5 text-sm">
            {teachersList.map((t) => (
              <div key={t.id} className="flex items-center justify-between rounded-xl border px-3 py-2">
                <span className="font-medium">{t.full_name}</span>
                <span className="text-xs text-slate-500">Token: {t.face_token} • Reyting: {t.rating} ball</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
