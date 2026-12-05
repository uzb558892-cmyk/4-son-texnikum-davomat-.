// AI yordamchi faqat sayt egasiga ko'rinadi. Haqiqiy himoya serverda: is_super_admin().
const OWNER_EMAIL = 'uzb558892@gmail.com';

export function isOwner(user?: { role?: string; email?: string | null } | null): boolean {
  return user?.role === 'admin' && (user.email ?? '').trim().toLowerCase() === OWNER_EMAIL;
}
