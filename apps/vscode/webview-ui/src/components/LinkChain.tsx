// The link chain in the preview panel: where a token's value comes from, link by link, to the token that holds
// it, then the token itself, then what takes its value from it as a tree. A rail runs down the links above it;
// what depends on it hangs off elbows, as children do in the sidebar's category tree. A step that can be
// followed pans the canvas to its card.

import { CornerDownRight } from 'lucide-react';
import type { TokenNodeData } from './VarCanvasNode';
import { CHECKER } from '../utils/color';
import { downstream, upstream } from '../utils/linkChain';
import { linkChainCopy as copy, referenceLink } from '../utils/referenceCopy';
import './LinkChain.css';

type Step = Pick<TokenNodeData, 'name' | 'refs' | 'rawValue' | 'sampleColor' | 'displayName'>;

interface Props {
  /** The token the chain is about. */
  token: Step;
  /** Every token, to follow links through. */
  tokens: readonly Step[];
  /** Pan to a token's card. Without it the steps are labels only. */
  onFocus?: (name: string) => void;
}

const shown = (name: string, t: Step | undefined) => t?.displayName ?? name.replace(/^--/, '');

function Dot({ step, here = false }: { step: Step | undefined; here?: boolean }) {
  const cls = ['link-chain__dot', here && 'link-chain__dot--here', !step && 'link-chain__dot--missing'].filter(Boolean).join(' ');
  return step?.sampleColor
    ? <span className={cls} style={CHECKER} aria-hidden="true"><span style={{ background: step.sampleColor }} /></span>
    : <span className={cls} aria-hidden="true" />;
}

function Row({ name, step, kind, depth = 0, value, onFocus }: {
  name: string; step: Step | undefined; kind: 'up' | 'here' | 'down'; depth?: number; value?: string; onFocus?: (name: string) => void;
}) {
  const label = shown(name, step);
  const title = !step ? copy.missing(name) : kind === 'here' ? copy.here : kind === 'up' ? copy.from(label) : copy.to(label);
  const body = (
    <>
      {kind === 'down' && <CornerDownRight className="link-chain__elbow" aria-hidden="true" />}
      <Dot step={step} here={kind === 'here'} />
      <span className="link-chain__name">{label}</span>
      {value && <span className="link-chain__value">{value}</span>}
    </>
  );
  const follow = onFocus && step && kind !== 'here';
  return (
    <li
      className={`link-chain__step link-chain__step--${kind}`}
      style={kind === 'down' ? { paddingLeft: `calc(${depth - 1} * var(--link-chain-indent))` } : undefined}
      {...(kind === 'here' ? { 'aria-current': 'true' as const } : {})}
    >
      {follow
        ? <button type="button" className="link-chain__target" title={`${title}. ${referenceLink.title(label)}`} onClick={() => onFocus(name)}>{body}</button>
        : <span className="link-chain__target" title={title}>{body}</span>}
    </li>
  );
}

export function LinkChain({ token, tokens, onFocus }: Props) {
  const byName = new Map(tokens.map(t => [t.name, t]));
  const up = upstream(token.name, byName);
  const { rows: down, more } = downstream(token.name, tokens);
  // The value lives at the top of the chain: the last link up, or the token itself.
  const source = up.length > 0 ? up[up.length - 1] : token.name;
  const valueOf = (name: string) => (name === source ? byName.get(name)?.rawValue : undefined);

  return (
    <div className="link-chain">
      <p className="link-chain__summary">{copy.summary(up.length, down.length + more)}</p>
      <ol className="link-chain__list" aria-label={copy.label}>
        {[...up].reverse().map(name => (
          <Row key={`up-${name}`} name={name} step={byName.get(name)} kind="up" value={valueOf(name)} onFocus={onFocus} />
        ))}
        <Row name={token.name} step={byName.get(token.name) ?? token} kind="here" value={valueOf(token.name)} />
        {down.map(({ name, depth }) => (
          <Row key={`down-${name}`} name={name} step={byName.get(name)} kind="down" depth={depth} onFocus={onFocus} />
        ))}
        {more > 0 && <li className="link-chain__more">{copy.more(more)}</li>}
      </ol>
    </div>
  );
}
