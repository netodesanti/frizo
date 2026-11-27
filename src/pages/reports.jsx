// Reportes: story-style recaps (Spotify Wrapped-like) for the founders, one per
// month and one since the first order. The numbers come from lib/report.js; this
// file is the look and the motion. Cards run their animations imperatively on
// mount (they remount each time they're shown), which keeps the choreography
// close to the HTML mockups they were designed in.
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import '@fontsource/bowlby-one/latin-400.css';
import '@fontsource/barlow-condensed/latin-800.css';
import '@fontsource/barlow-condensed/latin-ext-800.css';
import '@fontsource/permanent-marker/latin-400.css';
import '@fontsource-variable/fraunces/wght.css';
import './reports.css';
import { useStore } from '@/lib/store';
import { myPartnerId } from '@/lib/data';
import { money } from '@/lib/format';
import { navigate, goBack } from '@/lib/nav';
import { Screen } from '@/components/kit';
import { monthReport, allTimeReport, placeReport, reportMonths, monthKey, shiftMonth, orderMonth } from '@/lib/report';

const A = '/reports';
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const monthName = (key) => { const [y, m] = key.split('-').map(Number); return cap(new Date(y, m - 1, 1).toLocaleDateString('es', { month: 'long' })); };
const whole = (n) => money(Math.round(n));
const short = (n) => {
  const a = Math.abs(n), sign = n < 0 ? '-' : '';
  if (a >= 1e6) return `${sign}₡${(a / 1e6).toFixed(2).replace(/\.?0+$/, '')}M`;
  if (a >= 1e3) return `${sign}₡${Math.round(a / 1e3)}K`;
  return whole(n);
};
const shortFlavor = (name) => { const w = name.split(' '); return w[0].toLowerCase() === 'batido' && w.length > 1 ? w.slice(1).join(' ') : w[0]; };
const seenKey = (key) => `frizo:report-seen:${key}`;

// ─── shared motion helpers ──────────────────────────────────────────────────
const Fx = createContext({ burst: () => {} });
const $ = (root, s) => root.querySelector(s);
const $$ = (root, s) => [...root.querySelectorAll(s)];

// Runs `fn(root, later)` when the card mounts; `later` timers die with the card.
function useFx(fn) {
  const ref = useRef(null);
  const fx = useContext(Fx);
  useEffect(() => {
    const timers = [];
    const later = (f, ms) => timers.push(setTimeout(f, ms));
    fn(ref.current, later, fx);
    return () => timers.forEach(clearTimeout);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return ref;
}

const shake = (el, px = 5) => el.animate([{ transform: `translate(-${px}px,${px - 1}px)` }, { transform: `translate(${px - 1}px,-${px - 2}px)` }, { transform: 'none' }], { duration: 230 });

// Rolls each digit into place. Columns take their final digit's width, so the
// number reads as one word, and the whole thing shrinks to fit its card.
function odometer(el, text, delay = 0) {
  el.style.fontSize = ''; el.innerHTML = '';
  const o = document.createElement('span'); o.className = 'odo'; el.appendChild(o);
  const fs = parseFloat(getComputedStyle(el).fontSize);
  const widthOf = (ch) => { const t = document.createElement('span'); t.textContent = ch; t.style.cssText = 'position:absolute;visibility:hidden;white-space:pre'; el.appendChild(t); const w = t.getBoundingClientRect().width; t.remove(); return w / fs; };
  [...text].forEach((ch, i) => {
    if (!/\d/.test(ch)) { const s = document.createElement('span'); s.textContent = ch; o.appendChild(s); return; }
    const col = document.createElement('span'); col.className = 'col'; col.style.width = `${widthOf(ch)}em`;
    const strip = document.createElement('span'); strip.className = 'strip';
    for (let k = 0; k < 30; k++) { const d = document.createElement('span'); d.textContent = k % 10; strip.appendChild(d); }
    col.appendChild(strip); o.appendChild(col);
    strip.style.transition = `transform ${1.2 + i * 0.12}s cubic-bezier(.15,.85,.2,1) ${delay}ms`;
    requestAnimationFrame(() => requestAnimationFrame(() => { strip.style.transform = `translateY(-${20 + Number(ch)}em)`; }));
  });
  fitWidth(el, o);
}

// Shrinks `el`'s font until `inner` (default: el) fits the card's content width.
function fitWidth(el, inner = el, min = 12) {
  const card = el.closest('.rp-card');
  if (!card) return;
  const cs = getComputedStyle(card);
  const avail = card.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 4;
  const fs = parseFloat(getComputedStyle(el).fontSize), w = inner.getBoundingClientRect().width;
  if (w > avail) el.style.fontSize = `${Math.max(min, Math.floor((fs * avail) / w))}px`;
}

// A row of words scrolling forever at a slow, steady speed.
function Marquee({ text, size, opacity = 1, rev, speed = 26 }) {
  const ref = useRef(null);
  useEffect(() => {
    const t = ref.current;
    const set = () => { t.style.animationDuration = `${t.scrollWidth / 2 / speed}s`; };
    set(); document.fonts?.ready.then(set);
  }, [text, speed]);
  const half = Array.from({ length: 4 }, (_, i) => <span key={i}>{text}</span>);
  return (
    <div className={`mq${rev ? ' rev' : ''}`} style={{ fontSize: size, opacity }}>
      <div ref={ref} className="trk">{half}{half.map((s, i) => <span key={`b${i}`}>{text}</span>)}</div>
    </div>
  );
}

const AST = (
  <svg viewBox="-50 -50 100 100">{[0, 45, 90, 135].map(a => <rect key={a} x="-9" y="-50" width="18" height="100" rx="9" fill="currentColor" transform={`rotate(${a})`} />)}</svg>
);
const starPoints = (n, R, r) => Array.from({ length: n * 2 }, (_, i) => { const a = (Math.PI * i) / n, rr = i % 2 ? r : R; return `${(Math.cos(a) * rr).toFixed(1)},${(Math.sin(a) * rr).toFixed(1)}`; }).join(' ');
const Starburst = ({ className = '' }) => (
  <div className={`starb ${className}`}><svg viewBox="-50 -50 100 100"><polygon points={starPoints(14, 50, 34)} fill="currentColor" /></svg></div>
);

// Burst lines behind the flavor of the month. Seeded, so it looks the same each time.
const BOOM = (() => {
  let s = 42; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const paths = [];
  for (let i = 0; i < 80; i++) {
    const a = rnd() * Math.PI * 2, r0 = 70 + rnd() * 50, len = 30 + rnd() * 150;
    const p = (r) => `${(Math.cos(a) * r).toFixed(1)},${(Math.sin(a) * r).toFixed(1)}`;
    if (rnd() < 0.35) { const mid = r0 + len * (0.3 + rnd() * 0.3); paths.push(`M${p(r0)}L${p(mid)}M${p(mid + 10)}L${p(r0 + len)}`); }
    else paths.push(`M${p(r0)}L${p(r0 + len)}`);
    if (rnd() < 0.2) paths.push(`M${p(r0 + len + 12)}L${p(r0 + len + 16)}`);
  }
  return paths;
})();

// Mixes a hex color toward white.
const lighten = (hex, t) => {
  const n = parseInt(hex.replace('#', ''), 16), c = [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.round(v + (255 - v) * t));
  return `rgb(${c.join(',')})`;
};

// Color-graded, tightly cropped bag shots made for the reports. Other flavors use
// their product photo from Productos, or their emoji when there's none.
const GRADED_BAGS = { verde: 'bag-verde', antioxidante: 'bag-antiox', boost: 'bag-boost' };
function Bag({ flavor, className = '', style }) {
  const src = GRADED_BAGS[flavor?.id] ? `${A}/${GRADED_BAGS[flavor.id]}.webp` : flavor?.image;
  if (src) return <img src={src} alt="" className={`bagimg ${className}`} style={style} />;
  return <div className={`noimg ${className}`} style={style}>{flavor?.emoji || '🥤'}</div>;
}

// ─── monthly cards ──────────────────────────────────────────────────────────
// Rows of `name` scrolling over two still center lines, then rows of `tail`.
function MonthIntro({ name, center = ['TU MES', 'EN FRIZO'], tail = 'FRIZO' }) {
  const M = name.toUpperCase();
  const rows = [[M, 170, 0.3], [M, 120, 0.5], [M, 86, 0.75], [center[0], 68, 1, true], [center[1], 68, 1, true], [tail, 86, 0.75], [tail, 120, 0.5], [tail, 170, 0.3]];
  const ref = useFx((root) => {
    $$(root, '.row.c span').forEach(s => fitWidth(s, s, 30));
    const els = $$(root, '.row'), mid = (els.length - 1) / 2;
    els.forEach((el, i) => {
      const d = Math.abs(i - mid);
      if (el.classList.contains('c')) el.firstChild.animate([{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'none' }], { duration: 500, delay: 150 + (i - mid + 0.5) * 120, easing: 'cubic-bezier(.3,1.5,.5,1)', fill: 'both' });
      else el.animate([{ transform: `translateX(${i % 2 ? '100%' : '-100%'})` }, { transform: 'none' }], { duration: 800, delay: 200 + d * 130, easing: 'cubic-bezier(.2,.9,.2,1)', fill: 'both' });
    });
  });
  return (
    <section ref={ref} className="rp-card c-echo">
      <div className="echo">
        {rows.map(([t, s, o, c], i) => c
          ? <div key={i} className="row c" style={{ fontSize: s }}><span>{t}</span></div>
          : <div key={i} className="row"><Marquee text={t} size={s} opacity={o} rev={i % 2} speed={30} /></div>)}
      </div>
    </section>
  );
}

function BagsVideo({ bags, deltaPct, prevName, name }) {
  const lines = ['Bolsas.', 'Frías.', 'Ricas.', 'Vendidas.'];
  const ref = useFx((root, later) => {
    odometer($(root, '.odoN'), bags.toLocaleString('en-US'), 150);
    $$(root, '.sl').forEach((s, i) => later(() => {
      s.style.animation = 'rp-slam .45s cubic-bezier(.2,1.4,.4,1) both';
      if (i) later(() => shake($(root, '.slams'), 5), 180);
    }, 100 + i * 520));
    const d = $(root, '.delta');
    if (d) later(() => { d.style.animation = 'rp-inUp .5s both'; }, 100 + (lines.length + 1) * 520 + 200);
  });
  return (
    <section ref={ref} className="rp-card c-video">
      <video src={`${A}/blending-pink.mp4`} autoPlay muted loop playsInline preload="auto" />
      <div className="tint" />
      {/* Centered on the whole screen; the pill hangs below without moving the center. */}
      <div className="center">
        <div className="slams bc">
          <span className="sl n"><span className="odoN" /></span>
          {lines.map(l => <span key={l} className="sl">{l}</span>)}
          {deltaPct != null && <div className="deltawrap"><span className="delta">{deltaPct >= 0 ? '▲' : '▼'} {Math.abs(deltaPct)}% {deltaPct >= 0 ? 'más' : 'menos'} que {prevName.toLowerCase()}</span></div>}
        </div>
      </div>
      <div className="foot">Frizo <i>{name}</i></div>
    </section>
  );
}

function FlavorBang({ flavor, bags, share, head = ['EL SABOR', 'DEL MES', 'FUE'], shareOf = 'del mes' }) {
  const color = flavor?.color || '#e03fb0';
  const ref = useFx((root, later) => {
    const mk = $(root, '.marker');
    fitWidth(mk, mk, 28);
    const img = $(root, '.bagbox > *');
    later(() => { img.style.animation = 'rp-dropBag .8s cubic-bezier(.3,1.2,.5,1) both, rp-floaty 3s .8s ease-in-out infinite'; }, 500);
    later(() => { $(root, '.boom').style.animation = 'rp-popIn .5s cubic-bezier(.3,1.6,.5,1) both'; shake(root, 6); }, 1050);
    later(() => { mk.style.animation = 'rp-slam .5s cubic-bezier(.2,1.4,.4,1) both'; }, 1500);
  });
  return (
    <section ref={ref} className="rp-card c-bang" style={{ background: color }}>
      <div className="boom"><div className="boomwrap">
        <svg viewBox="-260 -260 520 520"><g stroke={lighten(color.startsWith('#') ? color : '#e03fb0', 0.45)} strokeWidth="4.5" strokeLinecap="round" fill="none">{BOOM.map((d, i) => <path key={i} d={d} />)}</g></svg>
      </div></div>
      <div className="bagbox"><Bag flavor={flavor} /></div>
      <div className="head bowl in" style={{ animationDelay: '.2s' }}>{head.map((l, i) => <div key={i}>{l}</div>)}</div>
      <div><span className="marker" style={{ fontSize: 76 }}>¡{shortFlavor(flavor?.name || 'Frizo')}!</span></div>
      <div className="stat bc"><span>{bags} bolsas</span><span>{share}% {shareOf}</span></div>
    </section>
  );
}

// Blue bar chart with the best bar lit: weeks of a month, or months of a freezer.
function BarsCard({ eyebrow, title, when, bars, best, caption }) {
  const max = Math.max(...bars.map(w => w.bags), 1);
  const ref = useFx((root) => {
    $$(root, '.colm b').forEach((b, i) => { b.style.transitionDelay = `${700 + i * 120}ms`; requestAnimationFrame(() => requestAnimationFrame(() => { b.style.transform = 'scaleY(1)'; })); });
    odometer($(root, '.odoWeek'), best.bags.toLocaleString('en-US'), 350);
  });
  return (
    <section ref={ref} className="rp-card c-week">
      <div className="eyebrow in" style={{ opacity: 0.8 }}>{eyebrow}</div>
      <div className="head bc in" style={{ animationDelay: '.15s' }}>{title[0]}<br />{title[1]}</div>
      <div className="sold in" style={{ animationDelay: '.3s' }}><span className="n bc"><span className="odoWeek" /></span> bolsas vendidas<br />{when} 🔥</div>
      <div className="chart">
        {bars.map(w => (
          <div key={w.key} className={`colm${w === best ? ' best' : ''}`}>
            <em>{w.bags}</em><b style={{ height: `${Math.max(4, (w.bags / max) * 78)}%` }} /><span>{w.label}</span>
          </div>
        ))}
      </div>
      <div className="caption in" style={{ animationDelay: '1.4s' }}>{caption}</div>
    </section>
  );
}

function BestWeek({ weeks, best, monthShort }) {
  const bars = weeks.map(w => ({ ...w, key: w.from, label: `${w.from}–${w.to}` }));
  return <BarsCard eyebrow={`${best.from} – ${best.to} de ${monthShort}`} title={['Semana', 'estrella']} when="esa semana"
    bars={bars} best={bars[weeks.indexOf(best)]} caption="Bolsas vendidas por semana" />;
}

// The orange is cut into rows; a text row becomes a band of exactly that slice's
// size that moves and tilts with it.
const OW = 340;
const SLICES = [
  { a: 0, b: 160, dx: 0, dy: -14, r: 0 },
  { a: 160, b: 208, dx: -12, dy: -2, r: -2.2, text: 0 },
  { a: 208, b: 232, dx: 10, dy: 10, r: 1.2 },
  { a: 232, b: 280, dx: -8, dy: 22, r: 2, text: 1 },
  { a: 280, b: 340, dx: 6, dy: 34, r: -1.2 },
];
const sliceT = (s) => `translate(${s.dx}px, ${s.dy}px) rotate(${s.r}deg)`;

function PlaceOrange({ place, eyebrow = 'Punto de venta del mes' }) {
  const texts = [`${place.name.toUpperCase()} COMPRÓ`, `${place.bags} BOLSAS`];
  const ref = useFx((root, later) => {
    // Grow the 340px orange to fill its space; the bands may run a little past the edges.
    const wrap = $(root, '.orbwrap');
    const s = Math.min(wrap.clientWidth / 264, wrap.clientHeight / 392, 1.6);
    $(root, '.scaler').style.transform = `scale(${Math.max(0.8, s)})`;
    const sl = $$(root, '.orb .sl'), bands = $$(root, '.band');
    // offsetWidth ignores the scale above, so this compares in the band's own 340px space.
    bands.forEach(b => { const w = b.firstChild.offsetWidth; if (w > 246) b.style.fontSize = `${Math.max(12, Math.floor((20 * 246) / w))}px`; });
    $(root, '.orb').animate([{ transform: 'scale(.4) rotate(-30deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 700, easing: 'cubic-bezier(.3,1.4,.5,1)', fill: 'both' });
    later(() => sl.forEach((el, i) => { el.style.transform = sliceT(SLICES[i]); }), 900);
    let k = 0;
    SLICES.forEach((s, i) => {
      if (s.text == null) return;
      const band = bands[s.text], T = sliceT(s);
      later(() => {
        band.style.transform = T;
        band.animate([{ opacity: 0, transform: `${T} scale(1.35)` }, { opacity: 1, transform: T }], { duration: 420, easing: 'cubic-bezier(.2,1.3,.4,1)', fill: 'forwards' });
        sl[i].style.transition = 'opacity .2s'; sl[i].style.opacity = 0;
        later(() => shake(root, 4), 280);
      }, 1700 + k++ * 450);
    });
  });
  return (
    <section ref={ref} className="rp-card c-orange">
      <div className="eyebrow in" style={{ opacity: 0.7, alignSelf: 'flex-start' }}>{eyebrow}</div>
      <div className="orbwrap"><div className="scaler"><div className="orb">
        {SLICES.map(s => (
          <div key={s.a} className="sl" style={{ clipPath: `inset(${s.a}px 0 ${OW - s.b}px 0)`, transformOrigin: `50% ${(s.a + s.b) / 2}px` }}>
            <img src={`${A}/orange.png`} alt="" />
          </div>
        ))}
        {SLICES.filter(s => s.text != null).map(s => (
          <div key={s.a} className="band" style={{ top: s.a, height: s.b - s.a, left: 44, width: 262 }}><span>{texts[s.text]}</span></div>
        ))}
      </div></div></div>
      <div className="below bc in" style={{ animationDelay: '2.4s' }}>
        {whole(place.paid)} cobrados
        <small>{place.owed > 0 ? `${whole(place.owed)} por cobrar` : 'Todo cobrado ✓'}</small>
      </div>
    </section>
  );
}

function MoneyGreen({ paid, spent, profit, record, name }) {
  const ref = useFx((root, later, { burst }) => {
    odometer($(root, '.odoK'), whole(paid), 250);
    $$(root, '.chip').forEach((ch, i) => later(() => { ch.style.animation = 'rp-inUp .5s cubic-bezier(.2,1.2,.4,1) both'; }, 1900 + i * 180));
    const s = $(root, '.stampbox');
    if (s) later(() => { s.style.animation = 'rp-stamp .6s cubic-bezier(.3,1.4,.5,1) both'; }, 2700);
    if (record) later(burst, 2800);
  });
  return (
    <section ref={ref} className="rp-card c-green">
      <img className="photo" src={`${A}/greenbubbles.jpg`} alt="" />
      <div className="shade" />
      <div className="eyebrow in lift">Plata cobrada en {name.toLowerCase()}</div>
      <div className="kbig bc lift"><span className="odoK" /></div>
      <div className="ksub bc in lift" style={{ animationDelay: '1.2s' }}>Cobrados.</div>
      {record && <div className="stampbox">MEJOR MES</div>}
      <div className="chips lift">
        <div className="chip"><small>Ganancia</small><b>{whole(profit)}</b></div>
        <div className="chip"><small>Gastos</small><b>{whole(spent)}</b></div>
      </div>
    </section>
  );
}

const STAMP_SPOTS = [
  { x: 18, y: '31%', s: 182, r: -10, bg: '#f3ead2', fg: '#a3082c' },
  { x: 160, y: '48%', s: 170, r: 9, bg: '#c6f24e', fg: '#194b14' },
  { x: 30, y: '67%', s: 164, r: -5, bg: '#14170f', fg: '#f3ead2' },
];

function Stamps({ badges }) {
  const ref = useFx((root, later, { burst }) => {
    $$(root, '.stamp').forEach((s, i) => {
      const r = STAMP_SPOTS[i].r;
      later(() => {
        s.animate([{ opacity: 0, transform: `scale(2.3) rotate(${r - 30}deg)` }, { opacity: 1, transform: `scale(.93) rotate(${r}deg)`, offset: 0.7 }, { opacity: 1, transform: `scale(1) rotate(${r}deg)` }], { duration: 520, easing: 'cubic-bezier(.2,1,.4,1)', fill: 'forwards' });
        later(() => shake(root, 6), 360);
      }, 700 + i * 560);
    });
    later(burst, 700 + badges.length * 560);
  });
  return (
    <section ref={ref} className="rp-card c-stamps">
      <img className="photo" src={`${A}/redbubbles.jpg`} alt="" />
      <div className="tint" />
      <div className="head bowl in lift">Se lo<br />ganaron:</div>
      {badges.map((b, i) => {
        const p = STAMP_SPOTS[i], long = b.big.length > 2;
        return (
          <div key={b.id} className="stamp" style={{ left: p.x, top: p.y, width: p.s, height: p.s }}>
            <svg viewBox="0 0 200 200">
              <defs><path id={`ring-${b.id}`} d="M100,100 m-79,0 a79,79 0 1,1 158,0 a79,79 0 1,1 -158,0" /></defs>
              <circle cx="100" cy="100" r="98" fill={p.bg} />
              <circle cx="100" cy="100" r="62" fill="none" stroke={p.fg} strokeWidth="2.5" />
              <g className="rot"><text fontFamily="Barlow Condensed" fontWeight="800" fontSize="21" fill={p.fg}><textPath href={`#ring-${b.id}`} textLength="492" lengthAdjust="spacing">{b.ring.repeat(Math.max(1, Math.round(52 / b.ring.length)))}</textPath></text></g>
              <text x="100" y={long ? 112 : 116} textAnchor="middle" fontFamily="Bowlby One" fontSize={b.big.length > 3 ? 34 : long ? 44 : 56} fill={p.fg}>{b.big}</text>
              <text x="100" y="140" textAnchor="middle" fontFamily="Barlow Condensed" fontWeight="800" fontSize="15" letterSpacing="1.5" fill={p.fg}>{b.sub}</text>
            </svg>
          </div>
        );
      })}
    </section>
  );
}

function MonthSummary({ bags, profit, badges, fan, onRestart, onClose, head = ['¡QUÉ', 'MES,', 'SOCIOS!'], facts }) {
  const shown = facts || [[bags.toLocaleString('en-US'), 'bolsas'], [short(profit), 'ganancia'], [badges, `insignia${badges === 1 ? '' : 's'}`]];
  const ref = useFx((root, later) => {
    $$(root, '.head span').forEach(s => fitWidth(s, s.firstChild, 30));
    $$(root, '.head span').forEach((s, i) => later(() => { s.style.animation = 'rp-slam .45s cubic-bezier(.2,1.4,.4,1) both'; }, 150 + i * 330));
    $$(root, '.fan > *').forEach((im, i) => later(() => { im.style.animation = 'rp-fanIn .7s cubic-bezier(.2,1.2,.4,1) both'; }, 1300 + i * 160));
  });
  const spots = [{ left: '3%', transform: 'rotate(-16deg)' }, { right: '3%', transform: 'rotate(16deg)' }, { left: '27%', bottom: '4cqw' }];
  return (
    <section ref={ref} className="rp-card c-msum">
      <div className="head bowl">{head.map((l, i) => <span key={i}><em>{l}</em></span>)}</div>
      <div className="facts in" style={{ animationDelay: '1.1s' }}>
        {shown.map(([v, k]) => <div key={k}><b>{v}</b><small>{k}</small></div>)}
      </div>
      <div className="fan">{fan.slice(0, 3).map((f, i) => <Bag key={f.id} flavor={f} style={spots[i]} />)}</div>
      <div className="btns"><button type="button" className="btn-a" onClick={onRestart}>↺ Otra vez</button><button type="button" className="btn-b" onClick={onClose}>Listo</button></div>
    </section>
  );
}

function EmptyMonth({ name, onClose }) {
  return (
    <section className="rp-card c-empty">
      <img className="photo" src={`${A}/strawberry.jpg`} alt="" />
      <div className="tint" style={{ background: '#b8325c', mixBlendMode: 'multiply', opacity: 0.55 }} />
      <div className="lift" style={{ color: 'var(--rp-cream)' }}>
        <div className="serif in">{name} todavía<br />está arrancando</div>
        <p className="in" style={{ marginTop: 16, fontWeight: 700, animationDelay: '.3s' }}>Cuando entren las primeras ventas, acá va a estar su reporte.</p>
      </div>
      <div className="btns" style={{ position: 'absolute', left: 26, right: 26, bottom: 'calc(env(safe-area-inset-bottom) + 30px)' }}><button type="button" className="btn-b" onClick={onClose}>Volver</button></div>
    </section>
  );
}

// ─── all-time cards ─────────────────────────────────────────────────────────
function AllIntro({ since, peek }) {
  const ref = useFx((root, later) => {
    const path = $(root, '.sw'), L = path.getTotalLength(), seg = L * 0.32;
    path.style.strokeDasharray = `${seg} ${L}`;
    path.animate([{ strokeDashoffset: seg }, { strokeDashoffset: -L }], { duration: 2000, delay: 250, easing: 'cubic-bezier(.45,0,.25,1)', fill: 'both' });
    const w = (k) => $(root, `[data-k="${k}"]`);
    $$(root, '.lines .w').forEach((x, i) => { x.classList.add('in'); x.style.animationDelay = `${i * 90}ms`; });
    later(() => { w('a').style.color = 'var(--rp-pink)'; }, 700);
    later(() => { w('b').style.fontWeight = 200; w('b').style.fontStyle = 'italic'; w('c').style.fontWeight = 200; }, 1050);
    later(() => { w('a').style.color = ''; w('d').style.color = 'var(--rp-pink)'; }, 1300);
    later(() => { w('e').style.fontWeight = 200; }, 1500);
    later(() => { w('d').style.color = ''; w('e').style.fontWeight = 800; w('e').style.color = 'var(--rp-pink)'; w('b').style.fontStyle = 'normal'; }, 2300);
    $$(root, '.peek').forEach((p, i) => later(() => { p.style.animation = 'rp-fanIn .7s cubic-bezier(.2,1.3,.4,1) both'; }, 2600 + i * 150));
  });
  const spots = [{ left: '-5%', transform: 'rotate(-16deg)' }, { left: '50%', marginLeft: '-21cqw', bottom: '-10cqw' }, { right: '-5%', transform: 'rotate(16deg)' }];
  return (
    <section ref={ref} className="rp-card c-swoosh">
      <svg className="swoosh" viewBox="0 0 360 740" preserveAspectRatio="none"><path className="sw" d="M -60 420 C 60 520, 250 470, 260 300 C 270 150, 130 120, 150 260 C 170 420, 320 560, 440 470" fill="none" stroke="#2fbf4f" strokeWidth="54" strokeLinecap="round" /></svg>
      <div className="lines bric">
        <div><span className="w" data-k="a">Frizo</span></div>
        <div><span className="w" data-k="b">desde</span> <span className="w" data-k="c">el</span></div>
        <div><span className="w" data-k="d">día</span> <span className="w" data-k="e">uno.</span></div>
      </div>
      {peek.slice(0, 3).map((f, i) => <Bag key={f.id} flavor={f} className="peek" style={spots[i]} />)}
      <div className="sub">{since} → hoy</div>
    </section>
  );
}

function FirstOrder({ customer, date, days }) {
  const words = ['Su', 'primer', 'pedido', 'fue', 'para', ...customer.split(' ').map(t => ({ t, keep: true })), 'el', ...date.split(' ')];
  const ref = useFx((root, later) => {
    const spans = $$(root, '.story .w');
    spans.forEach((s, i) => { s.style.animationDelay = `${i * 110}ms`; });
    later(() => spans.forEach((s, i) => { s.style.transform = `translate(${(Math.sin(i * 7.1) * 40).toFixed(0)}px, ${(Math.cos(i * 3.3) * 34).toFixed(0)}px)`; s.style.fontWeight = i % 2 ? 200 : 800; }), 2300);
    later(() => spans.forEach(s => {
      if (s.dataset.keep) { s.style.transform = 'scale(1.5)'; s.style.fontWeight = 800; s.style.color = '#e3f0fa'; }
      else s.style.opacity = 0;
    }), 3900);
    later(() => $(root, '.after').classList.remove('hide'), 5000);
  });
  return (
    <section ref={ref} className="rp-card c-story">
      <div className="eyebrow" style={{ opacity: 0.6, position: 'absolute', top: 'calc(env(safe-area-inset-top) + 76px)' }}>Cómo empezó</div>
      <div className="story">
        {words.map((w, i) => {
          const t = typeof w === 'string' ? w : w.t, keep = typeof w !== 'string';
          return <span key={i}><span className="w in" data-keep={keep || undefined}>{t}{i === words.length - 1 ? '.' : ''}</span>{' '}</span>;
        })}
      </div>
      <div className="after hide">{days} días después…</div>
    </section>
  );
}

// The total over an orange slice turning slowly, like a record.
function SpinBags({ bags }) {
  const ref = useFx((root, later) => {
    const b = (n) => $(root, `[data-b="${n}"]`);
    later(() => b(1).classList.remove('hide'), 150);
    odometer($(root, '.odoBags'), bags.toLocaleString('en-US'), 300);
    [2, 3, 4].forEach((n, i) => later(() => b(n).classList.remove('hide'), 900 + i * 250));
    later(() => [1, 3, 4].forEach(n => { b(n).style.opacity = 0; }), 3800);
    $(root, '.slice').animate([{ opacity: 0, transform: 'scale(.6) rotate(-90deg)' }, { opacity: 1, transform: 'scale(1) rotate(0deg)' }], { duration: 900, easing: 'cubic-bezier(.2,.9,.2,1)', fill: 'backwards' });
  });
  return (
    <section ref={ref} className="rp-card c-spin">
      <div className="slicebox"><img className="slice" src={`${A}/orange-slice.webp`} alt="" /></div>
      <div className="ast" style={{ width: 46, height: 46, left: 22, top: '34%' }}>{AST}</div>
      <div className="ast" style={{ width: 120, height: 120, right: -30, bottom: -30 }}>{AST}</div>
      <div className="t"><span className="w hide" data-b="1">Vendieron</span></div>
      <div className="big"><span className="odoBags" /></div>
      <div className="t"><span className="w hide" data-b="2">bolsas</span> <span className="w hide" data-b="3">desde que</span><br /><span className="w hide" data-b="4">empezaron.</span></div>
    </section>
  );
}

function CreamFlavor({ flavor, bags, share, orders }) {
  const ref = useFx((root, later) => {
    const bag = $(root, '.mid > *');
    bag.animate([{ opacity: 0, transform: 'translateY(120px) rotate(-30deg) scale(.6)' }, { opacity: 1, transform: 'translateY(-10px) rotate(-4deg) scale(1.04)', offset: 0.7 }, { opacity: 1, transform: 'rotate(-8deg)' }], { duration: 900, delay: 400, easing: 'cubic-bezier(.3,1.2,.5,1)', fill: 'both' });
    later(() => bag.animate([{ transform: 'translateY(0) rotate(-8deg)' }, { transform: 'translateY(-12px) rotate(-5deg)' }], { duration: 2400, direction: 'alternate', iterations: Infinity, easing: 'ease-in-out' }), 1300);
  });
  return (
    <section ref={ref} className="rp-card c-cream">
      <div className="serif head in">El sabor<br />de la historia</div>
      <div className="mid"><Bag flavor={flavor} /></div>
      <div className="serif name in" style={{ animationDelay: '1.3s' }}>{flavor?.name}</div>
      <div className="stats in" style={{ animationDelay: '1.5s' }}>{bags.toLocaleString('en-US')} bolsas · {share}% de todo · en {orders} pedidos</div>
    </section>
  );
}

function Places({ count, points, locations }) {
  const dots = useMemo(() => {
    if (!points.length) return [];
    const lats = points.map(p => p.lat), lngs = points.map(p => p.lng);
    const [x0, x1, y0, y1] = [Math.min(...lngs), Math.max(...lngs), Math.min(...lats), Math.max(...lats)];
    const sx = (v) => (x1 === x0 ? 50 : 8 + ((v - x0) / (x1 - x0)) * 84), sy = (v) => (y1 === y0 ? 50 : 8 + ((y1 - v) / (y1 - y0)) * 84);
    return points.slice(0, 400).map((p, i) => ({ left: `${sx(p.lng)}%`, top: `${sy(p.lat)}%`, animationDelay: `${600 + ((i * 97) % 1800)}ms` }));
  }, [points]);
  const ref = useFx((root) => {
    odometer($(root, '.odoPlaces'), String(count), 200);
    requestAnimationFrame(() => $$(root, '.dot').forEach(d => d.classList.add('go')));
  });
  const names = locations.map(l => l.name);
  return (
    <section ref={ref} className="rp-card c-mango">
      <img className="photo" src={`${A}/mango.jpg`} alt="" />
      <div className="shade" />
      <div className="eyebrow in lift">Llevaron Frizo a</div>
      <div className="num lift"><span className="odoPlaces" /></div>
      <div className="bc in lift" style={{ fontSize: 38, animationDelay: '.4s' }}>direcciones distintas</div>
      <div className="field lift">{dots.map((s, i) => <i key={i} className="dot" style={s} />)}</div>
      {names.length > 0 && (
        <div className="in lift" style={{ fontWeight: 800, fontSize: 14, animationDelay: '2.6s' }}>
          {names.length === 1 ? `Y un congelador propio en ${names[0]} ❄️` : `Y ${names.length} puntos de venta: ${names.join(', ')} ❄️`}
        </div>
      )}
    </section>
  );
}

// Top three customers on a podium: blocks rise 3rd, 2nd, then 1st.
const shortName = (n) => { const w = n.trim().split(/\s+/); return w.length > 1 ? `${w[0]} ${w[1][0]}.` : w[0]; };
function Podium({ list, every }) {
  const cols = [
    { c: list[1], rank: 2, h: 58, bg: 'var(--rp-cream)', at: 1000 },
    { c: list[0], rank: 1, h: 78, bg: 'var(--rp-lime)', at: 1500 },
    { c: list[2], rank: 3, h: 42, bg: '#f39a1e', at: 600 },
  ].filter(x => x.c);
  const ref = useFx((root, later, { burst }) => {
    $$(root, '.pcol').forEach((col) => {
      const at = Number(col.dataset.at);
      col.querySelector('.block').animate([{ transform: 'scaleY(0)' }, { transform: 'scaleY(1.04)', offset: 0.75 }, { transform: 'scaleY(1)' }], { duration: 650, delay: at, easing: 'cubic-bezier(.2,.9,.2,1)', fill: 'both' });
      col.querySelector('.who').animate([{ opacity: 0, transform: 'translateY(20px)' }, { opacity: 1, transform: 'none' }], { duration: 450, delay: at + 450, easing: 'cubic-bezier(.2,1.2,.4,1)', fill: 'both' });
      if (col.dataset.rank === '1') later(() => { shake(root, 6); burst(); }, at + 600);
    });
  });
  return (
    <section ref={ref} className="rp-card c-podium">
      <div className="eyebrow in">Su clientela más fiel</div>
      <div className="bowl ttl in" style={{ animationDelay: '.15s' }}>Los que más<br />piden Frizo</div>
      {every && <p className="sub in" style={{ animationDelay: '.3s' }}>{list[0].name.trim().split(/\s+/)[0]} pide cada {every} días 🫡</p>}
      <div className="podium">
        {cols.map(({ c, rank, h, bg, at }) => (
          <div key={rank} className="pcol" data-rank={rank} data-at={at}>
            <div className="who"><b>{shortName(c.name)}</b><small>{c.orders} pedidos · {c.bags} bolsas</small></div>
            <div className="block" style={{ height: `${h}%`, background: bg }}><span className="rank bc">{rank}</span></div>
          </div>
        ))}
      </div>
    </section>
  );
}

function MoneyPulp({ paid, spent, profit }) {
  const top = Math.max(paid, spent, 1);
  const ref = useFx((root, later, { burst }) => {
    odometer($(root, '.odoMoney'), whole(paid), 200);
    later(() => { $(root, '.f1').style.width = `${(paid / top) * 100}%`; $(root, '.f2').style.width = `${(spent / top) * 100}%`; }, 1100);
    later(() => odometer($(root, '.odoProfit'), whole(profit)), 2000);
    later(() => { $(root, '.stampbox').style.animation = 'rp-stamp .6s cubic-bezier(.3,1.4,.5,1) both'; }, 3400);
    if (profit > 0) later(burst, 3500);
  });
  return (
    <section ref={ref} className="rp-card c-pulp">
      <img className="photo" src={`${A}/orangepulp.jpg`} alt="" />
      <div className="shade" />
      <div className="eyebrow in lift" style={{ opacity: 0.8 }}>Plata cobrada desde el día 1</div>
      <div className="big lift"><span className="odoMoney" /></div>
      <div className="hbar in lift" style={{ animationDelay: '.9s' }}><small><span>Cobrado</span><span>{whole(paid)}</span></small><div className="track"><div className="fill f1" style={{ background: 'var(--rp-lime)' }} /></div></div>
      <div className="hbar in lift" style={{ animationDelay: '1.1s' }}><small><span>Gastos</span><span>{whole(spent)}</span></small><div className="track"><div className="fill f2" style={{ background: 'var(--rp-pink)' }} /></div></div>
      <div className="profit lift">
        <div style={{ minWidth: 0 }}><div className="eyebrow" style={{ opacity: 0.7 }}>Ganancia</div><div className="bric"><span className="odoProfit" /></div></div>
        <div className="stampbox">{profit > 0 ? 'EN VERDE 💚' : 'YA CASI'}</div>
      </div>
    </section>
  );
}

function Partners({ a, b, meId, bags }) {
  const ref = useFx((root, later) => {
    later(() => $(root, '.half.a').classList.add('go'), 100);
    later(() => $(root, '.half.b').classList.add('go'), 350);
    later(() => $(root, '.vs').classList.add('go'), 1000);
    later(() => { $(root, '.verdict').style.animation = 'rp-inUp .5s both'; }, 2600);
  });
  const label = (p) => (p.id === meId ? 'VOS' : p.name);
  const said = (p) => (p.id === meId ? 'Lo que pusiste en gastos' : 'Lo que puso en gastos');
  const diff = Math.abs(a.spent - b.spent), lead = a.spent >= b.spent ? a : b;
  const verdict = diff <= Math.max(a.spent, b.spent) * 0.05
    ? `Diferencia: ${whole(diff)}. Casi empate 🤝`
    : lead.id === meId ? `Vas adelante por ${whole(diff)} 💪` : `${lead.name} va adelante por ${whole(diff)} 💪`;
  return (
    <section ref={ref} className="rp-card c-split">
      <div className="half a"><small>{said(a)}</small><div className="who">{label(a)}</div><div className="amt">{whole(a.spent)}</div><Bag flavor={bags[0]} /></div>
      <div className="half b"><small>{said(b)}</small><div className="who">{label(b)}</div><div className="amt">{whole(b.spent)}</div><Bag flavor={bags[1] || bags[0]} /></div>
      <div className="vs">VS</div>
      <div className="verdict">{verdict}</div>
    </section>
  );
}

function WordStack({ words }) {
  const ref = useFx((root, later) => {
    const ws = $$(root, '.stack .w');
    $$(root, '.ast').forEach((a, i) => { a.style.animation = `rp-popIn .5s cubic-bezier(.3,1.5,.5,1) ${300 + i * 180}ms both`; });
    ws.forEach((w, i) => later(() => w.classList.add('show'), 150 + i * 220));
    ws.forEach((w, i) => later(() => w.classList.add('bold'), 1700 + i * 180));
    later(() => ws.slice(-2).forEach(w => w.classList.add('lime')), 3100);
    later(() => ws.slice(0, -2).forEach(w => { w.style.color = 'var(--rp-ink)'; }), 3700);
    later(() => ws.forEach(w => { w.style.color = ''; }), 4400);
  });
  const spots = [[110, -20, '6%'], [70, null, '27%', 20], [56, 14, null, null, '28%'], [130, null, null, -20, -10], [80, 90, null, null, 30]];
  return (
    <section ref={ref} className="rp-card c-stack">
      {spots.map(([s, l, t, r, b], i) => <div key={i} className="ast" style={{ width: s, height: s, left: l ?? undefined, top: t ?? undefined, right: r ?? undefined, bottom: b ?? undefined }}>{AST}</div>)}
      <div className="stack">{words.map((w, i) => <span key={i} className="w">{w}</span>)}</div>
    </section>
  );
}

function Medals({ badges }) {
  const ref = useFx((root, later, { burst }) => {
    $$(root, '.md').forEach((m, i) => later(() => m.classList.add('go'), 700 + i * 450));
    later(burst, 700 + badges.length * 450);
  });
  return (
    <section ref={ref} className="rp-card c-medals">
      <div className="eyebrow in" style={{ opacity: 0.7 }}>Insignias desbloqueadas</div>
      <div className="bowl in" style={{ fontSize: 34, marginTop: 8, animationDelay: '.2s' }}>{badges.length} logro{badges.length > 1 ? 's' : ''} desde<br />el día uno</div>
      <div className="medals">
        {badges.map(b => (
          <div key={b.id} className="md"><div className={`medal ${b.tone}`}>{b.icon}</div><h4>{b.title}</h4><p>{b.text}</p></div>
        ))}
      </div>
    </section>
  );
}

function Poster({ r, flavorName, customer, hero, onRestart, onClose }) {
  const ref = useFx((root, later, { burst }) => {
    later(() => $(root, '.starb').classList.add('go'), 150);
    $$(root, '.hero > :not(.starb)').forEach((im, i) => later(() => { im.style.animation = 'rp-fanIn .7s cubic-bezier(.2,1.2,.4,1) both'; }, 300 + i * 150));
    $$(root, '.ttl span').forEach((s, i) => later(() => { s.style.animation = 'rp-slam .45s cubic-bezier(.2,1.4,.4,1) both'; }, 900 + i * 300));
    $$(root, '.sfacts > div').forEach((d, i) => later(() => { d.style.animation = 'rp-inUp .45s cubic-bezier(.2,1,.4,1) both'; }, 1500 + i * 90));
    later(burst, 1300);
  });
  const spots = [{ left: 8, transform: 'rotate(-15deg)' }, { right: 8, transform: 'rotate(15deg)' }, { left: '50%', marginLeft: -64, top: -6 }];
  const facts = [
    // While still in the red, show everything brought in rather than a negative profit.
    ['Bolsas', r.bags.toLocaleString('en-US')], r.profit >= 0 ? ['Ganancia', short(r.profit)] : ['Generado', short(r.paid)],
    ['Sabor top', flavorName], ['Cliente top', customer || '—'],
    ['Direcciones', r.places.count], ['Insignias', r.badges.length],
  ];
  return (
    <section ref={ref} className="rp-card c-poster">
      <div className="hero"><Starburst />{hero.slice(0, 3).map((f, i) => <Bag key={f.id} flavor={f} style={spots[i]} />)}</div>
      <div className="ttl bowl"><span>{r.days.toLocaleString('en-US')} DÍAS</span><span>DE FRIZO</span></div>
      <div className="sfacts">{facts.map(([k, v]) => <div key={k}><small>{k}</small><strong>{v}</strong></div>)}</div>
      <div className="btns in" style={{ animationDelay: '2s', marginTop: 14 }}><button type="button" className="btn-a" onClick={onRestart}>↺ Otra vez</button><button type="button" className="btn-b" onClick={onClose}>Listo</button></div>
    </section>
  );
}

// ─── decks ──────────────────────────────────────────────────────────────────
// Each entry: the card, how it comes in (pixel, stripes, iris, burst or a cut),
// the color the transition paints with, and how long it stays up.
function monthDeck(store, key, actions) {
  const { allOrders, allCosts, locations, flavors } = store;
  const r = monthReport({ orders: allOrders, costs: allCosts, locations }, key);
  const name = monthName(key);
  const fl = (id) => flavors.find(f => f.id === id);
  const deck = [{ id: 'intro', color: '#003d24', dur: 5200, el: <MonthIntro name={name} /> }];
  if (!r.bags) return [...deck, { id: 'empty', in: 'pixel', color: '#b8325c', dur: 8000, el: <EmptyMonth name={name} onClose={actions.close} /> }];

  deck.push({ id: 'bags', in: 'pixel', color: '#c93a78', dur: 6400, el: <BagsVideo bags={r.bags} deltaPct={r.deltaPct} prevName={monthName(r.prevKey)} name={name} /> });
  if (r.topFlavor) {
    const f = fl(r.topFlavor.id);
    deck.push({ id: 'flavor', in: 'burst', color: f?.color || '#e03fb0', dur: 6400, el: <FlavorBang flavor={f} bags={r.topFlavor.bags} share={r.topFlavor.share} /> });
  }
  if (r.weeks.filter(w => w.bags).length > 1) deck.push({ id: 'week', in: 'stripes', color: '#1b3fd0', dur: 6000, el: <BestWeek weeks={r.weeks} best={r.bestWeek} monthShort={name.toLowerCase()} /> });
  if (r.topPlace) deck.push({ id: 'place', in: 'pixel', color: '#efeadf', dur: 6600, el: <PlaceOrange place={r.topPlace} /> });
  deck.push({ id: 'money', in: 'stripes', color: '#5c8f12', dur: 6600, el: <MoneyGreen paid={r.paid} spent={r.spent} profit={r.profit} record={r.record} name={name} /> });
  if (r.badges.length) deck.push({ id: 'stamps', in: 'iris', color: '#a3082c', dur: 6800, el: <Stamps badges={r.badges} /> });
  const fan = [...flavors].sort((a, b) => (b.id === r.topFlavor?.id) - (a.id === r.topFlavor?.id));
  deck.push({ id: 'end', in: 'pixel', color: '#004a33', dur: 12000, el: <MonthSummary bags={r.bags} profit={r.profit} badges={r.badges.length} fan={fan} onRestart={actions.restart} onClose={actions.close} /> });
  return deck;
}

// One point of sale (a Frizo freezer at another business), opened from its page.
function placeDeck(store, id, actions, month) {
  return month ? placeMonthDeck(store, id, month, actions) : placeAllDeck(store, id, actions);
}

// One freezer, one month: the monthly report run over that freezer's sales only.
function placeMonthDeck(store, id, key, actions) {
  const { allOrders, allMovements = [], locations, flavors } = store;
  const loc = locations.find(l => l._id === id);
  const name = loc?.name || 'Punto de venta', N = name.toUpperCase();
  const mName = monthName(key), M = mName.toUpperCase();
  const r = monthReport({ orders: allOrders.filter(o => o.locationId === id), costs: [], locations }, key);
  const deck = [{ id: 'intro', color: '#003d24', dur: 5200, el: <MonthIntro name={mName} center={[N, `EN ${M}`]} tail="FRIZO" /> }];
  if (!r.bags) return [...deck, { id: 'empty', in: 'pixel', color: '#b8325c', dur: 8000, el: <EmptyMonth name={`${mName} en ${name}`} onClose={actions.close} /> }];

  deck.push({ id: 'orange', in: 'pixel', color: '#efeadf', dur: 6600, el: <PlaceOrange place={{ name, bags: r.bags, paid: r.paid, owed: r.owed }} eyebrow={`En ${mName.toLowerCase()}`} /> });
  const top = r.topFlavor && flavors.find(f => f.id === r.topFlavor.id);
  if (top) deck.push({ id: 'flavor', in: 'burst', color: top.color || '#e03fb0', dur: 6400, el: <FlavorBang flavor={top} bags={r.topFlavor.bags} share={r.topFlavor.share} head={['LO QUE', 'MÁS PIDIERON', 'FUE']} /> });
  if (r.weeks.filter(w => w.bags).length > 1) deck.push({ id: 'week', in: 'stripes', color: '#1b3fd0', dur: 6000, el: <BestWeek weeks={r.weeks} best={r.bestWeek} monthShort={mName.toLowerCase()} /> });
  const restocks = allMovements.filter(m => m.locationId === id && m.type === 'restock' && orderMonth(m) === key);
  if (restocks.length) {
    const placed = restocks.reduce((s, m) => s + Object.values(m.quantities || {}).reduce((a, b) => a + (Number(b) || 0), 0), 0);
    deck.push({ id: 'restocks', in: 'cut', color: '#3f8f78', dur: 6000, el: <WordStack words={[String(restocks.length), `REABASTECIDA${restocks.length === 1 ? '' : 'S'}`, placed.toLocaleString('en-US'), 'BOLSAS', 'LLEVADAS', `EN ${M}`]} /> });
  }
  const fan = top ? [top, ...flavors.filter(f => f.id !== top.id)] : flavors;
  deck.push({ id: 'end', in: 'pixel', color: '#004a33', dur: 12000, el: <MonthSummary fan={fan} head={['¡GRACIAS,', `${N}!`]} facts={[[r.bags.toLocaleString('en-US'), 'bolsas'], [short(r.paid + r.owed), 'vendido'], [short(r.paid), 'cobrado']]} onRestart={actions.restart} onClose={actions.close} /> });
  return deck;
}

// One freezer since its first day.
function placeAllDeck(store, id, actions) {
  const { allOrders, allMovements = [], locations, flavors } = store;
  const r = placeReport({ orders: allOrders, movements: allMovements, locations }, id);
  const N = r.name.toUpperCase();
  const deck = [{ id: 'intro', color: '#003d24', dur: 5200, el: <MonthIntro name={r.name} center={['FRIZO EN', N]} tail="FRIZO" /> }];
  if (!r.bags) return [...deck, { id: 'empty', in: 'pixel', color: '#b8325c', dur: 8000, el: <EmptyMonth name={r.name} onClose={actions.close} /> }];

  const since = r.first && new Date(r.first).toLocaleDateString('es', { day: 'numeric', month: 'long', year: 'numeric' });
  deck.push({ id: 'orange', in: 'pixel', color: '#efeadf', dur: 6600, el: <PlaceOrange place={{ name: r.name, bags: r.bags, paid: r.paid, owed: r.owed }} eyebrow={since ? `Desde el ${since}` : 'Desde el inicio'} /> });
  const top = r.topFlavor && flavors.find(f => f.id === r.topFlavor.id);
  if (top) deck.push({ id: 'flavor', in: 'burst', color: top.color || '#e03fb0', dur: 6400, el: <FlavorBang flavor={top} bags={r.topFlavor.bags} share={r.topFlavor.share} head={['LO QUE', 'MÁS PIDEN', 'ES']} shareOf="de lo vendido" /> });
  if (r.months.filter(m => m.bags).length > 1) {
    const bars = r.months.map(m => ({ ...m, label: monthName(m.key).slice(0, 3).toLowerCase() }));
    const best = bars.find(b => b.key === r.bestMonth.key);
    deck.push({ id: 'months', in: 'stripes', color: '#1b3fd0', dur: 6000, el: <BarsCard eyebrow={monthName(best.key)} title={['Mejor', 'mes']} when={`en ${monthName(best.key).toLowerCase()}`} bars={bars} best={best} caption="Bolsas vendidas por mes" /> });
  }
  if (r.restocks) {
    deck.push({ id: 'restocks', in: 'cut', color: '#3f8f78', dur: 6000, el: <WordStack words={[String(r.restocks), `REABASTECIDA${r.restocks === 1 ? '' : 'S'}`, r.placed.toLocaleString('en-US'), 'BOLSAS LLEVADAS', `${r.stock} HOY`, 'EN EL CONGELADOR']} /> });
  }
  const fan = top ? [top, ...flavors.filter(f => f.id !== top.id)] : flavors;
  deck.push({ id: 'end', in: 'pixel', color: '#004a33', dur: 12000, el: <MonthSummary fan={fan} head={['¡GRACIAS,', `${N}!`]} facts={[[r.bags.toLocaleString('en-US'), 'bolsas'], [short(r.sold), 'vendido'], [short(r.paid), 'cobrado']]} onRestart={actions.restart} onClose={actions.close} /> });
  return deck;
}

function allDeck(store, actions) {
  const { allOrders, allCosts, locations, partners, flavors } = store;
  const r = allTimeReport({ orders: allOrders, costs: allCosts, locations, partners });
  if (!r) return [{ id: 'empty', color: '#b8325c', dur: 8000, el: <EmptyMonth name="Frizo" onClose={actions.close} /> }];
  const fl = (id) => flavors.find(f => f.id === id);
  const top = fl(r.topFlavor.id) || { id: r.topFlavor.id, name: r.topFlavor.id };
  const byTop = [top, ...flavors.filter(f => f.id !== top.id)];
  const firstDate = new Date(r.first.date);
  const meId = myPartnerId(partners);

  const deck = [{ id: 'intro', color: '#c6f24e', dur: 5200, el: <AllIntro since={firstDate.toLocaleDateString('es', { day: 'numeric', month: 'long', year: 'numeric' })} peek={flavors} /> }];
  if (r.first.customer) deck.push({ id: 'first', in: 'pixel', color: '#1f3a52', dur: 7200, el: <FirstOrder customer={r.first.customer} date={firstDate.toLocaleDateString('es', { day: 'numeric', month: 'long' }).replace(' de ', ' de ')} days={r.days} /> });
  deck.push({ id: 'bags', in: 'cut', color: '#121410', dur: 6400, el: <SpinBags bags={r.bags} /> });
  deck.push({ id: 'flavor', in: 'burst', color: '#fdeede', burst: '#ec4f8f', dur: 6400, el: <CreamFlavor flavor={top} bags={r.topFlavor.bags} share={r.topFlavor.share} orders={r.topFlavor.orders} /> });
  if (r.places.count) deck.push({ id: 'places', in: 'stripes', color: '#e08a1a', dur: 6400, el: <Places count={r.places.count} points={r.places.points} locations={locations} /> });
  if (r.topCustomers.length) deck.push({ id: 'customers', in: 'stripes', color: '#fb329c', dur: 6800, el: <Podium list={r.topCustomers} every={r.topCustomer?.every} /> });
  deck.push({ id: 'money', in: 'pixel', color: '#b8650a', dur: 7000, el: <MoneyPulp paid={r.paid} spent={r.spent} profit={r.profit} /> });
  if (r.spentBy.length === 2) deck.push({ id: 'partners', in: 'cut', color: '#14170f', dur: 6000, el: <Partners a={r.spentBy[0]} b={r.spentBy[1]} meId={meId} bags={byTop.slice(1).concat(byTop)} /> });
  const words = [partners.length ? `${partners.length} SOCIO${partners.length > 1 ? 'S' : ''}` : 'UNA IDEA', `${r.flavorsSold} SABOR${r.flavorsSold > 1 ? 'ES' : ''}`, r.orders.toLocaleString('en-US'), 'PEDIDOS', 'CERO', 'EXCUSAS'];
  deck.push({ id: 'stack', in: 'cut', color: '#3f8f78', dur: 6000, el: <WordStack words={words} /> });
  if (r.badges.length) deck.push({ id: 'medals', in: 'iris', color: '#17112b', dur: 6800, el: <Medals badges={r.badges} /> });
  deck.push({ id: 'end', in: 'pixel', color: '#003d24', dur: 12000, el: <Poster r={r} flavorName={top.name} customer={r.topCustomer?.name} hero={byTop} onRestart={actions.restart} onClose={actions.close} /> });
  return deck;
}

// ─── transitions ────────────────────────────────────────────────────────────
function pixel(fx, color, swap) {
  return new Promise(done => {
    fx.innerHTML = ''; const cols = 8, rows = 15, cells = [];
    Object.assign(fx.style, { display: 'grid', gridTemplateColumns: `repeat(${cols},1fr)`, gridTemplateRows: `repeat(${rows},1fr)` });
    for (let i = 0; i < cols * rows; i++) { const d = document.createElement('div'); d.style.background = Math.random() < 0.12 ? '#c9a08f' : color; d.style.opacity = 0; fx.appendChild(d); cells.push(d); }
    const order = cells.map((_, i) => i).sort(() => Math.random() - 0.5);
    order.forEach((k, j) => setTimeout(() => { cells[k].style.opacity = 1; }, j * 2.6));
    setTimeout(() => { swap(); order.forEach((k, j) => setTimeout(() => { cells[k].style.opacity = 0; }, j * 2.6)); }, order.length * 2.6 + 60);
    setTimeout(() => { fx.innerHTML = ''; fx.style.display = ''; done(); }, order.length * 5.2 + 160);
  });
}
function stripes(fx, color, swap) {
  return new Promise(done => {
    fx.innerHTML = ''; const n = 7, step = 320 + n * 45;
    const ss = Array.from({ length: n }, (_, i) => { const d = document.createElement('div'); d.style.cssText = `position:absolute;top:0;bottom:0;left:${(i * 100) / n}%;width:${100 / n + 0.5}%;background:${color};transform:translateY(-100%)`; fx.appendChild(d); return d; });
    ss.forEach((d, i) => d.animate([{ transform: 'translateY(-100%)' }, { transform: 'none' }], { duration: 320, delay: i * 45, easing: 'cubic-bezier(.6,0,.3,1)', fill: 'forwards' }));
    setTimeout(() => { swap(); ss.forEach((d, i) => d.animate([{ transform: 'none' }, { transform: 'translateY(100%)' }], { duration: 320, delay: i * 45, easing: 'cubic-bezier(.6,0,.3,1)', fill: 'forwards' })); }, step);
    setTimeout(() => { fx.innerHTML = ''; done(); }, step * 2 + 40);
  });
}
function iris(fx, swap) {
  return new Promise(done => {
    fx.innerHTML = '<div style="position:absolute;left:50%;top:50%;width:1200px;height:1200px;margin:-600px;border-radius:50%;background:#fff;transform:scale(0)"></div>';
    fx.firstChild.animate([{ transform: 'scale(0)' }, { transform: 'scale(.08)', offset: 0.35 }, { transform: 'scale(1)' }], { duration: 650, easing: 'cubic-bezier(.6,0,.3,1)', fill: 'forwards' });
    setTimeout(() => {
      swap(); fx.innerHTML = ''; const cover = document.createElement('div'); cover.style.cssText = 'position:absolute;inset:0;background:#fff'; fx.appendChild(cover);
      const t0 = performance.now();
      const stepFn = (t) => {
        const p = Math.min(1, (t - t0) / 700), e = p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2, r = e * 640;
        cover.style.webkitMaskImage = cover.style.maskImage = `radial-gradient(circle at 50% 50%, transparent ${r}px, #000 ${r + 1}px)`;
        if (p < 1) requestAnimationFrame(stepFn); else { fx.innerHTML = ''; done(); }
      };
      requestAnimationFrame(stepFn);
    }, 700);
  });
}
function sunburst(fx, color, swap) {
  return new Promise(done => {
    fx.innerHTML = ''; const d = document.createElement('div'); d.style.cssText = 'position:absolute;inset:-40%;'; fx.appendChild(d);
    const t0 = performance.now();
    const stepFn = (t) => {
      const p = Math.min(1, (t - t0) / 600), w = 1 + p * 14;
      d.style.background = `repeating-conic-gradient(from ${p * 60}deg, ${color} 0deg ${w}deg, transparent ${w}deg 15deg)`;
      if (p < 1) requestAnimationFrame(stepFn); else { swap(); setTimeout(() => { fx.innerHTML = ''; done(); }, 60); }
    };
    requestAnimationFrame(stepFn);
  });
}

// ─── confetti ───────────────────────────────────────────────────────────────
function useConfetti(canvasRef, pausedRef) {
  return useMemo(() => {
    let parts = [], running = false;
    const COLORS = ['#c6f24e', '#fb329c', '#ffd23f', '#ffffff', '#2fbf4f', '#f39a1e'];
    const draw = () => {
      const cv = canvasRef.current; if (!cv) { running = false; return; }
      const ctx = cv.getContext('2d'), w = cv.width / devicePixelRatio, h = cv.height / devicePixelRatio;
      ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0); ctx.clearRect(0, 0, w, h);
      parts = parts.filter(p => p.y < h + 40 && p.life < 420);
      for (const p of parts) {
        if (!pausedRef.current) { p.life++; p.vy += 0.28; p.vx *= 0.985; p.vy *= 0.985; p.x += p.vx; p.y += p.vy; p.rot += p.vr; }
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.c;
        if (p.round) { ctx.beginPath(); ctx.arc(0, 0, p.r * 0.6, 0, 7); ctx.fill(); } else { ctx.scale(1, Math.cos(p.life * 0.15)); ctx.fillRect(-p.r / 2, -p.r, p.r, p.r * 2); }
        ctx.restore();
      }
      if (parts.length) requestAnimationFrame(draw); else { running = false; ctx.clearRect(0, 0, w, h); }
    };
    return () => {
      const cv = canvasRef.current; if (!cv) return;
      const r = cv.getBoundingClientRect(); cv.width = r.width * devicePixelRatio; cv.height = r.height * devicePixelRatio;
      for (const side of [0, 1]) for (let i = 0; i < 100; i++) {
        const a = side ? -Math.PI * (0.55 + Math.random() * 0.3) : -Math.PI * (0.15 + Math.random() * 0.3), v = 9 + Math.random() * 10;
        parts.push({ x: side ? r.width + 10 : -10, y: r.height * 0.78, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 4 + Math.random() * 5, c: COLORS[(Math.random() * COLORS.length) | 0], rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, round: Math.random() < 0.3, life: 0 });
      }
      if (!running) { running = true; requestAnimationFrame(draw); }
    };
  }, [canvasRef, pausedRef]);
}

// ─── player ─────────────────────────────────────────────────────────────────
export function ReportPlayer({ kind, month, place }) {
  const store = useStore();
  const [idx, setIdx] = useState(0);
  const [run, setRun] = useState(0);
  const rootRef = useRef(null), fxRef = useRef(null), canvasRef = useRef(null), fills = useRef([]);
  const st = useRef({ elapsed: 0, paused: false, busy: false, idx: 0 });
  const pausedRef = useRef(false);
  const burst = useConfetti(canvasRef, pausedRef);
  const close = () => goBack(kind === 'place' ? `reports/place/${place}` : 'reports');
  const actions = useRef({ close, restart: () => {} });
  const deck = useMemo(
    () => (kind === 'all' ? allDeck(store, actions.current)
      : kind === 'place' ? placeDeck(store, place, actions.current, month)
        : monthDeck(store, month, actions.current)),
    [kind, month, place, store.allOrders, store.allCosts, store.allMovements, store.locations, store.partners, store.flavors], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const deckRef = useRef(deck); deckRef.current = deck;

  const setPaused = (v) => {
    st.current.paused = pausedRef.current = v;
    const root = rootRef.current; if (!root) return;
    root.classList.toggle('is-paused', v);
    root.getAnimations({ subtree: true }).forEach(a => { try { if (v) a.pause(); else a.play(); } catch { /* finished */ } });
    root.querySelectorAll('video').forEach(vid => (v ? vid.pause() : vid.play().catch(() => {})));
  };

  const go = async (i, forward) => {
    const s = st.current, d = deckRef.current;
    if (s.busy || i < 0 || i >= d.length) return;
    const card = d[i], t = forward ? card.in : 'cut';
    const swap = () => { s.idx = i; s.elapsed = 0; fills.current.forEach((f, j) => { if (f) f.style.width = j < i ? '100%' : '0%'; }); setIdx(i); };
    s.busy = true;
    if (t === 'pixel') await pixel(fxRef.current, card.color, swap);
    else if (t === 'stripes') await stripes(fxRef.current, card.color, swap);
    else if (t === 'iris') await iris(fxRef.current, swap);
    else if (t === 'burst') await sunburst(fxRef.current, card.burst || card.color, swap);
    else swap();
    s.busy = false;
  };
  actions.current.restart = () => { setRun(r => r + 1); go(0, false); };

  useEffect(() => {
    if (month) localStorage.setItem(seenKey(kind === 'place' ? `${place}:${month}` : month), '1');
    let raf, last = performance.now();
    const tick = (t) => {
      const s = st.current, dt = t - last; last = t;
      const card = deckRef.current[s.idx];
      if (card && !s.paused && !s.busy) {
        s.elapsed += dt;
        const f = fills.current[s.idx]; if (f) f.style.width = `${Math.min(100, (s.elapsed / card.dur) * 100)}%`;
        if (s.elapsed >= card.dur && s.idx < deckRef.current.length - 1) go(s.idx + 1, true);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const onKey = (e) => {
      if (e.key === 'ArrowRight') go(st.current.idx + 1, true);
      if (e.key === 'ArrowLeft') go(st.current.idx - 1, false);
      if (e.key === 'Escape') close();
      if (e.key === ' ') { e.preventDefault(); setPaused(!st.current.paused); }
    };
    window.addEventListener('keydown', onKey);
    // Warm up the photos so they're there when their card comes in.
    ['greenbubbles', 'redbubbles', 'mango', 'orangepulp', 'strawberry'].forEach(n => { new Image().src = `${A}/${n}.jpg`; });
    return () => { cancelAnimationFrame(raf); window.removeEventListener('keydown', onKey); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Paint the phone's status bar with the current card's color while the story is
  // open (the app's cream otherwise shows as a white strip above it), then restore.
  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    const was = { meta: meta?.content, bg: document.documentElement.style.backgroundColor };
    return () => { if (meta) meta.content = was.meta; document.documentElement.style.backgroundColor = was.bg; };
  }, []);
  useEffect(() => {
    const color = deck[idx]?.color;
    if (!color) return;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
    document.documentElement.style.backgroundColor = color;
  }, [idx, deck]);

  // Tap right/left to move, hold to pause, swipe down to close (like Instagram stories).
  const press = useRef({ at: 0, hold: null, x: 0, y: 0, dy: 0, drag: false, lastY: 0, lastT: 0, vy: 0 });
  const CLOSE_AT = 110;
  const dragTo = (screen, dy) => {
    screen.style.transform = `translateY(${dy}px) scale(${1 - Math.min(dy / 2200, 0.15)})`;
    screen.style.borderRadius = `${Math.min(28, dy / 4)}px`;
    rootRef.current.style.backgroundColor = `rgba(13,15,11,${Math.max(0, 1 - dy / 500)})`;
  };
  const settle = (screen) => {
    screen.animate([{ transform: screen.style.transform }, { transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.2,.9,.2,1)' });
    screen.style.transform = ''; screen.style.borderRadius = ''; rootRef.current.style.backgroundColor = '';
  };
  const onDown = (e) => {
    if (e.target.closest('button')) return;
    const p = press.current;
    Object.assign(p, { at: performance.now(), x: e.clientX, y: e.clientY, dy: 0, drag: false, lastY: e.clientY, lastT: performance.now(), vy: 0 });
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    p.hold = setTimeout(() => setPaused(true), 220);
  };
  const onMove = (e) => {
    const p = press.current;
    if (!p.at) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y, now = performance.now();
    p.vy = (e.clientY - p.lastY) / Math.max(1, now - p.lastT); p.lastY = e.clientY; p.lastT = now;
    if (!p.drag && dy > 10 && dy > Math.abs(dx)) { p.drag = true; clearTimeout(p.hold); if (!st.current.paused) setPaused(true); }
    if (p.drag) { p.dy = Math.max(0, dy); dragTo(e.currentTarget, p.dy); }
  };
  const onUp = (e) => {
    const p = press.current;
    clearTimeout(p.hold);
    if (p.drag) {
      const screen = e.currentTarget; p.at = 0; p.drag = false;
      if (p.dy > CLOSE_AT || (p.dy > 40 && p.vy > 0.6)) {
        screen.animate([{ transform: screen.style.transform, opacity: 1 }, { transform: 'translateY(100%) scale(.85)', opacity: 0 }], { duration: 220, easing: 'ease-in', fill: 'forwards' })
          .finished.then(close, close);
      } else { settle(screen); setPaused(false); }
      return;
    }
    if (e.target.closest('button') || !p.at) return;
    const held = performance.now() - p.at; p.at = 0;
    if (st.current.paused) { setPaused(false); if (held > 220) return; }
    const r = e.currentTarget.getBoundingClientRect();
    if (e.clientX - r.left < r.width / 3) go(st.current.idx - 1, false); else go(st.current.idx + 1, true);
  };
  const onCancel = (e) => {
    const p = press.current;
    clearTimeout(p.hold);
    if (p.drag) { settle(e.currentTarget); setPaused(false); }
    p.at = 0; p.drag = false;
  };

  const placeName = kind === 'place' && (store.locations.find(l => l._id === place)?.name || '');
  const title = kind === 'all' ? 'FRIZO · DESDE EL DÍA 1' : kind === 'place' ? `${placeName.toUpperCase()} · ${month ? monthName(month).toUpperCase() : 'DESDE EL DÍA 1'}` : `FRIZO · ${monthName(month).toUpperCase()}`;
  const card = deck[Math.min(idx, deck.length - 1)];
  return (
    <div ref={rootRef} className="rp" data-no-pull>
      <div className="rp-screen" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onCancel} onContextMenu={e => e.preventDefault()}>
        <Fx.Provider value={{ burst }}>
          <div key={`${card.id}-${run}`} style={{ display: 'contents' }}>{card.el}</div>
        </Fx.Provider>
        <div className="rp-grain" />
        <div ref={fxRef} className="rp-fx" />
        <canvas ref={canvasRef} className="rp-confetti" />
        <div className="rp-bars">{deck.map((d, i) => <div key={d.id} className="rp-bar"><i ref={el => { fills.current[i] = el; }} /></div>)}</div>
        <div className="rp-top"><span>{title}</span><button type="button" aria-label="Cerrar" onClick={close}><X className="size-6" /></button></div>
        <div className="rp-paused">⏸ En pausa</div>
      </div>
    </div>
  );
}

// ─── picker ─────────────────────────────────────────────────────────────────
// The two covers (this month, since day one), for the whole business or, with
// placeId, for one point of sale.
export function ReportsPage({ placeId }) {
  const { allOrders: everything, flavors, partners, locations } = useStore();
  const loc = placeId && locations.find(l => l._id === placeId);
  const allOrders = useMemo(() => (placeId ? everything.filter(o => o.locationId === placeId) : everything), [everything, placeId]);
  const base = placeId ? `reports/place/${placeId}` : 'reports';
  const months = useMemo(() => reportMonths(allOrders), [allOrders]);
  const current = monthKey(new Date());
  const hasCurrent = allOrders.some(o => o.status !== 'cancelado' && o.date && monthKey(new Date(o.date)) === current);
  const [i, setI] = useState(() => (!hasCurrent && months.length > 1 ? 1 : 0));
  const key = months[Math.min(i, months.length - 1)];
  const name = monthName(key);
  const isNew = key === shiftMonth(current, -1) && !localStorage.getItem(seenKey(placeId ? `${placeId}:${key}` : key));
  const first = useMemo(() => allOrders.filter(o => o.status !== 'cancelado').reduce((m, o) => (!m || o.date < m ? o.date : m), null), [allOrders]);
  const M = name.toUpperCase();
  const names = partners.map(p => (p.name || '').trim().split(' ')[0]).filter(Boolean);
  const openMonth = () => navigate(`${base}/month/${key}`);

  return (
    <Screen title={loc ? `Reportes · ${loc.name}` : 'Reportes'}
      eyebrow={loc ? 'Solo lo de este punto de venta' : names.length ? `Solo para ${names.join(' y ')} 👀` : 'Solo para los socios 👀'}
      back={{ label: 'Volver', onClick: () => goBack(placeId ? `products/locations/${placeId}` : 'dashboard') }}>
      <div className="space-y-3">
        <div role="button" tabIndex={0} className="rp-cover month cursor-pointer" onClick={openMonth}
          onKeyDown={e => e.key === 'Enter' && openMonth()}>
          <div className="rp-switch" onClick={e => e.stopPropagation()}>
            <button type="button" aria-label="Mes anterior" disabled={i >= months.length - 1} onClick={() => setI(i + 1)}><ChevronLeft className="size-5" /></button>
            <span>{name}{key === current ? ' · hasta hoy' : ''}</span>
            <button type="button" aria-label="Mes siguiente" disabled={i === 0} onClick={() => setI(i - 1)}><ChevronRight className="size-5" /></button>
          </div>
          <div className="echo-mini">
            <Marquee text={M} size={56} opacity={0.45} rev speed={18} />
            <div style={{ fontSize: 112, lineHeight: 0.86, textAlign: 'center' }}>{M.slice(0, 3)}</div>
            <Marquee text={M} size={56} opacity={0.45} speed={18} />
          </div>
          <div className="lbl"><small>Reporte del mes</small><b>{name}</b>{isNew && <span className="new">NUEVO</span>}</div>
        </div>

        <button type="button" className="rp-cover all" onClick={() => navigate(`${base}/all`)} disabled={!first}>
          <svg className="swoosh-mini" viewBox="0 0 340 300" preserveAspectRatio="none"><path d="M -20 230 C 80 300, 220 260, 230 160 C 240 70, 140 60, 160 150 C 180 240, 300 260, 380 200" fill="none" stroke="#2fbf4f" strokeWidth="34" strokeLinecap="round" opacity=".9" /></svg>
          <div className="bigt">Desde<br /><i>el</i> día<br />uno.
            {first && <span className="since">Desde el {new Date(first).toLocaleDateString('es', { day: 'numeric', month: 'long' })}</span>}
          </div>
          <div className="bags3">
            {flavors.slice(0, 3).map((f, j) => <Bag key={f.id} flavor={f} style={[{ left: 0, transform: 'rotate(-16deg)' }, { left: 63, bottom: 16, transform: 'rotate(-2deg)' }, { left: 126, transform: 'rotate(14deg)' }][j]} />)}
          </div>
        </button>
      </div>
    </Screen>
  );
}
