const P: Record<string, string> = {
  gem: 'M12 3l6 9-6 9-6-9z', cards: 'M4 6h10v14H4zM10 6V3h10v14h-6', medal: 'M12 3l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.500 9.200l5.900-.8z',
  undo: 'M8 5 4 9l4 4M4 9h9a6 6 0 0 1 0 12H9', redo: 'm16 5 4 4-4 4m4-4h-9a6 6 0 0 0 0 12h4',
  round: 'M4 12a8 8 0 1 0 3-6.2M4 4v5h5M12 8v4l3 2', pause: 'M8 5v14M16 5v14', play: 'M7 4v16l13-8z', skip: 'M5 5v14l9-7zM18 5v14',
  fit: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5', sound: 'M4 9v6h4l5 4V5L8 9zM17 9a4 4 0 0 1 0 6M19.5 6.5a8 8 0 0 1 0 11', mute: 'M4 9v6h4l5 4V5L8 9zM17 9l5 6M22 9l-5 6',
  help: 'M9 9a3 3 0 1 1 4 2.8c-.8.4-1 1-1 2.2M12 18v.5', gear: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3', open: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 6.8-1.2',
  bolt: 'M13 3 5 14h6l-1 7 8-11h-6z', data: 'M12 3l7 9-7 9-7-9zM5 12h14', close: 'M6 6l12 12M18 6 6 18', move: 'M5 6l6 6-6 6M13 6l6 6-6 6', flag: 'M6 21V4h11l-2 4 2 4H6',
  core: 'M10 3h4v7h5l-7 7-7-7h5zM4 20h16', home: 'M3 12 12 4l9 8h-3v8H6v-8z', screen: 'M4 5h16v11H4zM8 20h8M7 9h7M7 12h10',
  cog: 'M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7M12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.200 2.200M16.200 16.200l2.200 2.200M18.400 5.600l-2.200 2.200M7.800 16.200l-2.200 2.200',
  noise: 'M12 4 2.500 20h19zM12 10v4.500M12 17v.2', fork: 'M12 21v-8M12 13 5 5M12 13l7-8M5 9.500V5h4.500M14.500 5H19v4.500', dots: 'M4 12h3M10.500 12h3M17 12h3',
  vault: 'M4 4h16v15H4zM6 19v2M18 19v2M12 8a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7M12 6v2M12 15v2M6.500 11.500h2M15.500 11.500h2', tube: 'M3 8h7a5 5 0 0 1 5 5v1M3 14h5M11 11l4 4 4-4M15 21h4',
  photo: 'M4 4h16v16H4zM4 16l5-5 4 4 2.500-2.500L20 17M15.500 7.500a1.500 1.500 0 1 0 .1 0', wave: 'M4 9v6h4l5 4V5L8 9zM16.500 9a4 4 0 0 1 0 6M19 6.500a8 8 0 0 1 0 11', vial: 'M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3M7.500 15h9',
  file: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6',
  crate: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8', list: 'M4 6h2M10 6h10M4 12h2M10 12h10M4 18h2M10 18h10', goal: 'M5 12l5 5 9-11', swords: 'M5 5l14 14M19 5 5 19',
};
/** Ikona podle druhu dat: obraz, zvuk, vzorek. */
export const KIND_ICON = ['photo', 'wave', 'vial'] as const;
/** Tvar ikony pro kreslení do vlastního obrázku. */
export const iconPath = (name: string) => P[name];
export function Icon({ name }: { name: string }) {
  return <svg className={`icon icon-${name}`} viewBox="0 0 24 24" aria-hidden="true"><path d={P[name]} /></svg>;
}
export function IconButton({ icon, label, id, disabled, onClick }: { icon: string; label: string; id: string; disabled?: boolean; onClick: () => void }) {
  return <button className="tool" aria-label={label} title={label} data-testid={id} disabled={disabled} onClick={e => { if (e.detail) e.currentTarget.blur(); onClick(); }}><Icon name={icon} /></button>;
}
/** Tvar trupu dronu, aby hráče nerozlišovala jen barva. */
export function Hull({ i }: { i: number }) {
  const n = [4, 3, 6, 24][i];
  const pts = Array.from({ length: n }, (_, k) => { const a = (k / n) * Math.PI * 2 - Math.PI / 2; return `${12 + Math.cos(a) * 10},${12 + Math.sin(a) * 10}`; }).join(' ');
  return <svg className="hull" viewBox="0 0 24 24" aria-hidden="true"><polygon points={pts} /><circle cx="12" cy="12" r="3" /></svg>;
}
