import { isOwner } from './owner';

// AI yordamchidan foydalanishga ruxsat berilgan qo'shimcha foydalanuvchilar (pochta).
// Ruxsatning asl tekshiruvi bazadagi can_use_ai() funksiyasida ham bor.
const AI_ALLOWED_EMAILS = ['sobirjonrahimov@gmail.com'];

export function canUseAssistant(user?: { role?: string; email?: string | null } | null): boolean {
  if (isOwner(user)) return true;
  const email = (user?.email || '').trim().toLowerCase();
  return Boolean(email && AI_ALLOWED_EMAILS.includes(email));
}
