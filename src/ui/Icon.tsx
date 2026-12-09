const P: Record<string, string> = {
  gem: 'M12 3l6 9-6 9-6-9z', cards: 'M4 6h10v14H4zM10 6V3h10v14h-6', medal: 'M12 3l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.500 9.200l5.900-.8z',
  undo: 'M8 5 4 9l4 4M4 9h9a6 6 0 0 1 0 12H9', redo: 'm16 5 4 4-4 4m4-4h-9a6 6 0 0 0 0 12h4',
  round: 'M4 12a8 8 0 1 0 3-6.2M4 4v5h5M12 8v4l3 2', pause: 'M8 5v14M16 5v14', play: 'M7 4v16l13-8z', skip: 'M5 5v14l9-7zM18 5v14',
  fit: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5', sound: 'M4 9v6h4l5 4V5L8 9zM17 9a4 4 0 0 1 0 6M19.5 6.5a8 8 0 0 1 0 11', mute: 'M4 9v6h4l5 4V5L8 9zM17 9l5 6M22 9l-5 6',
  help: 'M9 9a3 3 0 1 1 4 2.8c-.8.4-1 1-1 2.2M12 18v.5', gear: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3', open: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 6.8-1.2',
  bolt: 'M13 3 5 14h6l-1 7 8-11h-6z', data: 'M12 3l7 9-7 9-7-9zM5 12h14', close: 'M6 6l12 12M18 6 6 18', move: 'M5 6l6 6-6 6M13 6l6 6-6 6', flag: 'M6 21V4h11l-2 4 2 4H6',
};
export function Icon({ name }: { name: string }) {
  return <svg className={`icon icon-${name}`} viewBox="0 0 24 24" aria-hidden="true"><path d={P[name]} /></svg>;
}
export function IconButton({ icon, label, id, disabled, onClick }: { icon: string; label: string; id: string; disabled?: boolean; onClick: () => void }) {
  return <button className="tool" aria-label={label} title={label} data-testid={id} disabled={disabled} onClick={e => { if (e.detail) e.currentTarget.blur(); onClick(); }}><Icon name={icon} /></button>;
}
