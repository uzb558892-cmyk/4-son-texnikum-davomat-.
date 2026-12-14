import { useAuth } from '../context/AuthContext';
import { AdminPayments } from '../components/AdminPayments';
import { AdminSubscriptions } from '../components/AdminSubscriptions';
import { PremiumGate } from '../components/PremiumGate';
import DashboardView from './DashboardView';

const OWNER_EMAILS = ['uzb558892@gmail.com'].map((v) => v.trim().toLowerCase());

export default function AdminDashboard() {
  const { user, loading } = useAuth();
  const normalizedEmail = (user?.email || '').trim().toLowerCase();
  const isOwner = Boolean(normalizedEmail && OWNER_EMAILS.includes(normalizedEmail));

  if (loading) {
    return <div className="p-4 text-sm text-gray-500">Yuklanmoqda...</div>;
  }

  return (
    <div className="space-y-6">
      <PremiumGate featureName="Bosh sahifa" userId={user?.id} userEmail={user?.email}>
        <DashboardView title="Administrator paneli" showGroups={true} basePath="/admin" />
      </PremiumGate>
      {isOwner && (
        <div className="px-4 sm:px-6 pb-4">
          <><AdminPayments /><AdminSubscriptions /></>
        </div>
      )}
    </div>
  );
}
