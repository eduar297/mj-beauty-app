import { useEffect, useState } from 'react';
import { Routes, Route, useNavigate, useLocation } from 'react-router-dom';
import { useSeason, Sleigh, PeekingSanta } from './components/Season.jsx';
import { AuthProvider, useAuth } from './hooks/useAuth.jsx';
import { FxProvider } from './hooks/useFx.jsx';
import Landing from './pages/Landing.jsx';
import Services from './pages/Services.jsx';
import Productos from './pages/Productos.jsx';
import Galeria from './pages/Galeria.jsx';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  const nav = useNavigate();
  useEffect(() => {
    if (!loading && !user) nav('/login');
  }, [user, loading, nav]);
  if (loading) return <div className="h-screen grid place-items-center text-text-muted">Cargando…</div>;
  return user ? children : null;
}

function OfflineBanner() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  if (online) return null;
  return (
    <div role="status" className="fixed bottom-0 inset-x-0 z-[100] bg-text text-bg text-center text-sm py-2 px-4">
      Sin conexión · ves los últimos datos guardados. Para guardar cambios hace falta internet.
    </div>
  );
}

// Trineo y Santa asomándose en todas las páginas públicas (no en el panel ni el login).
function SeasonOverlay() {
  const season = useSeason();
  const { pathname } = useLocation();
  if (season?.id !== 'navidad' || pathname.startsWith('/dashboard') || pathname === '/login') return null;
  return <><Sleigh /><PeekingSanta /></>;
}

export default function App() {
  useEffect(() => {
    const theme = localStorage.getItem('mj-theme') || 'rose';
    document.documentElement.setAttribute('data-theme', theme);
  }, []);

  return (
    <AuthProvider>
      <FxProvider>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/servicios" element={<Services />} />
        <Route path="/servicios/:cat" element={<Services />} />
        <Route path="/productos" element={<Productos />} />
        <Route path="/productos/:cat" element={<Productos />} />
        <Route path="/galeria" element={<Galeria />} />
        <Route path="/login" element={<Login />} />
        <Route path="/dashboard/*" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
      </Routes>
      <SeasonOverlay />
      <OfflineBanner />
      </FxProvider>
    </AuthProvider>
  );
}
