/** Foydalanuvchi uchun qisqa to'lov kodi (o'tkazma izohiga yoziladi). */
export function paymentCode(userId: string): string {
  return 'DV-' + userId.replace(/-/g, '').slice(0, 6).toUpperCase();
}
