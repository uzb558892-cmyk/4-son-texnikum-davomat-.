import { useAuth } from '../context/AuthContext';
import { AdminPayments } from '../components/AdminPayments';

const OWNER_EMAILS = ['uzb558892@gmail.com'].map((v) => v.trim().toLowerCase());

export default function AdminDashboard() {
  const { user, loading } = useAuth();
  const normalizedEmail = (user?.email || '').trim().toLowerCase();
  const isOwner = Boolean(normalizedEmail && OWNER_EMAILS.includes(normalizedEmail));

  if (loading) {
    return <div className="p-4 text-sm text-gray-500">Yuklanmoqda...</div>;
  }

  if (!isOwner) {
    return (
      <div className="p-4">
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm font-medium text-rose-700">
          Bu bo‘lim faqat asosiy administrator uchun mavjud.
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 p-4">
      <h1 className="text-2xl font-bold text-gray-900">Admin boshqaruv paneli</h1>
      <AdminPayments />
    </div>
  );
}
