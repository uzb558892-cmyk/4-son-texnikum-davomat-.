import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useAuth } from './AuthContext';
import { usersService, type OrganizationOption } from '../services/usersService';

const STORAGE_KEY = 'active_organization_id_v2';
const ORGS_CACHE_KEY = 'cached_organizations_v2';

function readCachedOrgs(): OrganizationOption[] {
  try {
    localStorage.removeItem('cached_organizations_v1');
    const raw = localStorage.getItem(ORGS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OrganizationOption[]) : [];
  } catch {
    return [];
  }
}

interface OrganizationValue {
  organizations: OrganizationOption[];
  activeOrganizationId: string | null;
  activeOrganization: OrganizationOption | null;
  setActiveOrganizationId: (id: string | null) => void;
  canSwitchOrganization: boolean;
  loading: boolean;
}

const Ctx = createContext<OrganizationValue | null>(null);

export function OrganizationProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [organizations, setOrganizations] = useState<OrganizationOption[]>(() => readCachedOrgs());
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    try {
      localStorage.removeItem('active_organization_id');
      return localStorage.getItem(STORAGE_KEY);
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(false);

  const BLOCKED_EMAILS = ['2-administrator@gmail.com'].map((v) => v.trim().toLowerCase());
  const userEmail = (user?.email || '').trim().toLowerCase();
  const canSwitchOrganization = Boolean(user) && !BLOCKED_EMAILS.includes(userEmail);

  useEffect(() => {
    if (!user) {
      setOrganizations([]);
      return;
    }
    let alive = true;
    setLoading(true);
    usersService
      .listOrganizations()
      .then((list) => {
        if (!alive) return;
        setOrganizations(list);
        try {
          localStorage.setItem(ORGS_CACHE_KEY, JSON.stringify(list));
        } catch {
          /* e'tibor bermaymiz */
        }
        if (!canSwitchOrganization) {
          setSelectedId(user.organization_id ?? list[0]?.id ?? null);
          return;
        }
        const savedValid = selectedId && list.some((o) => o.id === selectedId);
        if (savedValid) return;
        const userOrgValid = user.organization_id && list.some((o) => o.id === user.organization_id);
        const defOrg = list.find((o) => o.code === 4) ?? list[0] ?? null;
        const nextId = userOrgValid ? (user.organization_id as string) : (defOrg?.id ?? null);
        setSelectedId(nextId);
        if (nextId) {
          try {
            localStorage.setItem(STORAGE_KEY, nextId);
          } catch {
            /* e'tibor bermaymiz */
          }
        }
      })
      .catch(() => {
        if (alive) setOrganizations([]);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [user, canSwitchOrganization]);

  const setActiveOrganizationId = useCallback(
    (id: string | null) => {
      if (!canSwitchOrganization) return;
      setSelectedId(id);
      try {
        if (id) localStorage.setItem(STORAGE_KEY, id);
        else localStorage.removeItem(STORAGE_KEY);
      } catch {
        /* e'tibor bermaymiz */
      }
    },
    [canSwitchOrganization]
  );

  const activeOrganizationId = useMemo(() => {
    if (!user) return null;
    if (!canSwitchOrganization) return user.organization_id ?? null;
    return selectedId ?? user.organization_id ?? null;
  }, [user, canSwitchOrganization, selectedId]);

  const activeOrganization = useMemo(
    () => organizations.find((o) => o.id === activeOrganizationId) ?? null,
    [organizations, activeOrganizationId]
  );

  const value = useMemo(
    () => ({
      organizations,
      activeOrganizationId,
      activeOrganization,
      setActiveOrganizationId,
      canSwitchOrganization,
      loading
    }),
    [organizations, activeOrganizationId, activeOrganization, setActiveOrganizationId, canSwitchOrganization, loading]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useOrganization(): OrganizationValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useOrganization OrganizationProvider ichida ishlatilishi kerak');
  return v;
}
