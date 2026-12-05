import type { GroupLockInfo } from '../services/attendanceService';

const ROLE_LABELS: Record<string, string> = {
  admin: 'Administrator',
  davomatchi: 'Davomatchi',
  navbatchi: 'Navbatchi',
  group_leader: 'Guruh sardori',
  direktor: 'Direktor'
};

export default function MarkedBy({ info }: { info?: GroupLockInfo }) {
  if (!info) return null;
  return (
    <div className="mb-4 rounded-2xl border border-indigo-200/80 bg-indigo-50/50 px-4 py-3 text-sm font-medium text-slate-700">
      Davomatni oldi:{' '}
      <strong>
        {info.markers.map((m) => (m.role ? `${m.name} (${ROLE_LABELS[m.role] ?? m.role})` : m.name)).join(', ')}
      </strong>
    </div>
  );
}
