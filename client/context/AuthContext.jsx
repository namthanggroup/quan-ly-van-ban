import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { apiFetch, getToken, setToken } from '../api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [metadata, setMetadata] = useState({ companies: [], docTypes: [] });
  const [activeCompanyId, setActiveCompanyId] = useState(() => {
    try {
      return localStorage.getItem('nt_active_company_id') || 'ALL';
    } catch {
      return 'ALL';
    }
  });

  const changeActiveCompanyId = useCallback((nextId) => {
    const val = nextId || 'ALL';
    setActiveCompanyId(val);
    try {
      localStorage.setItem('nt_active_company_id', String(val));
    } catch {}
  }, []);

  const refreshMetadata = useCallback(async () => {
    try {
      const data = await apiFetch('/api/public/metadata');
      setMetadata({
        companies: data.companies || [],
        docTypes: data.docTypes || [],
      });
    } catch (err) {
      console.error('Failed to load metadata:', err);
    }
  }, []);

  const refreshMe = useCallback(async () => {
    const res = await apiFetch('/api/auth/me');
    setUser(res.user);
    return res.user;
  }, []);

  useEffect(() => {
    refreshMetadata();
    const token = getToken();
    if (!token) {
      setLoading(false);
      return;
    }
    refreshMe()
      .catch(() => setToken(null))
      .finally(() => setLoading(false));
  }, [refreshMetadata, refreshMe]);

  useEffect(() => {
    if (!user) return;
    if (user.can_all_companies) return;
    const allowedIds = (user.managed_companies || []).map((c) => String(c.id));
    if (allowedIds.length === 1) {
      if (activeCompanyId !== allowedIds[0]) {
        changeActiveCompanyId(allowedIds[0]);
      }
    } else if (
      activeCompanyId !== 'ALL' &&
      allowedIds.length > 1 &&
      !allowedIds.includes(String(activeCompanyId))
    ) {
      changeActiveCompanyId('ALL');
    }
  }, [user, activeCompanyId, changeActiveCompanyId]);

  const login = async (username, password) => {
    const res = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: { username, password },
    });
    setToken(res.token);
    setUser(res.user);
    await refreshMetadata();
    return res.user;
  };

  const switchUserAccount = async (targetUserId) => {
    const res = await apiFetch('/api/admin/switch-user', {
      method: 'POST',
      body: { targetUserId: Number(targetUserId) },
    });
    setToken(res.token);
    setUser(res.user);
    if (res.user.can_all_companies || (res.user.managed_companies?.length || 0) > 1) {
      changeActiveCompanyId('ALL');
    } else if (res.user.managed_companies?.length === 1) {
      changeActiveCompanyId(String(res.user.managed_companies[0].id));
    }
    await refreshMetadata();
    return res.user;
  };

  const updateProfile = async (formData) => {
    const res = await apiFetch('/api/auth/profile', {
      method: 'PUT',
      body: formData,
    });
    let mergedUser = res.user;
    setUser((prev) => {
      mergedUser = {
        ...res.user,
        ...(prev?.impersonated_by_admin
          ? {
              impersonated_by_admin: true,
              impersonator_id: prev.impersonator_id,
              impersonator_username: prev.impersonator_username,
              impersonator_name: prev.impersonator_name,
            }
          : {}),
      };
      return mergedUser;
    });
    await refreshMetadata();
    return mergedUser;
  };

  const changePassword = async (currentPassword, newPassword, confirmPassword) => {
    return apiFetch('/api/auth/change-password', {
      method: 'POST',
      body: { currentPassword, newPassword, confirmPassword },
    });
  };

  const logout = () => {
    setToken(null);
    setUser(null);
  };

  const canSwitchUsers = Boolean(user?.role === 'ADMIN' || user?.impersonated_by_admin);

  return (
    <AuthContext.Provider
      value={{
        user,
        canSwitchUsers,
        loading,
        metadata,
        activeCompanyId,
        setActiveCompanyId: changeActiveCompanyId,
        refreshMetadata,
        refreshMe,
        login,
        switchUserAccount,
        updateProfile,
        changePassword,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
