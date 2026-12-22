import { createContext, useContext, useEffect, useState } from 'react';
import { api_staff } from '../lib/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Restaurar sesión desde localStorage
    const saved = localStorage.getItem('mj-user');
    let savedUser = null;
    if (saved) {
      try { savedUser = JSON.parse(saved); setUser(savedUser); } catch {}
    }
    setLoading(false);
    // Con internet, refresca rol y permisos; si cambiaron el PIN o la dieron de baja, cierra sesión.
    // Sin internet (error de red) se queda con lo guardado.
    if (savedUser?.id) {
      api_staff.byIdAndPin(savedUser.id, savedUser.pin).then(({ data, error }) => {
        if (error) return;
        if (data) { setUser(data); localStorage.setItem('mj-user', JSON.stringify(data)); }
        else { setUser(null); localStorage.removeItem('mj-user'); }
      }).catch(() => {});
    }
  }, []);

  const loginWithPin = async (staffId, pin) => {
    const { data, error } = await api_staff.byIdAndPin(staffId, pin);
    if (error) throw error;
    if (!data) throw new Error('PIN incorrecto');
    setUser(data);
    localStorage.setItem('mj-user', JSON.stringify(data));
    return data;
  };

  const logout = () => {
    setUser(null);
    localStorage.removeItem('mj-user');
  };

  return (
    <AuthContext.Provider value={{ user, loading, loginWithPin, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
