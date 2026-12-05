// AI yordamchi faqat sayt egasiga ko'rinadi. Haqiqiy himoya serverda: is_super_admin().
const OWNERS = ['uzb558892@gmail.com', 'ulugbeka912@gmail.com'];

export function isOwner(user?: { role?: string; email?: string | null } | null): boolean {
  return user?.role === 'admin' && OWNERS.includes((user.email ?? '').trim().toLowerCase());
}
