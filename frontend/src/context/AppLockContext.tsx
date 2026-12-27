import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAuth } from './AuthContext';

type LockMethod = 'pin' | 'pattern';
type AutoLock = 'immediate' | '1' | '5' | '15';
interface StoredLock {
  enabled: boolean;
  method: LockMethod;
  salt: string;
  verifier: string;
  autoLock: AutoLock;
  biometricEnabled: boolean;
  credentialId?: string;
  publicKey?: string;
  publicKeyAlgorithm?: number;
  failedAttempts: number;
  lockedUntil: number;
}
interface AppLockValue {
  ready: boolean; enabled: boolean; locked: boolean; method: LockMethod;
  autoLock: AutoLock; biometricEnabled: boolean; canUseBiometrics: boolean;
  remainingLockSeconds: number;
  configure: (method: LockMethod, secret: string, autoLock: AutoLock) => Promise<void>;
  changeSecret: (method: LockMethod, secret: string) => Promise<void>;
  setAutoLock: (value: AutoLock) => void;
  setBiometric: (value: boolean) => Promise<void>;
  registerBiometric: () => Promise<void>;
  unlock: (secret: string) => Promise<boolean>;
  unlockBiometric: () => Promise<boolean>;
  lock: () => void;
  disable: () => void;
}
const Ctx = createContext<AppLockValue | null>(null);
const PREFIX = 'tech_attendance_device_lock_v1:';
const encoder = new TextEncoder();
const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const un64 = (value: string) => Uint8Array.from(atob(value), c => c.charCodeAt(0));
const random = (n: number) => { const a = new Uint8Array(n); crypto.getRandomValues(a); return a; };
const delayMs = (v: AutoLock) => v === 'immediate' ? 0 : Number(v) * 60_000;

async function derive(secret: string, salt: Uint8Array) {
  const material = await crypto.subtle.importKey('raw', encoder.encode(secret), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: new Uint8Array(salt).buffer, iterations: 310_000, hash: 'SHA-256' }, material, 256);
  return b64(new Uint8Array(bits));
}
function read(key: string): StoredLock | null {
  try { const value = localStorage.getItem(key); return value ? JSON.parse(value) as StoredLock : null; } catch { return null; }
}
function write(key: string, value: StoredLock) { localStorage.setItem(key, JSON.stringify(value)); }

function verifyClientData(raw: ArrayBuffer, challenge: string) {
  try {
    const data = JSON.parse(new TextDecoder().decode(raw)) as { type?: string; challenge?: string; origin?: string };
    return data.type === 'webauthn.get' && data.challenge === challenge && data.origin === location.origin;
  } catch { return false; }
}
function derToRaw(signature: ArrayBuffer): Uint8Array {
  const bytes = new Uint8Array(signature);
  if (bytes[0] !== 0x30) return bytes;
  let offset = 2;
  if (bytes[1] & 0x80) offset = 2 + (bytes[1] & 0x7f);
  if (bytes[offset] !== 0x02) return bytes;
  const rLength = bytes[offset + 1]; let r = bytes.slice(offset + 2, offset + 2 + rLength);
  offset += 2 + rLength;
  if (bytes[offset] !== 0x02) return bytes;
  const sLength = bytes[offset + 1]; let s = bytes.slice(offset + 2, offset + 2 + sLength);
  while (r.length > 32 && r[0] === 0) r = r.slice(1);
  while (s.length > 32 && s[0] === 0) s = s.slice(1);
  const raw = new Uint8Array(64);
  raw.set(r, 32 - r.length); raw.set(s, 64 - s.length);
  return raw;
}
function toBase64Url(bytes: Uint8Array) { return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, ''); }
function fromBase64Url(value: string) { const s = value.replace(/-/g, '+').replace(/_/g, '/'); return un64(s + '='.repeat((4 - s.length % 4) % 4)); }

export function AppLockProvider({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const key = user ? `${PREFIX}${location.origin}:${user.id}` : '';
  const [stored, setStored] = useState<StoredLock | null>(null);
  const [locked, setLocked] = useState(false);
  const [ready, setReady] = useState(false);
  const [remainingLockSeconds, setRemainingLockSeconds] = useState(0);
  const lastActivity = useRef(Date.now());
  const stateRef = useRef<StoredLock | null>(null);

  useEffect(() => {
    if (loading) return;
    const next = key ? read(key) : null;
    setStored(next); stateRef.current = next;
    setLocked(Boolean(next?.enabled));
    setReady(true);
  }, [key, loading]);

  const update = useCallback((next: StoredLock) => {
    if (key) write(key, next);
    stateRef.current = next; setStored(next);
  }, [key]);

  const lock = useCallback(() => {
    if (stateRef.current?.enabled) setLocked(true);
  }, []);

  useEffect(() => {
    if (!stored?.enabled || !user) return;
    const activity = () => { lastActivity.current = Date.now(); };
    const events = ['pointerdown', 'keydown', 'touchstart', 'scroll'];
    events.forEach(e => window.addEventListener(e, activity, { passive: true }));
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') lock();
      else lastActivity.current = Date.now();
    };
    const onPageHide = () => lock();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    let checking = false;
    const timer = window.setInterval(() => {
      if (checking) return;
      checking = true;
      try {
      const remaining = delayMs(stored.autoLock) - (Date.now() - lastActivity.current);
      setRemainingLockSeconds(Math.max(0, Math.ceil(remaining / 1000)));
      if (stored.autoLock !== 'immediate' && remaining <= 0) lock();
      } finally {
        checking = false;
      }
    }, 1000);
    return () => {
      events.forEach(e => window.removeEventListener(e, activity));
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      window.clearInterval(timer);
    };
  }, [stored?.enabled, stored?.autoLock, user, lock]);

  useEffect(() => {
    if (!key) return;
    const onStorage = (event: StorageEvent) => {
      if (event.key !== key) return;
      const next = read(key); stateRef.current = next; setStored(next);
      if (next?.enabled) setLocked(true);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [key]);

  const configure = useCallback(async (method: LockMethod, secret: string, autoLock: AutoLock) => {
    const salt = random(16);
    const next: StoredLock = { enabled: true, method, salt: b64(salt), verifier: await derive(secret, salt), autoLock, biometricEnabled: false, failedAttempts: 0, lockedUntil: 0 };
    update(next); lastActivity.current = Date.now(); setLocked(false);
  }, [update]);
  const changeSecret = useCallback(async (method: LockMethod, secret: string) => {
    if (!stored) return;
    const salt = random(16);
    update({ ...stored, method, salt: b64(salt), verifier: await derive(secret, salt), failedAttempts: 0, lockedUntil: 0 });
  }, [stored, update]);
  const setAutoLock = useCallback((autoLock: AutoLock) => { if (stored) update({ ...stored, autoLock }); }, [stored, update]);
  const disable = useCallback(() => { if (key) localStorage.removeItem(key); stateRef.current = null; setStored(null); setLocked(false); }, [key]);
  const unlock = useCallback(async (secret: string) => {
    const current = stateRef.current;
    if (!current || !key || !current.enabled || Date.now() < current.lockedUntil) return false;
    const valid = await derive(secret, un64(current.salt)) === current.verifier;
    if (!valid) {
      const failedAttempts = current.failedAttempts + 1;
      const wait = failedAttempts >= 5 ? Math.min(15 * 60_000, 30_000 * 2 ** Math.min(5, failedAttempts - 5)) : 0;
      update({ ...current, failedAttempts, lockedUntil: wait ? Date.now() + wait : 0 });
      return false;
    }
    update({ ...current, failedAttempts: 0, lockedUntil: 0 });
    lastActivity.current = Date.now(); setLocked(false); return true;
  }, [key, update]);

  const canUseBiometrics = typeof window !== 'undefined' && !!window.PublicKeyCredential && !!navigator.credentials && window.isSecureContext;
  const registerBiometric = useCallback(async () => {
    if (!stored || !canUseBiometrics) throw new Error('Bu qurilma yoki brauzer WebAuthn biometrikasini qo‘llab-quvvatlamaydi.');
    const challenge = random(32);
    const credential = await navigator.credentials.create({ publicKey: {
      challenge, rp: { name: '4-son Texnikum Davomat', id: location.hostname },
      user: { id: random(16), name: `device-${user?.id ?? 'user'}`, displayName: 'Texnikum foydalanuvchisi' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' },
      timeout: 60_000, attestation: 'none'
    } }) as PublicKeyCredential | null;
    if (!credential) throw new Error('Biometrik ro‘yxatdan o‘tkazish bekor qilindi.');
    const response = credential.response as AuthenticatorAttestationResponse;
    const publicKey = response.getPublicKey?.();
    const algorithm = response.getPublicKeyAlgorithm?.();
    if (!publicKey || !algorithm) throw new Error('Brauzer biometrik kalitni o‘qiy olmadi. PIN yoki grafik kalitdan foydalaning.');
    update({ ...stored, credentialId: toBase64Url(new Uint8Array(credential.rawId)), publicKey: b64(new Uint8Array(publicKey)), publicKeyAlgorithm: algorithm, biometricEnabled: true });
  }, [stored, update, canUseBiometrics, user?.id]);

  const unlockBiometric = useCallback(async () => {
    const current = stateRef.current;
    if (!current?.biometricEnabled || !current.credentialId || !current.publicKey || !current.publicKeyAlgorithm || !canUseBiometrics) return false;
    try {
      const challengeBytes = random(32); const challenge = toBase64Url(challengeBytes);
      const credential = await navigator.credentials.get({ publicKey: {
        challenge: challengeBytes, allowCredentials: [{ type: 'public-key', id: fromBase64Url(current.credentialId) }],
        userVerification: 'required', timeout: 60_000
      } }) as PublicKeyCredential | null;
      if (!credential) return false;
      const response = credential.response as AuthenticatorAssertionResponse;
      if (!verifyClientData(response.clientDataJSON, challenge)) return false;
      const authData = new Uint8Array(response.authenticatorData);
      const expectedRpHash = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(location.hostname)));
      if (authData.length < 37 || (authData[32] & 0x05) !== 0x05) return false;
      for (let i = 0; i < 32; i++) if (authData[i] !== expectedRpHash[i]) return false;
      const keyData = un64(current.publicKey);
      const imported = current.publicKeyAlgorithm === -7
        ? await crypto.subtle.importKey('spki', keyData, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
        : await crypto.subtle.importKey('spki', keyData, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
      const signed = new Uint8Array(response.authenticatorData.byteLength + 32);
      signed.set(new Uint8Array(response.authenticatorData), 0);
      signed.set(new Uint8Array(await crypto.subtle.digest('SHA-256', response.clientDataJSON)), response.authenticatorData.byteLength);
      const signature = current.publicKeyAlgorithm === -7 ? derToRaw(response.signature) : response.signature;
      const valid = await crypto.subtle.verify(current.publicKeyAlgorithm === -7 ? { name: 'ECDSA', hash: 'SHA-256' } : { name: 'RSASSA-PKCS1-v1_5' }, imported, new Uint8Array(signature).buffer, new Uint8Array(signed).buffer);
      if (!valid) return false;
      update({ ...current, failedAttempts: 0, lockedUntil: 0 }); lastActivity.current = Date.now(); setLocked(false); return true;
    } catch (error) {
      console.error('[AppLock] Biometric verification error:', error);
      return false;
    }
  }, [canUseBiometrics, update]);

  const setBiometric = useCallback(async (value: boolean) => {
    if (!stored) return;
    if (value && !stored.credentialId) { await registerBiometric(); return; }
    update({ ...stored, biometricEnabled: value });
  }, [stored, update, registerBiometric]);

  const value = useMemo<AppLockValue>(() => ({
    ready, enabled: !!stored?.enabled, locked, method: stored?.method ?? 'pin',
    autoLock: stored?.autoLock ?? '5', biometricEnabled: !!stored?.biometricEnabled,
    canUseBiometrics, remainingLockSeconds, configure, changeSecret, setAutoLock, setBiometric,
    registerBiometric, unlock, unlockBiometric, lock, disable
  }), [ready, stored, locked, canUseBiometrics, remainingLockSeconds, configure, changeSecret, setAutoLock, setBiometric, registerBiometric, unlock, unlockBiometric, lock, disable]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export function useAppLock() {
  const value = useContext(Ctx);
  if (!value) throw new Error('useAppLock AppLockProvider ichida ishlatilishi kerak');
  return value;
}
