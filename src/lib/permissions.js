// Secciones del panel y quién las ve.
// admin: todo. empleada: Agenda siempre + lo que la dueña marque en staff.permissions.
// permissions = null → por defecto solo puede ver Clientes (sin editar), como antes.
export const TABS = [
  { id: 'agenda',        label: 'Agenda',          icon: 'calendar' },
  { id: 'clientes',      label: 'Clientes',        icon: 'users' },
  { id: 'servicios',     label: 'Servicios',       icon: 'scissors' },
  { id: 'productos',     label: 'Productos',       icon: 'bag' },
  { id: 'empleadas',     label: 'Empleadas',       icon: 'staff' },
  { id: 'caja',          label: 'Caja',            icon: 'cash' },
  { id: 'inventario',    label: 'Inventario',      icon: 'box' },
  { id: 'finanzas',      label: 'Finanzas',        icon: 'chart' },
  { id: 'resenas',       label: 'Reseñas',         icon: 'star' },
  { id: 'configuracion', label: 'Personalización', icon: 'settings' },
];

// Lo que la dueña puede dar a una empleada. Agenda siempre está; Empleadas
// (PINs y permisos) queda solo para admin.
export const GRANTABLE_TABS = TABS.filter(t => t.id !== 'agenda' && t.id !== 'empleadas');

export function canSee(user, tabId) {
  if (!user) return false;
  if (user.role === 'admin' || tabId === 'agenda') return true;
  if (tabId === 'empleadas') return false;
  return (user.permissions ?? ['clientes']).includes(tabId);
}

// Con permisos explícitos que incluyen Clientes, puede crear y editar;
// el acceso por defecto es solo lectura.
export const canEditClients = (user) =>
  user?.role === 'admin' || !!user?.permissions?.includes('clientes');
