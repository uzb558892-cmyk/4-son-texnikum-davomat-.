import React, { useState } from 'react';
import { useSubscription } from '../hooks/useSubscription';
import { PremiumModal } from './PremiumModal';

interface PremiumGateProps {
  userId?: string | null;
  userEmail?: string | null;
  featureName?: string;
  children: React.ReactNode;
}

export const PremiumGate: React.FC<PremiumGateProps> = ({
  userId,
  userEmail,
  featureName = 'Ushbu bo‘lim',
  children,
}) => {
  const { isPremium, loading, plan, expiresAt } = useSubscription(userId, userEmail);
  const [modalOpen, setModalOpen] = useState(false);

  if (loading) {
    return <div className="p-4 text-sm text-gray-500">Obuna tekshirilmoqda...</div>;
  }

  if (isPremium) {
    const showPaidBadge = plan !== 'free';
    return (
      <div>
        {showPaidBadge && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50 px-3.5 py-2 text-xs text-amber-900 border border-amber-200">
            <span>
              Premium faol ({plan === 'yearly' ? 'Yillik — 65 000 so‘m' : 'Oylik — 10 000 so‘m'})
            </span>
            {expiresAt && (
              <span>Tugash sanasi: {new Date(expiresAt).toLocaleDateString('uz-UZ')}</span>
            )}
          </div>
        )}
        {children}
      </div>
    );
  }

  return (
    <>
      <div className="rounded-2xl border border-gray-200 bg-white p-5 text-center shadow-sm">
        <div className="text-base font-bold text-gray-900">
          {featureName} — Premium tarifda
        </div>
        <p className="mt-1.5 text-sm text-gray-600">
          Oylik obuna <strong>10 000 so‘m</strong> (30 kun) yoki yillik obuna{' '}
          <strong>65 000 so‘m</strong> (365 kun, 5 oy tekin).
        </p>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="mt-4 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
        >
          Premiumga o‘tish
        </button>
      </div>

      {userId && (
        <PremiumModal
          isOpen={modalOpen}
          onClose={() => setModalOpen(false)}
          userId={userId}
        />
      )}
    </>
  );
};
