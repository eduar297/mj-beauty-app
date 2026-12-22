import { useEffect, useRef, useState } from 'react';
import { getSeason, resolveSeason, SEASONS } from '../lib/season';
import { api_settings } from '../lib/api';

// Previsualizar una temporada fuera de fecha: ?season=navidad (o ?season=off).
function override() {
  const id = new URLSearchParams(location.search).get('season');
  if (!id) return undefined;
  return id === 'off' ? null : SEASONS.find(s => s.id === id) || null;
}

/** Temporada activa (null = sin decoración).
 *  Manda el modo guardado en Personalización ('auto' | 'off' | id de temporada);
 *  en 'auto' decide la fecha. Pone data-season en <html> para el CSS. */
// Una sola petición para toda la app: cada tarjeta monta su propio useSeason.
let modePromise;
const loadMode = () => (modePromise ||= api_settings.get()
  .then(({ data }) => data?.season_mode || 'auto')
  .catch(() => 'auto'));

export function useSeason() {
  const [mode, setMode] = useState('auto');
  const [season, setSeason] = useState(() => override() ?? getSeason());

  useEffect(() => {
    let alive = true;
    loadMode().then(m => { if (alive) setMode(m); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    const check = () => setSeason(override() ?? resolveSeason(mode));
    check();
    // Una pestaña que se queda abierta al cambiar el día se actualiza al volver a ella.
    document.addEventListener('visibilitychange', check);
    return () => document.removeEventListener('visibilitychange', check);
  }, [mode]);

  useEffect(() => {
    document.documentElement.setAttribute('data-season', season?.id || '');
  }, [season?.id]);

  return season;
}

const reducedMotion = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

const FLAKES = ['❄', '❅', '✦', '•'];

/** Icono de la temporada en SVG (los emoji cambian de forma en cada móvil).
 *  Si una temporada nueva no trae icono, cae en su emoji. */
export function SeasonIcon({ season, size = 13 }) {
  if (!season) return null;
  if (season.id === 'navidad') {
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" className="flex-shrink-0">
        <path d="M12 2l4 6h-2.5l3.5 5h-2.5l4 6H5.5l4-6H7l3.5-5H8z" fill="currentColor" />
        <rect x="10.8" y="19" width="2.4" height="3" fill="currentColor" />
      </svg>
    );
  }
  return <span aria-hidden="true">{season.badge}</span>;
}

/** Nevada en tres capas (las de atrás, pequeñas y borrosas; las de delante,
 *  grandes y nítidas) para que se note profundidad. No intercepta clics. */
export function Snow({ count = 24 }) {
  if (reducedMotion()) return null;
  return (
    <div className="season-snow" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => {
        const layer = i % 3; // 0 = fondo … 2 = primer plano
        return (
          <span
            key={i}
            style={{
              left: `${(i * 37) % 100}%`,
              fontSize: `${6 + layer * 5}px`,
              opacity: 0.3 + layer * 0.22,
              filter: layer === 0 ? 'blur(1.2px)' : 'none',
              animationDuration: `${16 - layer * 4 + (i % 5)}s`,
              animationDelay: `${-(i * 1.3).toFixed(1)}s`,
              '--drift': `${(i % 2 ? 1 : -1) * (10 + layer * 14)}px`,
            }}
          >
            {FLAKES[i % FLAKES.length]}
          </span>
        );
      })}
    </div>
  );
}

/** Guirnalda colgante: cable en curva (SVG estirable) con bombillas que
 *  siguen la caída y parpadean desfasadas. El contenedor debe ser relative. */
export function Lights({ count = 16, className = '' }) {
  const bulbs = Array.from({ length: count }, (_, i) => {
    const t = count === 1 ? 0 : i / (count - 1);
    // Misma curva que el cable: festones de dos arcos a lo ancho.
    const sag = Math.sin(t * Math.PI * 4) ** 2;
    return { left: `${t * 100}%`, top: `${6 + sag * 11}px`, delay: `${(i % 5) * 0.28}s` };
  });
  return (
    <div className={`season-lights ${className}`} aria-hidden="true">
      <svg className="season-lights-wire" viewBox="0 0 100 20" preserveAspectRatio="none">
        <path d="M0 6 Q 12.5 20 25 6 T 50 6 T 75 6 T 100 6" fill="none" stroke="currentColor" strokeWidth="0.7" />
      </svg>
      {bulbs.map((b, i) => (
        <i key={i} style={{ left: b.left, top: b.top, animationDelay: b.delay }} />
      ))}
    </div>
  );
}

/** Gorrito de Santa para colgar sobre un logo redondo (contenedor relative). */
export function SantaHat({ size = 34, className = '' }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true"
      className={`pointer-events-none absolute -top-[14%] -left-[10%] -rotate-[18deg] drop-shadow ${className}`}>
      <path d="M8 46c2-18 12-32 28-32 10 0 16 7 16 15 0 6-4 11-11 13L8 46z" fill="#d6283b" />
      <path d="M8 46c2-18 12-32 28-32 5 0 9 2 11 5-12 2-22 13-25 28l-14-1z" fill="#ef4257" />
      <rect x="2" y="43" width="50" height="11" rx="5.5" fill="#fdf8f4" />
      <circle cx="54" cy="16" r="8" fill="#fdf8f4" />
    </svg>
  );
}

/** Reno volador mirando a la izquierda (hacia donde vuela el trineo).
 *  Patas delanteras y traseras galopan en contrafase; el cuerpo sube y baja
 *  al ritmo del galope; los cascabeles del collar se mueven. `nose` = Rudolph. */
function Deer({ x, y, nose = false, delay = 0 }) {
  const d = (extra = 0) => ({ animationDelay: `${(delay + extra).toFixed(2)}s` });
  const leg = (cls, path, hoof, far, extra) => (
    <g className={`season-leg ${cls}`} style={d(extra)}>
      <path d={path} stroke={far ? '#4a2c1a' : '#6b4128'} strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <path d={hoof} stroke="#21150d" strokeWidth="3.8" strokeLinecap="round" />
    </g>
  );
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className="season-deer" style={d()}>
        {/* patas del lado de allá (más oscuras, detrás del cuerpo) */}
        {leg('front', 'M34 36 L32 46 L30 55', 'M30 55 L27.5 56.5', true, 0.08)}
        {leg('back', 'M62 35 L65 44 L63 54', 'M63 54 L60.5 55.5', true, 0.08)}
        {/* cola */}
        <circle cx="67" cy="25" r="3.2" fill="#fff" />
        {/* cuerpo */}
        <path d="M24 30 C24 22 33 19 45 19 C57 19 66 23 66 30 C66 38 57 41 45 41 C33 41 24 38 24 30 Z" fill="url(#sx-fur)" />
        <path d="M30 37 C38 42 54 42 61 37 C57 41 50 42 45 42 C38 42 33 40 30 37 Z" fill="#d8b48c" />
        <path d="M27 28 C23 22 20 16 19 11 L27 9 C29 15 32 20 36 23 Z" fill="url(#sx-fur)" />
        {/* cabeza */}
        <path d="M27 9 C26 4 21 2 16 3 C11 4 6 6 4 9 C3 12 7 14 12 13 C17 13 22 14 25 12 C27 11 27 10 27 9 Z" fill="url(#sx-fur)" />
        <path d="M4 9 C3 12 7 14 11 13 C9 12 7 10 8 8 C6 8 5 8 4 9 Z" fill="#d8b48c" />
        <path d="M24 4 L31 1 L27 7 Z" fill="#6b4128" />
        <path d="M25.5 4.2 L29.5 2.3 L27.2 5.6 Z" fill="#e8a7a0" />
        <g stroke="#c9a26b" strokeWidth="1.8" strokeLinecap="round" fill="none">
          <path d="M21 3 C20 -3 23 -8 28 -10 M23 -3 L18 -6 M25.5 -7 L25 -12" />
          <path d="M24 3 C27 -2 32 -4 36 -4 M30 -3 L32 -8" />
        </g>
        <circle cx="15" cy="6" r="1.3" fill="#1b120c" />
        <circle cx="15.4" cy="5.6" r="0.45" fill="#fff" />
        {nose ? (
          <>
            <circle className="season-nose-glow" cx="4" cy="9.5" r="7" fill="#ff2d3f" />
            <circle cx="4" cy="9.5" r="2.6" fill="url(#sx-nose)" />
          </>
        ) : (
          <circle cx="4" cy="9.5" r="1.8" fill="#2a1a10" />
        )}
        {/* arnés: collar con cascabeles y cincha con hebilla */}
        <path d="M20 14 C23 18 29 20 33 20" stroke="#b3202f" strokeWidth="3" strokeLinecap="round" fill="none" />
        <g className="season-bells" style={d(0.2)}>
          {[[23, 17.6], [27.2, 19.4], [31.2, 20.2]].map(([cx, cy]) => (
            <circle key={cx} cx={cx} cy={cy + 1.6} r="1.7" fill="#f0c24b" stroke="#b8862b" strokeWidth="0.5" />
          ))}
        </g>
        <path d="M44 19 C43 27 43 34 44 41" stroke="#b3202f" strokeWidth="3.4" fill="none" />
        <rect x="41.6" y="27" width="4.8" height="4" rx="0.8" fill="#f0c24b" />
        {/* patas del lado de acá */}
        {leg('front', 'M30 36 L28 46 L26 55', 'M26 55 L23.5 56.5', false, 0)}
        {leg('back', 'M58 36 L61 45 L59 55', 'M59 55 L56.5 56.5', false, 0)}
      </g>
    </g>
  );
}

const rand = (min, max) => min + Math.random() * (max - min);

// Colores de los regalitos: caja, cinta y paracaídas.
const GIFT_STYLES = [
  { box: '#e8649a', ribbon: '#f0c24b', chute: '#f6a5c0' },
  { box: '#3b82f6', ribbon: '#ffffff', chute: '#9cc3ff' },
  { box: '#2f9e5e', ribbon: '#e3263b', chute: '#a7e3bf' },
  { box: '#f0b429', ribbon: '#c62a3b', chute: '#ffe08a' },
  { box: '#8b5cf6', ribbon: '#f0c24b', chute: '#d3c2ff' },
  { box: '#e3263b', ribbon: '#ffffff', chute: '#ffb3b3' },
];

/** Regalito que baja en paracaídas desde donde lo soltó el trineo. */
function ParachuteGift({ gift, onDone }) {
  const c = GIFT_STYLES[gift.style];
  return (
    <div className="season-gift" aria-hidden="true"
      onAnimationEnd={e => e.animationName === 'seasonGiftFall' && onDone(gift.id)}
      style={{
        left: gift.x, top: gift.y,
        '--gw': `${gift.size}px`, '--gd': `${gift.dur}ms`, '--gx': `${gift.drift}px`,
        '--fall': `${gift.fall}px`, '--gs': `${gift.sway}ms`,
      }}>
      <div className="season-gift-sway">
        <svg viewBox="0 0 40 56">
          <g className="season-chute">
            <path d="M4 20 C4 8 12 2 20 2 C28 2 36 8 36 20 C32 17 28 17 24 20 C22 17 18 17 16 20 C12 17 8 17 4 20 Z" fill="#fff" />
            <path d="M16 20 C15 10 17 4 20 2 C23 4 25 10 24 20 C22 17 18 17 16 20 Z" fill={c.chute} />
            <path d="M5 20 L14 38 M20 20 V38 M35 20 L26 38" stroke="#b9a99a" strokeWidth="0.8" />
          </g>
          <rect x="12" y="38" width="16" height="14" rx="1.5" fill={c.box} />
          <path d="M20 38v14M12 45h16" stroke={c.ribbon} strokeWidth="2.2" />
          <path d="M20 38c-2.5-4-6-3.5-5-1.5s3 1.5 5 1.5c2 0 4-.5 5-1.5s-2.5-2.5-5 1.5z" fill={c.ribbon} />
        </svg>
      </div>
    </div>
  );
}

/** Trineo de Santa que cruza las páginas públicas a ratos al azar: cada vuelo
 *  elige altura, sentido (de un lado u otro), una ligera subida o bajada y
 *  cuántos regalitos suelta (1–4, de colores, con paracaídas). Dos renos al
 *  galope (Rudolph delante), Santa saludando, estela de chispas.
 *  Fijo, no intercepta clics y se apaga con prefers-reduced-motion. */
export function Sleigh() {
  const reduce = reducedMotion();
  const ref = useRef(null);
  const sackRef = useRef(null);
  const [gifts, setGifts] = useState([]);
  const sparkColors = ['#f0c24b', '#fff7d6', '#f6a5c0', '#ffd86b'];

  useEffect(() => {
    if (reduce) return;
    const el = ref.current;
    let alive = true;
    let anim;
    let seq = 0;
    const timers = [];
    const wait = (ms) => new Promise(r => timers.push(setTimeout(r, ms)));

    const dropGift = () => {
      const r = sackRef.current?.getBoundingClientRect();
      if (!alive || !r || r.x < 0 || r.x > innerWidth) return; // fuera de pantalla: no suelta
      setGifts(g => [...g, {
        id: ++seq,
        x: r.x, y: r.y,
        style: Math.floor(Math.random() * GIFT_STYLES.length),
        size: Math.round(rand(16, 26)),
        dur: Math.round(rand(6500, 10000)),
        drift: Math.round(rand(-60, 60)),
        sway: Math.round(rand(1100, 1800)),
        fall: Math.round(innerHeight - r.y + 60),
      }]);
    };

    (async () => {
      await wait(rand(1500, 4000));
      while (alive) {
        if (!document.hidden) {
          const dir = Math.random() < 0.5 ? -1 : 1; // -1 = hacia la izquierda
          el.dataset.dir = dir;
          el.style.top = `${rand(9, 40).toFixed(1)}vh`;
          const w = el.offsetWidth;
          const from = dir < 0 ? innerWidth + 40 : -w - 60;
          const to = dir < 0 ? -w - 60 : innerWidth + 40;
          const dur = rand(9000, 14000);
          anim = el.animate([
            { transform: `translate(${from}px, 0)`, opacity: 1 },
            { transform: `translate(${to}px, ${rand(-60, 60).toFixed(0)}px)`, opacity: 1 },
          ], { duration: dur, easing: 'linear' });
          const drops = 1 + Math.floor(Math.random() * 4);
          for (let i = 0; i < drops; i++) timers.push(setTimeout(dropGift, dur * rand(0.12, 0.85)));
          await anim.finished.catch(() => {});
        }
        await wait(rand(6000, 18000));
      }
    })();

    return () => { alive = false; timers.forEach(clearTimeout); anim?.cancel(); };
  }, [reduce]);

  if (reduce) return null;
  return (
    <>
      <div ref={ref} className="season-sleigh" aria-hidden="true">
        <div className="season-sleigh-flip">
          <div className="season-sleigh-wave">
            <span className="season-trail" />
            <span className="season-trail pink" />
            <span className="season-sparkles">
              {Array.from({ length: 12 }, (_, i) => (
                <i key={i} style={{
                  animationDelay: `${(i * 0.11).toFixed(2)}s`,
                  animationDuration: `${(1.1 + (i % 3) * 0.35).toFixed(2)}s`,
                  top: `${((i * 9) % 28) - 10}px`,
                  fontSize: `${6 + (i % 4) * 3}px`,
                  color: sparkColors[i % sparkColors.length],
                }}>{i % 3 ? '✦' : '•'}</i>
              ))}
            </span>
        <svg className="season-sleigh-art" viewBox="0 0 330 120">
          <defs>
            <linearGradient id="sx-fur" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#a06c48" /><stop offset="1" stopColor="#6b4128" />
            </linearGradient>
            <linearGradient id="sx-red" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#e8404f" /><stop offset="1" stopColor="#a3172a" />
            </linearGradient>
            <linearGradient id="sx-coat" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#e63a4b" /><stop offset="1" stopColor="#b01f30" />
            </linearGradient>
            <radialGradient id="sx-nose" cx="0.35" cy="0.35" r="0.7">
              <stop offset="0" stopColor="#ffb3b3" /><stop offset="0.45" stopColor="#ff2d3f" /><stop offset="1" stopColor="#b0001a" />
            </radialGradient>
          </defs>

          {/* tiros y riendas */}
          <g fill="none" strokeLinecap="round">
            <path d="M50 64 C70 66 90 62 111 57" stroke="#7a4a2a" strokeWidth="1.4" />
            <path d="M128 68 C150 72 170 77 190 82" stroke="#7a4a2a" strokeWidth="1.4" />
            <path d="M233 70 C190 70 140 58 110 51" stroke="#5a2e1e" strokeWidth="0.9" />
            <path d="M233 70 C180 68 90 52 30 45" stroke="#5a2e1e" strokeWidth="0.9" />
          </g>

          <Deer x={6} y={34} nose delay={0} />
          <Deer x={84} y={38} delay={0.16} />

          {/* patín con voluta delante y soportes */}
          <g stroke="#d6a740" strokeLinecap="round" fill="none">
            <path d="M318 104 H200 C186 104 180 96 182 88 C184 82 192 82 193 88 C194 92 190 94 188 91" strokeWidth="3.4" />
            <path d="M214 96 V104 M300 96 V104" strokeWidth="3" />
          </g>

          {/* respaldo, saco y regalos (detrás de Santa) */}
          <path d="M292 74 C292 60 300 54 310 54 C317 54 320 60 320 68 V74 Z" fill="#9e1626" />
          <path d="M292 74 C292 60 300 54 310 54 C317 54 320 60 320 68" stroke="#f0c24b" strokeWidth="1.6" fill="none" />
          <path d="M276 74 C270 58 278 44 292 44 C306 44 313 58 307 74 Z" fill="#6e4227" />
          <path d="M281 52 C286 50 291 50 296 52" stroke="#c9a26b" strokeWidth="1.6" fill="none" />
          <g>
            <rect x="279" y="33" width="13" height="13" rx="1.2" fill="#e8649a" />
            <path d="M285.5 33v13M279 39.5h13" stroke="#f0c24b" strokeWidth="2" />
            <rect x="293" y="28" width="11" height="16" rx="1.2" fill="#3b82f6" />
            <path d="M298.5 28v16M293 35h11" stroke="#fff" strokeWidth="1.8" />
            <path d="M298.5 28c-2.5-4-6-3.5-5-1.5s3 1.5 5 1.5c2 0 4-.5 5-1.5s-2.5-2.5-5 1.5z" fill="#fff" />
          </g>

          {/* caja del trineo */}
          <path d="M198 96 C190 86 191 70 204 66 C212 64 217 70 220 74 L300 74 C311 74 318 81 318 90 V96 Z" fill="url(#sx-red)" />
          <g stroke="#f0c24b" fill="none" strokeLinecap="round">
            <path d="M220 74 H302 C311 74 318 81 318 90" strokeWidth="2.2" />
            <path d="M204 70 C198 74 198 84 206 86 C212 87 213 80 208 79" strokeWidth="2" />
            <path d="M240 86 C246 80 256 80 262 86 C268 92 278 92 284 86" strokeWidth="1.6" />
          </g>
          <circle cx="262" cy="86" r="1.6" fill="#f0c24b" />

          {/* Santa */}
          <path d="M234 74 C234 58 243 50 255 50 C267 50 276 58 276 74 Z" fill="url(#sx-coat)" />
          <path d="M255 52 V71" stroke="#fff" strokeWidth="2.4" />
          <path d="M235 66 H275" stroke="#1b120c" strokeWidth="3.4" />
          <rect x="251" y="63.8" width="8" height="4.6" rx="0.8" fill="none" stroke="#f0c24b" strokeWidth="1.4" />
          <rect x="232" y="71" width="46" height="5" rx="2.5" fill="#fff" />
          {/* brazo con las riendas, hacia delante */}
          <path d="M250 62 L236 70" stroke="#c62a3b" strokeWidth="4.6" strokeLinecap="round" />
          <circle cx="234" cy="70.5" r="2.9" fill="#fff" />
          {/* cara, barba y gorro */}
          <circle cx="255" cy="42" r="8" fill="#f6d5bf" />
          <circle cx="250" cy="45" r="2" fill="#f2a1a8" opacity="0.7" />
          <circle cx="260" cy="45" r="2" fill="#f2a1a8" opacity="0.7" />
          <path d="M250.5 40.5 q1.5 -1.5 3 0 M256.5 40.5 q1.5 -1.5 3 0" stroke="#1b120c" strokeWidth="1" fill="none" strokeLinecap="round" />
          <path d="M245 43 C245 56 250 62 255 62 C260 62 265 56 265 43 C262 47 248 47 245 43 Z" fill="#fff" />
          <path d="M249 53 q6 3 12 0" stroke="#e7ddd2" strokeWidth="1" fill="none" />
          <circle cx="255" cy="43.5" r="1.8" fill="#e88d7a" />
          <path d="M249 47 C251 45 254 45 255 46.5 C256 45 259 45 261 47 C259 49 256 48.5 255 47.5 C254 48.5 251 49 249 47 Z" fill="#f3efe9" />
          <path d="M247 33 C248 22 256 17 265 19 C272 21 277 28 279 34 L266 33 Z" fill="url(#sx-coat)" />
          <rect x="245" y="31.5" width="21" height="5" rx="2.5" fill="#fff" />
          <circle className="season-pompom" cx="280" cy="34" r="3.6" fill="#fff" />
          {/* brazo que saluda */}
          <g className="season-wave-arm">
            <path d="M246 57 L238 45" stroke="#c62a3b" strokeWidth="5" strokeLinecap="round" />
            <circle cx="238" cy="45" r="2.8" fill="#fff" />
            <circle cx="236.6" cy="41.6" r="3.1" fill="#fff" />
          </g>
        </svg>
            {/* punto del saco desde donde caen los regalos */}
            <span ref={sackRef} className="season-sack-mark" />
          </div>
        </div>
      </div>
      {gifts.map(g => (
        <ParachuteGift key={g.id} gift={g} onDone={id => setGifts(list => list.filter(x => x.id !== id))} />
      ))}
    </>
  );
}

/** Santa que se asoma por la esquina de abajo, saluda con "¡Jo, jo, jo!"
 *  y se vuelve a esconder. Decorativo: no intercepta clics. */
export function PeekingSanta() {
  if (reducedMotion()) return null;
  return (
    <div className="season-peek" aria-hidden="true">
      <span className="season-peek-bubble">¡Jo, jo, jo!</span>
      <svg viewBox="0 0 100 100">
        {/* mano saludando */}
        <g className="season-peek-hand">
          <path d="M84 88l6-22" stroke="#c62a3b" strokeWidth="9" strokeLinecap="round" />
          <circle cx="91" cy="62" r="7" fill="#fdf8f4" />
        </g>
        {/* gorro */}
        <path d="M22 44c0-22 14-34 30-34 14 0 22 8 26 18l-8 16z" fill="#d6283b" />
        <path d="M70 26c8-2 14 2 16 10" stroke="#d6283b" strokeWidth="9" strokeLinecap="round" fill="none" />
        <circle className="season-peek-pompom" cx="87" cy="38" r="6" fill="#fdf8f4" />
        {/* cara */}
        <circle cx="50" cy="56" r="20" fill="#f3d9c0" />
        <rect x="18" y="38" width="64" height="11" rx="5.5" fill="#fdf8f4" />
        <circle className="season-peek-eye" cx="43" cy="56" r="2.4" fill="#2a1f1a" />
        <circle className="season-peek-eye" cx="57" cy="56" r="2.4" fill="#2a1f1a" />
        <circle cx="37" cy="63" r="3.6" fill="#f2a1a8" opacity="0.7" />
        <circle cx="63" cy="63" r="3.6" fill="#f2a1a8" opacity="0.7" />
        <circle cx="50" cy="62" r="3.4" fill="#e88d7a" />
        {/* barba */}
        <path d="M28 64c2 20 12 32 22 32s20-12 22-32c-6 5-12 6-22 6s-16-1-22-6z" fill="#fdf8f4" />
        <path d="M41 70c3 3 15 3 18 0" stroke="#e7ddd2" strokeWidth="2" fill="none" strokeLinecap="round" />
      </svg>
    </div>
  );
}

/** Banco de nieve que remata una sección por abajo. */
export function SnowBank({ className = '' }) {
  return (
    <svg viewBox="0 0 1440 70" preserveAspectRatio="none" aria-hidden="true"
      className={`pointer-events-none absolute inset-x-0 bottom-0 w-full h-[42px] sm:h-[60px] ${className}`}>
      <path d="M0 70V34c120-18 210 10 330 8s170-26 300-22 190 30 320 26 250-28 370-16 120 10 120 10v30z" fill="#ffffff" opacity="0.92" />
      <path d="M0 70V50c150-10 250 8 400 6s230-18 380-14 230 20 380 12 280-14 280-14v30z" fill="#eaf2ff" opacity="0.85" />
    </svg>
  );
}

/** Bolas colgando del borde superior de una sección (contenedor relative). */
export function Baubles({ lefts = [8, 18, 86, 94], className = '' }) {
  const colors = ['#c62a3b', '#1d7140', '#d8a32b', '#3b6fd4'];
  return (
    <div className={`season-baubles ${className}`} aria-hidden="true">
      {lefts.map((l, i) => (
        <i key={i} style={{ left: `${l}%`, height: `${26 + (i % 3) * 16}px`, animationDelay: `${(i % 4) * 0.5}s` }}>
          <b style={{ background: colors[i % colors.length] }} />
        </i>
      ))}
    </div>
  );
}

/** Capita de nieve posada en el borde superior de una foto. */
export function SnowCap({ className = '' }) {
  return (
    <svg viewBox="0 0 200 18" preserveAspectRatio="none" aria-hidden="true"
      className={`season-snowcap ${className}`}>
      <path d="M0 6 Q5 13 10 7 Q15 15 20 6 Q25 11 30 8 Q35 16 40 6 Q45 12 50 7 Q55 14 60 6 Q65 10 70 8 Q75 15 80 7 Q85 13 90 6 Q95 11 100 8 Q105 16 110 6 Q115 12 120 7 Q125 14 130 7 Q135 11 140 6 Q145 15 150 8 Q155 13 160 6 Q165 12 170 7 Q175 16 180 8 Q185 11 190 6 Q195 14 200 7 L200 0 L0 0 Z" fill="#fff" />
      <circle cx="46" cy="15" r="2.2" fill="#fff" />
      <circle cx="128" cy="16" r="2.6" fill="#fff" />
    </svg>
  );
}

/** Nieve + guirnalda para las páginas internas (servicios, productos, galería).
 *  El contenedor de la cabecera pegajosa debe ser relative. */
export function SeasonHeaderDecor({ season, lights = 12, snow = 14 }) {
  if (!season) return null;
  return (
    <>
      {season.decor === 'snow' && <Snow count={snow} />}
      <Lights count={lights} />
    </>
  );
}
