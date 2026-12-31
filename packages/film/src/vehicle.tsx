import type { TravelMode } from '@film/core';

/** Sylwetki pojazdów; samolot z góry (dziób w prawo), reszta z boku (przód w prawo). Środek w (0, 0). */
export function Vehicle({ mode, size, color }: { mode: TravelMode; size: number; color: string }) {
  return (
    <svg width={size} height={size} viewBox="-50 -50 100 100" style={{ position: 'absolute', left: -size / 2, top: -size / 2, overflow: 'visible', color, filter: 'drop-shadow(0 6px 6px rgba(0,0,0,.35))' }}>
      <g fill={color} stroke="#fff" strokeWidth={3.5} strokeLinejoin="round">{SHAPE[mode]}</g>
    </svg>
  );
}

/** Ta sama sylwetka jako zwykła ikona w tekście strony, bez cienia i pozycjonowania. */
export function VehicleIcon({ mode, className }: { mode: TravelMode; className?: string }) {
  return <svg viewBox="-50 -50 100 100" className={className} aria-hidden><g fill="currentColor" stroke="#fff" strokeWidth={3.5} strokeLinejoin="round">{SHAPE[mode]}</g></svg>;
}

const wheel = (x: number, r = 8) => <circle key={x} cx={x} cy={16} r={r} fill="#2b2b2b" />;
const glass = { fill: '#fff', stroke: 'none' };

const SHAPE: Record<TravelMode, React.ReactNode> = {
  flight: <path d="M48 0C48-4 42-6 34-6L14-6L-8-40L-18-40L-6-6L-28-6L-36-17L-43-17L-38 0L-43 17L-36 17L-28 6L-6 6L-18 40L-8 40L14 6L34 6C42 6 48 4 48 0Z" />,
  car: <><path d="M-42 14L-42 0L-30-4L-18-20L14-20L27-4L42 1L42 14Z" /><path d="M-22-5L-14-15L-3-15L-3-5ZM2-5L2-15L12-15L20-5Z" style={glass} />{wheel(-24)}{wheel(25)}</>,
  train: <><path d="M-46 14L-46-20L26-20C38-20 46-4 46 6L46 14Z" /><path d="M-40-13h14v11h-14zM-20-13h14v11h-14zM0-13h14v11H0zM21-13h7c5 1 9 6 11 11H21z" style={glass} />{wheel(-32, 6)}{wheel(-14, 6)}{wheel(14, 6)}{wheel(32, 6)}</>,
  bus: <><path d="M-44 14L-44-24L40-24L44-4L44 14Z" /><path d="M-38-17h15v13h-15zM-18-17h15v13h-15zM2-17h15v13H2zM22-17h13l3 13H22z" style={glass} />{wheel(-26)}{wheel(26)}</>,
  ferry: <><path d="M-28-4L-28-18L18-18L24-4ZM-12-18L-12-30L0-30L0-18Z" /><path d="M-46-4L48-4L36 18L-36 18Z" /><path d="M-22-13h8v5h-8zM-9-13h8v5h-8zM4-13h8v5H4z" style={glass} /></>,
  bike: <><circle cx={-24} cy={12} r={17} fill="none" stroke="#fff" strokeWidth={9} /><circle cx={24} cy={12} r={17} fill="none" stroke="#fff" strokeWidth={9} /><path d="M-24 12L-8-14L16-14L0 12ZM16-14L24 12M12-26L16-14" fill="none" stroke="#fff" strokeWidth={10} /><circle cx={-24} cy={12} r={17} fill="none" style={{ stroke: 'currentColor' }} strokeWidth={5} /><circle cx={24} cy={12} r={17} fill="none" style={{ stroke: 'currentColor' }} strokeWidth={5} /><path d="M-24 12L-8-14L16-14L0 12ZM16-14L24 12M12-26L16-14L22-26" fill="none" style={{ stroke: 'currentColor' }} strokeWidth={5} /></>,
  walk: <><circle cx={4} cy={-32} r={9} /><path d="M-4-20L10-20L16-4L27 0L24 7L10 3L7-4L4 8L16 24L14 42L5 42L6 27L-7 13L-12 27L-24 41L-31 35L-20 22L-12-8L-18-2L-20 9L-28 8L-25-7Z" /></>,
};
