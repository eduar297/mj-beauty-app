import { supabase } from './supabase';
import imageCompression from 'browser-image-compression';
import { todayISO, nowTime } from './dates';

// Extrae el path interno (después de "/services/") de una URL pública del bucket.
const pathFromUrl = (url) => {
  if (!url) return null;
  const m = url.match(/\/services\/(.+)$/);
  return m ? m[1] : null;
};

// Para que el nombre del archivo en Storage refleje el formato real del blob
// (browser-image-compression puede entregar webp, jpeg o png según fileType).
const extFromMime = (mime) => {
  switch (mime) {
    case 'image/webp': return 'webp';
    case 'image/jpeg': return 'jpg';
    case 'image/png':  return 'png';
    default: return null;
  }
};

// ─── STAFF ───────────────────────────────────────────────────────────
export const api_staff = {
  list: () => supabase.from('staff').select('*').eq('active', true).order('name'),
  // Lista pública (sin PIN ni email) para mostrar avatares en la pantalla de login.
  listForLogin: () =>
    supabase.from('staff').select('id,name,role,color,initials,photo_url').eq('active', true).order('name'),
  // Verifica que el PIN coincida con la empleada seleccionada.
  byIdAndPin: (id, pin) =>
    supabase.from('staff').select('*').eq('id', id).eq('pin', pin).eq('active', true).maybeSingle(),
  create: (data) => stripUnknownCols(data, (d) => supabase.from('staff').insert(d).select().single()),
  update: (id, data) => stripUnknownCols(data, (d) => supabase.from('staff').update(d).eq('id', id).select().single()),
  remove: (id) => supabase.from('staff').update({ active: false }).eq('id', id),
  uploadPhoto: async (file, name) => {
    // Avatar redondo, 30–80px en UI. 800px wide cubre hi-DPI con margen.
    // WebP da ~25–30% menos peso que JPEG a calidad equivalente.
    const compressed = await imageCompression(file, {
      maxSizeMB: 0.25,
      maxWidthOrHeight: 800,
      useWebWorker: true,
      fileType: 'image/webp',
      initialQuality: 0.82,
    });
    const ext = extFromMime(compressed.type) || (file.name?.split('.').pop() || 'jpg').toLowerCase();
    const slug = (name || 'empleada').replace(/\W+/g, '-').toLowerCase();
    const path = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${slug}.${ext}`;
    const { error } = await supabase.storage.from('staff')
      .upload(path, compressed, { contentType: compressed.type, upsert: false });
    if (error) throw error;
    return supabase.storage.from('staff').getPublicUrl(path).data.publicUrl;
  },
};

// ─── CLIENTS ─────────────────────────────────────────────────────────
// Normaliza el teléfono a SOLO dígitos para comparaciones consistentes.
// (con "+"/espacios, "+53 5 4208213" y "53542 08213" nunca coincidirían)
const normalizePhone = (p) => (p || '').replace(/\D/g, '');
// Normaliza el phone de un payload solo si viene incluido.
const withNormalizedPhone = (d) =>
  ('phone' in d ? { ...d, phone: normalizePhone(d.phone) || null } : d);

export const api_clients = {
  list: () => supabase.from('clients').select('*').order('name'),
  create: (data) => supabase.from('clients').insert(withNormalizedPhone(data)).select().single(),
  update: (id, data) => supabase.from('clients').update(withNormalizedPhone(data)).eq('id', id).select().single(),
  remove: (id) => supabase.from('clients').delete().eq('id', id),

  // Lookup público — solo expone id+name (privacidad: el teléfono lo tipea cualquiera).
  findByPhone: async (phone) => {
    const p = normalizePhone(phone);
    if (!p || p.length < 6) return { data: null };
    const { data, error } = await supabase
      .from('clients')
      .select('id, name, status')
      .eq('phone', p)
      .maybeSingle();
    if (error) return { data: null, error };
    return { data };
  },

  // Idempotente: por teléfono. Devuelve { id, isNew } para que el caller pueda
  // mostrar "Quedaste registrada" cuando aplique.
  upsertByPhone: async ({ phone, name }) => {
    const p = normalizePhone(phone);
    if (!p) throw new Error('Teléfono requerido');
    const cleanName = (name || '').trim();
    const { data: existing } = await supabase
      .from('clients').select('id, name').eq('phone', p).maybeSingle();
    if (existing) {
      if (cleanName && cleanName !== existing.name) {
        await supabase.from('clients').update({ name: cleanName }).eq('id', existing.id);
      }
      return { id: existing.id, isNew: false };
    }
    const { data: created, error } = await supabase
      .from('clients')
      .insert({ name: cleanName || 'Clienta', phone: p, status: 'new' })
      .select('id').single();
    if (error) throw error;
    return { id: created.id, isNew: true };
  },
};

// ─── SERVICES ────────────────────────────────────────────────────────
// Compat hacia adelante: la app se despliega en Vercel antes de que el SQL
// nuevo esté corrido en Supabase. Si PostgREST se queja de una columna que
// todavía no existe, la quitamos del payload y reintentamos, para que el
// guardado no se rompa por una migración pendiente. Nota: basta con MANDAR la
// clave de una columna inexistente para que falle, aunque su valor sea null.
const stripUnknownCols = async (body, run) => {
  let payload = body;
  let res = await run(payload);
  let guard = 0;
  while (res.error && guard < 5) {
    const col = (res.error.message || '').match(/'([a-z_]+)' column/i)?.[1];
    if (!col || !(col in payload)) break;
    const { [col]: _drop, ...rest } = payload;
    payload = rest;
    res = await run(payload);
    guard++;
  }
  return res;
};

export const api_services = {
  // Orden: por categoría → orden manual (sort_order) → nombre (estable cuando
  // varios servicios tienen el mismo sort_order, p.ej. recién creados).
  list: () =>
    supabase.from('services').select('*').eq('active', true)
      .order('cat').order('sort_order').order('name'),
  listPublic: () =>
    supabase.from('services').select('*').eq('active', true)
      .order('cat').order('sort_order').order('name'),
  create: (data) =>
    stripUnknownCols(data, (d) => supabase.from('services').insert(d).select().single()),
  update: (id, data) =>
    stripUnknownCols(data, (d) => supabase.from('services').update(d).eq('id', id).select().single()),
  remove: (id) => supabase.from('services').update({ active: false }).eq('id', id),
  // Reordena un set de servicios. Recibe los IDs en el orden deseado; asigna
  // sort_order = i a cada uno. Solo se hace para los IDs pasados (típico:
  // todos los servicios de una categoría), así no toca otras categorías.
  reorder: async (orderedIds) => {
    // En paralelo: mover una tarjeta al inicio reasigna TODOS los sort_order,
    // y en secuencia eso serían decenas de viajes encadenados al servidor.
    const res = await Promise.all(orderedIds.map((id, i) =>
      supabase.from('services').update({ sort_order: i }).eq('id', id)
    ));
    const failed = res.find(r => r.error);
    if (failed) throw failed.error;
    return { ok: true };
  },
  uploadPhoto: async (file, name, serviceId) => {
    // Fotos de servicio: se ven a ~340×190 en cards y ~512×288 en detalle.
    // 1600px wide es suficiente con margen para hi-DPI. WebP recorta peso ~25-30%.
    const compressed = await imageCompression(file, {
      maxSizeMB: 0.5,
      maxWidthOrHeight: 1600,
      useWebWorker: true,
      fileType: 'image/webp',
      initialQuality: 0.85,
    });
    const ext = extFromMime(compressed.type) || (file.name?.split('.').pop() || 'jpg').toLowerCase();
    const slug = (name || 'foto').replace(/\W+/g, '-').toLowerCase();
    const folder = serviceId ? `${serviceId}/` : '';
    const path = `${folder}${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${slug}.${ext}`;
    const { error } = await supabase.storage.from('services')
      .upload(path, compressed, { contentType: compressed.type, upsert: false });
    if (error) throw error;
    return supabase.storage.from('services').getPublicUrl(path).data.publicUrl;
  },
};

// ─── SERVICE PHOTOS (galería multi-foto por servicio) ────────────────
export const api_service_photos = {
  byService: (serviceId) =>
    supabase.from('service_photos').select('*').eq('service_id', serviceId)
      .order('sort_order').order('created_at'),

  listAll: () =>
    supabase.from('service_photos').select('*, services(name,cat,popular)')
      .order('created_at', { ascending: false }),

  // Landing: featured manuales + fotos de servicios populares, sin duplicar.
  listForLanding: async (limit = 12) => {
    const [{ data: feat }, { data: pop }] = await Promise.all([
      supabase.from('service_photos').select('*, services(name,cat)')
        .eq('featured', true).order('created_at', { ascending: false }),
      supabase.from('service_photos').select('*, services!inner(name,cat,popular)')
        .eq('services.popular', true).order('created_at', { ascending: false }),
    ]);
    const seen = new Set();
    const out = [];
    for (const p of [...(feat || []), ...(pop || [])]) {
      if (seen.has(p.id)) continue;
      seen.add(p.id); out.push(p);
      if (out.length >= limit) break;
    }
    return { data: out };
  },

  create: (data) => supabase.from('service_photos').insert(data).select().single(),
  update: (id, data) => supabase.from('service_photos').update(data).eq('id', id).select().single(),

  remove: async (id) => {
    const { data: row } = await supabase.from('service_photos').select('*').eq('id', id).maybeSingle();
    if (row) {
      const paths = [row.url, row.before_url, row.after_url].map(pathFromUrl).filter(Boolean);
      if (paths.length) await supabase.storage.from('services').remove(paths);
    }
    return supabase.from('service_photos').delete().eq('id', id);
  },
};

// ─── PRODUCTS (productos de belleza a la venta) ──────────────────────
export const api_products = {
  // Mismo orden que services: categoría → orden manual → nombre.
  list: () =>
    supabase.from('products').select('*').eq('active', true)
      .order('cat').order('sort_order').order('name'),
  listPublic: () =>
    supabase.from('products').select('*').eq('active', true)
      .order('cat').order('sort_order').order('name'),
  // Destacados para la sección de la landing.
  listFeatured: (limit = 8) =>
    supabase.from('products').select('*').eq('active', true).eq('featured', true)
      .order('sort_order').order('name').limit(limit),
  create: (data) => supabase.from('products').insert(data).select().single(),
  update: (id, data) => supabase.from('products').update(data).eq('id', id).select().single(),
  remove: (id) => supabase.from('products').update({ active: false }).eq('id', id),
  reorder: async (orderedIds) => {
    // En paralelo: mover una tarjeta al inicio reasigna TODOS los sort_order,
    // y en secuencia eso serían decenas de viajes encadenados al servidor.
    const res = await Promise.all(orderedIds.map((id, i) =>
      supabase.from('products').update({ sort_order: i }).eq('id', id)
    ));
    const failed = res.find(r => r.error);
    if (failed) throw failed.error;
    return { ok: true };
  },
  // Suma/resta unidades clampando en 0 (la BD tiene check stock >= 0).
  adjustStock: async (id, delta) => {
    const { data: row } = await supabase.from('products').select('stock').eq('id', id).maybeSingle();
    const next = Math.max(0, (row?.stock ?? 0) + delta);
    return supabase.from('products').update({ stock: next }).eq('id', id).select().single();
  },
  uploadPhoto: async (file, name) => {
    // Fotos de producto: cards cuadradas de ~220-320px. 1200px cubre hi-DPI.
    const compressed = await imageCompression(file, {
      maxSizeMB: 0.4,
      maxWidthOrHeight: 1200,
      useWebWorker: true,
      fileType: 'image/webp',
      initialQuality: 0.85,
    });
    const ext = extFromMime(compressed.type) || (file.name?.split('.').pop() || 'jpg').toLowerCase();
    const slug = (name || 'producto').replace(/\W+/g, '-').toLowerCase();
    const path = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${slug}.${ext}`;
    const { error } = await supabase.storage.from('products')
      .upload(path, compressed, { contentType: compressed.type, upsert: false });
    if (error) throw error;
    return supabase.storage.from('products').getPublicUrl(path).data.publicUrl;
  },
};

// ─── REVIEWS (reseñas públicas de clientas) ──────────────────────────
export const api_reviews = {
  // Landing: solo reseñas visibles, las más recientes primero.
  // Solo columnas públicas — el teléfono jamás viaja a la página pública.
  listPublic: (limit = 60) =>
    supabase.from('reviews').select('id,name,rating,comment,approved,created_at')
      .eq('approved', true)
      .order('created_at', { ascending: false }).limit(limit),
  // Dashboard: todas (incluye ocultas) con los datos de la clienta linkeada.
  listAll: () =>
    supabase.from('reviews').select('*, clients(name,status,visits)')
      .order('created_at', { ascending: false }),
  // ¿Este teléfono ya dejó reseña? (la más reciente) — para editar en vez de duplicar.
  findByPhone: (phone) => {
    const p = (phone || '').replace(/\D/g, '');
    if (p.length < 7) return Promise.resolve({ data: null });
    return supabase.from('reviews').select('id,name,rating,comment,approved,created_at')
      .eq('phone', p).order('created_at', { ascending: false }).limit(1).maybeSingle();
  },
  create: (data) => supabase.from('reviews').insert(data).select().single(),
  update: (id, data) => supabase.from('reviews').update(data).eq('id', id).select().single(),
  setApproved: (id, approved) =>
    supabase.from('reviews').update({ approved }).eq('id', id).select().single(),
  // Delete real (no soft): una reseña spam no aporta nada guardada.
  remove: (id) => supabase.from('reviews').delete().eq('id', id),
};

// ─── APPOINTMENTS ────────────────────────────────────────────────────
// Recolecta destinatarios para una notificación de cita:
// siempre todas las admins activas + la empleada asignada (si existe y no es admin).
const _collectAppointmentRecipients = async (staffId) => {
  const { data: admins } = await supabase
    .from('staff').select('id').eq('role', 'admin').eq('active', true);
  const set = new Set((admins || []).map(a => a.id));
  if (staffId) set.add(staffId);
  return Array.from(set);
};

const _fetchApptWithRefs = async (id) => {
  const { data } = await supabase
    .from('appointments')
    .select('id, date, time, status, staff_id, clients(name), services(name)')
    .eq('id', id).maybeSingle();
  return data;
};

const _notifyAppointment = async (apptId, type, overrideStaffId = null) => {
  const appt = await _fetchApptWithRefs(apptId);
  if (!appt) return;
  const recipients = await _collectAppointmentRecipients(overrideStaffId ?? appt.staff_id);
  if (recipients.length === 0) return;
  const clientName = appt.clients?.name || 'Clienta';
  const svcName = appt.services?.name || 'servicio';
  const fmtDate = appt.date;
  const fmtTime = (appt.time || '').slice(0, 5);
  const titles = {
    appointment_pending:   'Nueva cita pendiente',
    appointment_confirmed: 'Cita confirmada',
    appointment_cancelled: 'Cita cancelada',
  };
  const rows = recipients.map(rid => ({
    recipient_staff_id: rid,
    type,
    appointment_id: appt.id,
    title: titles[type] || 'Cita',
    body: `${clientName} · ${svcName} · ${fmtDate} ${fmtTime}`,
  }));
  await supabase.from('notifications').insert(rows);
};

export const api_appointments = {
  // list('2026-05-18')                 → un solo día (compat anterior)
  // list({ from: '..', to: '..' })     → rango inclusivo (semana / mes)
  list: (arg) => {
    // IMPORTANTE: appointments tiene 2 FKs hacia staff (staff_id y
    // preferred_staff_id), así que el join debe ser explícito o PostgREST
    // devuelve error de "ambiguous relationship". `staff!staff_id(...)`
    // fuerza usar la FK de staff_id; lo mismo aplica si quisiéramos
    // mostrar la empleada preferida.
    let q = supabase.from('appointments').select(
      '*, clients(name,phone), staff:staff_id(name,color), services(name,cat,duration)'
    );
    if (typeof arg === 'string') q = q.eq('date', arg);
    else if (arg && typeof arg === 'object') {
      if (arg.from) q = q.gte('date', arg.from);
      if (arg.to)   q = q.lte('date', arg.to);
    }
    return q.order('date').order('time');
  },
  // Listado mínimo para computar slots públicos (solo lo necesario para
  // detectar conflictos: staff_id, date, time, duration, status).
  listForAvailability: ({ from, to }) =>
    supabase.from('appointments').select('staff_id, date, time, duration, status')
      .gte('date', from).lte('date', to),

  create: async (data) => {
    let res = await supabase.from('appointments').insert(data).select().single();
    // Compat: si la BD todavía no tiene la columna service_ids (migración
    // pendiente), reintenta sin ella para no romper la reserva.
    if (res.error && data.service_ids && /service_ids/.test(res.error.message || '')) {
      const { service_ids, ...rest } = data;
      res = await supabase.from('appointments').insert(rest).select().single();
    }
    if (!res.error && res.data) {
      // Solo notificamos cuando es pendiente (booking público o admin marca pending).
      if (res.data.status === 'pending') {
        try { await _notifyAppointment(res.data.id, 'appointment_pending'); } catch {}
      }
    }
    return res;
  },

  update: async (id, data) => {
    // Capturar el estado previo para detectar transiciones.
    const { data: before } = await supabase
      .from('appointments').select('status, staff_id').eq('id', id).maybeSingle();
    let res = await supabase.from('appointments').update(data).eq('id', id).select().single();
    if (res.error && data.service_ids && /service_ids/.test(res.error.message || '')) {
      const { service_ids, ...rest } = data;
      res = await supabase.from('appointments').update(rest).eq('id', id).select().single();
    }
    if (!res.error && res.data && before) {
      if (before.status !== res.data.status) {
        if (res.data.status === 'confirmed') {
          try { await _notifyAppointment(id, 'appointment_confirmed'); } catch {}
        } else if (res.data.status === 'cancelled') {
          try { await _notifyAppointment(id, 'appointment_cancelled'); } catch {}
        }
      }
    }
    return res;
  },
  remove: (id) => supabase.from('appointments').delete().eq('id', id),
  // Realtime — cada llamada crea su propio canal para permitir varios suscriptores.
  subscribe: (callback) => {
    const name = `appointments_${Math.random().toString(36).slice(2, 9)}`;
    return supabase
      .channel(name)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'appointments' }, callback)
      .subscribe();
  },
};

// ─── SITE SETTINGS (personalización pública) ─────────────────────────
// ── Inventario de insumos ─────────────────────────────────────────────

export const api_supplies = {
  list: () => supabase.from('supplies').select('*').eq('active', true).order('name'),
  create: (data) => stripUnknownCols(data, (d) => supabase.from('supplies').insert(d).select().single()),
  update: (id, data) => stripUnknownCols(data, (d) => supabase.from('supplies').update(d).eq('id', id).select().single()),
  remove: (id) => supabase.from('supplies').update({ active: false }).eq('id', id),
};

export const api_purchases = {
  list: ({ from, to } = {}) => {
    let q = supabase.from('purchases').select('*');
    if (from) q = q.gte('date', from);
    if (to) q = q.lte('date', to);
    return q.order('date', { ascending: false }).order('created_at', { ascending: false });
  },
  remove: (id) => supabase.from('purchases').delete().eq('id', id),

  // Registrar una compra sube el stock y recalcula el costo promedio
  // ponderado: lo que quedaba a su costo viejo, más lo que entra al nuevo.
  // Sin esto, una compra cara pisaría el costo de todo lo que ya había.
  create: async ({ supply, qty, totalCost, fxRate, date, note }) => {
    const q = Number(qty) || 0;
    const cost = Number(totalCost) || 0;
    const prevStock = Number(supply.stock) || 0;
    const prevCost = Number(supply.unit_cost) || 0;
    const newStock = prevStock + q;
    const newUnitCost = newStock > 0
      ? (prevStock * prevCost + cost) / newStock
      : (q > 0 ? cost / q : prevCost);

    const res = await stripUnknownCols(
      {
        supply_id: supply.id,
        supply_name: supply.name,
        qty: q,
        total_cost: cost,
        fx_rate: Number(fxRate) > 0 ? Number(fxRate) : null,
        date: date || todayISO(),
        note: note || null,
      },
      (d) => supabase.from('purchases').insert(d).select().single());
    if (res.error) return res;

    const up = await supabase.from('supplies')
      .update({ stock: newStock, unit_cost: Math.round(newUnitCost * 10000) / 10000 })
      .eq('id', supply.id);
    return up.error ? up : res;
  },
};

export const api_service_supplies = {
  byService: (serviceId) =>
    supabase.from('service_supplies').select('*').eq('service_id', serviceId),
  // Se reemplaza la receta entera: más simple y sin filas huérfanas que
  // cuadrar cuando quita un insumo.
  replace: async (serviceId, rows) => {
    const del = await supabase.from('service_supplies').delete().eq('service_id', serviceId);
    if (del.error) return del;
    const clean = (rows || []).filter(r => r.supply_id && Number(r.qty) > 0);
    if (!clean.length) return { data: [], error: null };
    return supabase.from('service_supplies').insert(
      clean.map(r => ({ service_id: serviceId, supply_id: r.supply_id, qty: Number(r.qty) })));
  },
  all: () => supabase.from('service_supplies').select('*'),
};

export const api_settings = {
  get: () => supabase.from('site_settings').select('*').eq('id', 1).maybeSingle(),
  update: async (data) => {
    let payload = { ...data, updated_at: new Date().toISOString() };
    let res = await supabase.from('site_settings').update(payload).eq('id', 1).select().single();
    // Compat: si la BD todavía no tiene alguna columna nueva (migración
    // pendiente — service_cat_photos, usd_to_cup, fx_updated_at, fx_source…),
    // PostgREST devuelve "Could not find the 'col' column". La quitamos y
    // reintentamos, para no romper el guardado antes de correr el schema.
    let guard = 0;
    while (res.error && guard < 5) {
      const col = (res.error.message || '').match(/'([a-z_]+)' column/i)?.[1];
      if (!col || !(col in payload)) break;
      const { [col]: _drop, ...rest } = payload;
      payload = rest;
      res = await supabase.from('site_settings').update(payload).eq('id', 1).select().single();
      guard++;
    }
    return res;
  },
  // Fija la tasa del día (USD → CUP) a mano desde la Caja. Marcarla como
  // 'manual' hace que el cron automático deje de pisarla.
  setRate: (rate) => api_settings.update({
    usd_to_cup: Number(rate) || 0,
    fx_updated_at: new Date().toISOString(),
    fx_source: 'manual',
  }),
  // Devuelve el control al cron: en la próxima pasada (máx. 1 h) vuelve a
  // traer la tasa del mercado informal.
  setAutoRate: () => api_settings.update({ fx_source: 'auto' }),
};

// ─── TRANSACTIONS ────────────────────────────────────────────────────
export const api_transactions = {
  list: (date) => {
    let q = supabase.from('transactions').select('*');
    if (date) q = q.eq('date', date);
    return q.order('time', { ascending: false });
  },
  // Todos los cobros entre dos fechas (inclusive), para el panel mensual.
  listRange: (from, to) =>
    supabase.from('transactions').select('*')
      .gte('date', from).lte('date', to)
      .order('date', { ascending: false }).order('time', { ascending: false }),
  create: async (data) => {
    // date/time explícitos en hora LOCAL del salón: el default de la BD es
    // UTC, y en Cuba eso mandaba los cobros de la noche al día siguiente.
    const payload = { date: todayISO(), time: nowTime(), ...data };
    let res = await supabase.from('transactions').insert(payload).select().single();
    // Compat: si la BD aún no tiene alguna columna nueva (service_ids,
    // fx_rate…), la quitamos y reintentamos para no romper el registro.
    let guard = 0;
    let body = payload;
    while (res.error && guard < 3) {
      const col = (res.error.message || '').match(/'([a-z_]+)' column/i)?.[1];
      if (!col || !(col in body)) break;
      const { [col]: _drop, ...rest } = body;
      body = rest;
      res = await supabase.from('transactions').insert(body).select().single();
      guard++;
    }
    return res;
  },
  update: async (id, data) => {
    let body = data;
    let res = await supabase.from('transactions').update(body).eq('id', id).select().single();
    let guard = 0;
    while (res.error && guard < 3) {
      const col = (res.error.message || '').match(/'([a-z_]+)' column/i)?.[1];
      if (!col || !(col in body)) break;
      const { [col]: _drop, ...rest } = body;
      body = rest;
      res = await supabase.from('transactions').update(body).eq('id', id).select().single();
      guard++;
    }
    return res;
  },
  remove: (id) => supabase.from('transactions').delete().eq('id', id),
  subscribe: (callback) => {
    const name = `transactions_${Math.random().toString(36).slice(2, 9)}`;
    return supabase
      .channel(name)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'transactions' }, callback)
      .subscribe();
  },
};

// ─── CLOSED DAYS (días que el salón no abre) ─────────────────────────
export const api_closed_days = {
  // Rango inclusivo. Se usa tanto en la Agenda como en la reserva pública.
  list: ({ from, to } = {}) => {
    let q = supabase.from('closed_days').select('*');
    if (from) q = q.gte('date', from);
    if (to)   q = q.lte('date', to);
    return q.order('date');
  },
  // Idempotente: volver a cerrar el mismo día solo actualiza el motivo.
  close: (date, reason = null) =>
    supabase.from('closed_days').upsert({ date, reason }, { onConflict: 'date' }).select().single(),
  open: (date) => supabase.from('closed_days').delete().eq('date', date),
};

// ─── FX RATES (historial de la tasa USD→CUP por día) ─────────────────
export const api_fx_rates = {
  list: ({ from, to } = {}) => {
    let q = supabase.from('fx_rates').select('*');
    if (from) q = q.gte('date', from);
    if (to)   q = q.lte('date', to);
    return q.order('date', { ascending: false });
  },
  forDate: (date) =>
    supabase.from('fx_rates').select('*').eq('date', date).maybeSingle(),
  set: (date, rate, source = 'manual') =>
    supabase.from('fx_rates')
      .upsert({ date, usd_to_cup: Number(rate) || 0, source, updated_at: new Date().toISOString() },
        { onConflict: 'date' })
      .select().single(),
};

// ─── STAFF ↔ SERVICES (qué servicios hace cada empleada) ────────────
export const api_staff_services = {
  byStaff: (staffId) =>
    supabase.from('staff_services').select('service_id').eq('staff_id', staffId),
  byService: (serviceId) =>
    supabase.from('staff_services').select('staff_id').eq('service_id', serviceId),
  // Set canónico: borra los que sobran, inserta los nuevos. Idempotente.
  set: async (staffId, serviceIds) => {
    const current = await supabase
      .from('staff_services').select('service_id').eq('staff_id', staffId);
    const currentIds = new Set((current.data || []).map(r => r.service_id));
    const wantIds = new Set(serviceIds || []);
    const toRemove = [...currentIds].filter(id => !wantIds.has(id));
    const toAdd    = [...wantIds].filter(id => !currentIds.has(id));
    if (toRemove.length) {
      await supabase.from('staff_services').delete()
        .eq('staff_id', staffId).in('service_id', toRemove);
    }
    if (toAdd.length) {
      await supabase.from('staff_services')
        .insert(toAdd.map(sid => ({ staff_id: staffId, service_id: sid })));
    }
    return { ok: true };
  },
};

// ─── STAFF TIME OFF (bloqueos / vacaciones) ─────────────────────────
export const api_time_off = {
  byStaff: (staffId, fromIso = null) => {
    let q = supabase.from('staff_time_off').select('*').eq('staff_id', staffId);
    if (fromIso) q = q.gte('end_at', fromIso);
    return q.order('start_at');
  },
  byDateRange: (fromIso, toIso) =>
    supabase.from('staff_time_off').select('id, staff_id, start_at, end_at')
      .lte('start_at', toIso).gte('end_at', fromIso),
  create: (data) => supabase.from('staff_time_off').insert(data).select().single(),
  remove: (id) => supabase.from('staff_time_off').delete().eq('id', id),
};

// ─── NOTIFICATIONS (centro por empleada con realtime) ───────────────
export const api_notifications = {
  listForStaff: (staffId, limit = 20) =>
    supabase.from('notifications').select('*')
      .eq('recipient_staff_id', staffId)
      .order('created_at', { ascending: false })
      .limit(limit),
  unreadCount: (staffId) =>
    supabase.from('notifications').select('id', { count: 'exact', head: true })
      .eq('recipient_staff_id', staffId).is('read_at', null),
  markRead: (id) =>
    supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', id),
  markAllRead: (staffId) =>
    supabase.from('notifications').update({ read_at: new Date().toISOString() })
      .eq('recipient_staff_id', staffId).is('read_at', null),
  subscribe: (staffId, callback) => {
    const name = `notifications_${staffId}_${Math.random().toString(36).slice(2, 9)}`;
    return supabase
      .channel(name)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `recipient_staff_id=eq.${staffId}`,
        },
        callback,
      )
      .subscribe();
  },
};
