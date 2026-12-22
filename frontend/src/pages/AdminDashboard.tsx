import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { AdminPayments } from '../components/AdminPayments';
import { AdminSubscriptions } from '../components/AdminSubscriptions';
import { PremiumGate } from '../components/PremiumGate';
import Modal from '../components/Modal';
import Button from '../components/Button';
import DashboardView from './DashboardView';

const OWNER_EMAILS = ['uzb558892@gmail.com'].map((v) => v.trim().toLowerCase());

export default function AdminDashboard() {
  const { user, loading } = useAuth();
  const [subscriptionsOpen, setSubscriptionsOpen] = useState(false);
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
        <div className="px-4 sm:px-6 pb-4 space-y-4">
          <AdminPayments />

          <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Obunalar ro&apos;yxati</h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Foydalanuvchilar obuna holati va muddatlarini alohida oynada ko&apos;rish va boshqarish.
              </p>
            </div>
            <Button type="button" onClick={() => setSubscriptionsOpen(true)}>
              Obunalarni ochish
            </Button>
          </div>

          {subscriptionsOpen && (
            <Modal
              title="Obunalar"
              onClose={() => setSubscriptionsOpen(false)}
              wide
            >
              <AdminSubscriptions />
            </Modal>
          )}
        </div>
      )}
    </div>
  );
}
