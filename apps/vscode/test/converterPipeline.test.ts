// The whole path, on the project from the bug report: a stylesheet where the
// dark `color-primary` takes the brand steps in reverse order.
//   css text → tokens → cards → detected reversal → status → apply → in sync
import { describe, it, expect } from 'vitest';
import { parseCssText } from '../src/lib/cssParse';
import {
  buildCompareCtx, detectReversals, evaluateConverter, refOfCard, syncConverters, viewConverters,
  type ConverterState, type SidecarConverter,
} from '../src/lib/converters';
import { planReversalCss } from '../src/lib/converterApply';
import { setViewOf } from '../src/lib/setMapping';
import { computeLevels, computeTypes, describeCssThemes, detectCollections, type CollectionEntry, type TokenEntry } from '../src/tokenParser';

const STEPS = ['50', '100', '200', '300', '400', '500', '600', '700', '800', '900'];
const HEX   = ['#e0f2ff', '#bfe3ff', '#93ccff', '#60adff', '#3b8dff', '#1a6dff', '#0a53d6', '#0a3fa8', '#0a2d7a', '#0a1d4d'];

const block = (selector: string, decls: string[]) => `${selector} {\n${decls.map(d => `  ${d}`).join('\n')}\n}\n`;
const brandDecls   = STEPS.map((s, i) => `--color-brand-${s}: ${HEX[i]};`);
const lightDecls   = STEPS.map(s => `--color-primary-${s}: var(--color-brand-${s});`);
const darkDecls    = (pick: (i: number) => string) => STEPS.map((s, i) => `--color-primary-${s}: var(--color-brand-${pick(i)});`);
const reversed     = (i: number) => STEPS[9 - i];

function css(dark: string[]) {
  return block(':root', [...brandDecls, ...lightDecls]) + '\n' + block('[data-theme="dark"]', dark);
}

async function graphOf(text: string) {
  const map = new Map<string, TokenEntry>();
  await parseCssText(text, 'tokens.css', map);
  computeLevels(map);
  computeTypes(map);
  const cards = detectCollections(map);
  const tokens = [...map.values()];
  const ctx = buildCompareCtx([...tokens, ...cards.flatMap(c => c.tokens)]);
  return { map, cards: cards as CollectionEntry[], ctx, themes: describeCssThemes(map) };
}

const empty: ConverterState = { converters: [], dismissed: [] };

describe('light/dark inference, from the stylesheet', () => {
  it('finds the default and the dark theme, and says why', async () => {
    const { themes } = await graphOf(css(darkDecls(reversed)));
    expect(themes.themes).toEqual(['light', 'dark']);
    expect(themes.defaultTheme).toBe('light');
    expect(themes.themeInfo.map(t => [t.id, t.scheme, t.isDefault])).toEqual([['light', 'light', true], ['dark', 'dark', false]]);
  });

  it('does not take a dark-mode component class for a theme', async () => {
    const text = css(darkDecls(reversed)) + '\n.dark-mode {\n  --color-x-50: #000;\n}\n';
    const { themes } = await graphOf(text);
    expect(themes.themes).toEqual(['light', 'dark']);
  });

  it('reads the same project written with a media query and an excluded light switch', async () => {
    const text = block(':root', [...brandDecls, ...lightDecls])
      + '@media (prefers-color-scheme: dark) {\n  :root:not([data-theme="light"]) {\n'
      + darkDecls(reversed).map(d => `    ${d}`).join('\n') + '\n  }\n}\n';
    const { themes, cards } = await graphOf(text);
    expect(themes.themeInfo.find(t => !t.isDefault)).toMatchObject({ id: 'dark', scheme: 'dark' });
    expect(detectReversals(cards, (await graphOf(text)).ctx)).toHaveLength(1);
  });
});

describe('the set cards', () => {
  it('has one card per scope, with ids that do not collide', async () => {
    const { cards } = await graphOf(css(darkDecls(reversed)));
    expect(cards.map(c => c.id)).toEqual(['--color-brand', '--color-primary', '--color-primary@dark']);
  });
});

describe('Set Reversal on the stylesheet', () => {
  it('detects the dark set as the brand set in reverse', async () => {
    const { cards, ctx } = await graphOf(css(darkDecls(reversed)));
    const found = detectReversals(cards, ctx);
    expect(found).toHaveLength(1);
    expect(found[0].source.prefix).toBe('--color-brand');
    expect(found[0].target).toMatchObject({ prefix: '--color-primary', theme: 'dark' });
  });

  it('records it once, as a live link that is in sync', async () => {
    const { cards, ctx } = await graphOf(css(darkDecls(reversed)));
    const { state } = syncConverters(empty, cards, ctx);
    const [view] = viewConverters(state.converters, cards, ctx);
    expect(view).toMatchObject({
      status: 'inSync', origin: 'detected', live: true, mode: 'ref',
      sourceId: '--color-brand', targetId: '--color-primary@dark', detail: 'color-brand-*',
    });
  });

  it('finds nothing when the dark set is the light set again', async () => {
    const { cards, ctx } = await graphOf(css(darkDecls(i => STEPS[i])));
    expect(detectReversals(cards, ctx)).toEqual([]);
  });

  it('finds nothing when the dark set is only partly reversed', async () => {
    const { cards, ctx } = await graphOf(css(darkDecls(i => (i === 4 ? STEPS[4] : STEPS[9 - i]))));
    expect(detectReversals(cards, ctx)).toEqual([]);
  });

  it('follows a brand step that changes — the link is unaffected, the values flow through var()', async () => {
    const text = css(darkDecls(reversed)).replace('--color-brand-900: #0a1d4d', '--color-brand-900: #000000');
    const { cards, ctx } = await graphOf(text);
    expect(detectReversals(cards, ctx)).toHaveLength(1);
  });

  it('pauses the link when someone edits a dark step by hand, and reports the step', async () => {
    const original = await graphOf(css(darkDecls(reversed)));
    const { state } = syncConverters(empty, original.cards, original.ctx);

    const edited = await graphOf(css(darkDecls(i => (i === 2 ? '100' : reversed(i)))));
    const out = syncConverters(state, edited.cards, edited.ctx);
    expect(out.state.converters[0].paused).toBe(true);
    const [view] = viewConverters(out.state.converters, edited.cards, edited.ctx);
    expect(view).toMatchObject({ status: 'paused', drift: 1 });
  });

  it('writes a user-made reversal into the dark block only, and then reads as in sync', async () => {
    // The dark block starts as a straight copy of light — not a reversal.
    const before = css(darkDecls(i => STEPS[i]));
    const { cards, ctx } = await graphOf(before);
    const brand = cards.find(c => c.id === '--color-brand')!;
    const dark  = cards.find(c => c.id === '--color-primary@dark')!;
    const conv: SidecarConverter = {
      id: 'rev:--color-primary|dark', kind: 'setReversal', source: refOfCard(brand),
      target: { prefix: '--color-primary', scope: dark.scope, theme: 'dark' },
      params: { mode: 'steps' }, origin: 'user', live: true,
    };
    expect(evaluateConverter(conv, cards, ctx)).toMatchObject({ status: 'drifted', cause: 'input' });

    const plan = planReversalCss(setViewOf(brand), {
      prefix: dark.prefix, scope: dark.scope, file: 'tokens.css', tokens: dark.tokens,
    }, () => before);
    expect(plan.refused).toBeUndefined();
    expect(plan.notFound).toEqual([]);
    const after = plan.files.get('tokens.css')!;

    // The light block is untouched…
    expect(after.slice(0, after.indexOf('[data-theme="dark"]')))
      .toBe(before.slice(0, before.indexOf('[data-theme="dark"]')));
    // …and read again, the dark set is the reversal.
    const reread = await graphOf(after);
    expect(evaluateConverter(conv, reread.cards, reread.ctx).status).toBe('inSync');
    expect(detectReversals(reread.cards, reread.ctx)).toHaveLength(1);
  });
});
