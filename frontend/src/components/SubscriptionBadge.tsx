import { useAuth } from '../context/AuthContext';
import { useSubscription } from '../hooks/useSubscription';

export default function SubscriptionBadge() {
  const { user } = useAuth();
  const { plan, isPremium, expiresAt, loading } = useSubscription(user?.id, user?.email);
  if (loading || !isPremium || plan === 'free' || !expiresAt) return null;
  const days = Math.max(0, Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 86400000));
  const low = days <= 5;
  return (
    <span
      className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${low ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'}`}
    >
      Premium · {days === 0 ? 'bugun tugaydi' : `${days} kun qoldi`}
    </span>
  );
}
