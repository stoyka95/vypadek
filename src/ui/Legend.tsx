import { TYPE_COLOR } from '../board/theme';
import { KINDS } from '../engine/content';
import { KIND_STORY } from '../engine/finds';
import { RULES } from '../engine/engine';
import { FIELD } from './text';
import { Icon, IconButton, KIND_ICON } from './Icon';
import type { FieldType } from '../engine/types';

const ORDER: FieldType[] = ['fragment', 'vault', 'core', 'power', 'tube', 'terminal', 'dock', 'interference', 'junction', 'corridor'];

/** Co je co na plánu: ikona, jméno a jedna věta. */
export function Legend({ onClose }: { onClose: () => void }) {
  return (
    <aside className="legend panel" aria-label="Co je co na plánu" data-testid="legend">
      <header><h2>Co je co</h2><IconButton icon="close" label="Zavřít vysvětlivky" id="legend-close" onClick={onClose} /></header>
      <dl>
        {ORDER.map(t => <div key={t} style={{ ['--k' as string]: TYPE_COLOR[t] }}><dt><Icon name={FIELD[t].icon} />{FIELD[t].name}</dt><dd>{FIELD[t].desc}</dd></div>)}
        <div style={{ ['--k' as string]: '#ffd36a' }}><dt><Icon name="crate" />Zásilka</dt><dd>Karta navíc. Stačí přes ni projít.</dd></div>
        <div style={{ ['--k' as string]: '#4fe0d0' }}><dt><Icon name="lock" />Šachta</dt><dd>Zamčená zkratka. Odemkneš ji energií.</dd></div>
      </dl>
      <h3>Sektory a jejich data</h3>
      <ul>{KINDS.map((k, i) => <li key={k.name} style={{ ['--k' as string]: k.color }}><b>{i + 1}</b>{k.zone}<span><Icon name={KIND_ICON[i]} />{k.plural}</span><small>{KIND_STORY[i].what}. {KIND_STORY[i].why}</small></li>)}</ul>
      <p className="hint">Od každého jeden najednou: +{RULES.set} bodů.</p>
    </aside>
  );
}
