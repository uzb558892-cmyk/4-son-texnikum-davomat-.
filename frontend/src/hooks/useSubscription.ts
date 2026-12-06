import { useEffect, useState } from 'react';
import { supabase } from '../services/supabase';

export interface SubscriptionState {
  plan: 'free' | 'monthly' | 'yearly';
  isPremium: boolean;
  expiresAt: string | null;
  loading: boolean;
}

const OWNER_EMAILS = ['uzb558892@gmail.com'].map((v) => v.trim().toLowerCase());
// Pullik rejim avtomatik boshlanadigan sana (12-dekabr, Toshkent vaqti)
const PAID_MODE_START_MS = new Date('2026-12-10T00:00:00+05:00').getTime();

export function useSubscription(
  userId?: string | null,
  userEmail?: string | null
): SubscriptionState {
  const [plan, setPlan] = useState<'free' | 'monthly' | 'yearly'>('free');
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [isPremium, setIsPremium] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const normalizedEmail = (userEmail || '').trim().toLowerCase();
    const isOwner = Boolean(normalizedEmail && OWNER_EMAILS.includes(normalizedEmail));

    // Asosiy administrator (uzb558892@gmail.com) har doim tekin/premium
    if (isOwner) {
      setPlan('yearly');
      setExpiresAt(null);
      setIsPremium(true);
      setLoading(false);
      return;
    }

    // 12-dekabrgacha pullik cheklov hali boshlanmagan
    if (Date.now() < PAID_MODE_START_MS) {
      setPlan('free');
      setExpiresAt(null);
      setIsPremium(true);
      setLoading(false);
      return;
    }

    const client = supabase;
    if (!userId || !client) {
      setPlan('free');
      setExpiresAt(null);
      setIsPremium(false);
      setLoading(false);
      return;
    }

    let active = true;

    async function loadSub() {
      setLoading(true);
      const { data, error } = await client!
        .from('subscriptions')
        .select('plan, status, expires_at')
        .eq('user_id', userId)
        .maybeSingle();

      if (!active) return;

      if (error || !data) {
        setPlan('free');
        setExpiresAt(null);
        setIsPremium(false);
        setLoading(false);
        return;
      }

      const notExpired = data.expires_at
        ? new Date(data.expires_at).getTime() > Date.now()
        : false;
      const premiumActive =
        data.plan !== 'free' && data.status === 'active' && notExpired;

      setPlan(premiumActive ? data.plan : 'free');
      setExpiresAt(data.expires_at);
      setIsPremium(premiumActive);
      setLoading(false);
    }

    loadSub();
    return () => {
      active = false;
    };
  }, [userId, userEmail]);

  return { plan, isPremium, expiresAt, loading };
}
