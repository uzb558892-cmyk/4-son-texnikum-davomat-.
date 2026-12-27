import StudentFaceEnroll from './StudentFaceEnroll';
import { reportsService } from '../services';
import { useAsync } from '../hooks/useAsync';
import { useAuth } from '../context/AuthContext';
import { useOrganization } from '../context/OrganizationContext';
import { todayTashkent } from '../services/dutyService';
import Modal from './Modal';
import type { Student } from '../types';

const ALLOWED = ['admin', 'davomatchi', 'manaviyatchi', 'group_leader'];

export default function StudentCard({ student, onClose }: { student: Student; onClose: () => void }) {
  const { user } = useAuth();
  const { activeOrganizationId } = useOrganization();
  const allowed = ALLOWED.includes(user?.role ?? '');
  const today = todayTashkent();

  const stats = useAsync(async () => {
    if (!allowed) return null;
    const load = async (period: 'monthly' | 'yearly') => {
      const rows = await reportsService.get(
        { period, date: today, groupBy: 'student', groupId: student.group_id },
        activeOrganizationId
      );
      return rows.find((r) => r.key === student.id) ?? null;
    };
    const [month, year] = await Promise.all([load('monthly'), load('yearly')]);
    return { month, year };
  }, [student.id, allowed, activeOrganizationId]);

  const line = (label: string, value: string) => (
    <div className="flex justify-between gap-3 text-sm">
      <span className="text-slate-500">{label}</span>
      <span className="text-right font-semibold text-slate-900">{value}</span>
    </div>
  );

  return (
    <Modal title={student.full_name} onClose={onClose}>
      <div className="space-y-4">
        <div className="space-y-1.5">
          {line('Guruh', student.group_name || '—')}
          {line('Telefon', student.phone || '—')}
          {line('Ota-onasi telefoni', student.parent_phone || '—')}
        </div>
        {!allowed ? (
          <div className="text-sm text-slate-500">Davomat hisobotini ko&apos;rish ruxsati yo&apos;q.</div>
        ) : stats.loading ? (
          <div className="text-sm text-slate-500">Yuklanmoqda...</div>
        ) : stats.error ? (
          <div className="text-sm text-rose-700">{stats.error}</div>
        ) : (
          ([['Shu oy', stats.data?.month], ['Shu yil', stats.data?.year]] as const).map(([title, r]) => (
            <div key={title} className="space-y-1.5 rounded-xl border border-slate-200 p-3">
              <div className="text-sm font-bold text-slate-900">{title}</div>
              {r ? (
                <>
                  {line('Keldi', String(r.present))}
                  {line('Sababli soat', String(r.excused_hours))}
                  {line('Sababsiz soat', String(r.unexcused_hours))}
                  {line('Qochdi', String(r.skipped))}
                </>
              ) : (
                <div className="text-sm text-slate-500">Ma&apos;lumot yo&apos;q</div>
              )}
            </div>
          ))
        )}
      
      <StudentFaceEnroll studentId={student.id} studentName={student.full_name} />
</div>
    </Modal>
  );
}
