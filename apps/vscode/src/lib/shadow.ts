// Shadow composite (VAR-130 Phase 4, VAR-160) — CSS `box-shadow` values as
// DTCG shadow tokens.
//
// A shadow is one or more layers, each `[inset] x y [blur [spread]] [color]`.
// Every parameter is kept as the CSS text it was written as — a literal
// (`10px`, `rgba(0,0,0,.2)`) or a reference (`var(--shadow-color)`) — so a
// parse → format round trip gives back what the author wrote, and a reference
// can be drawn as an edge onto the parameter it feeds.
//
// Pure, no imports: the host (JSON write-back) and the webview (display and
// editing) both use this file. Shared by path until the token model moves to
// its own package (VAR-118).

export interface ShadowLayer {
  inset:   boolean;
  offsetX: string;
  offsetY: string;
  /** Undefined when the source left it out (CSS defaults it to 0). */
  blur?:   string;
  spread?: string;
  /** Undefined when the source left it out (CSS defaults it to currentColor). */
  color?:  string;
}

/** The parameters of a layer, in CSS order — also the DTCG field names. */
export const SHADOW_FIELDS = ['offsetX', 'offsetY', 'blur', 'spread', 'color'] as const;
export type ShadowField = typeof SHADOW_FIELDS[number];

/** Row labels, matching the Figma card (TokenFlowNode | card-shadow-fx). */
export const SHADOW_FIELD_LABELS: Record<ShadowField, string> = {
  offsetX: 'x-offset',
  offsetY: 'y-offset',
  blur:    'blur-radius',
  spread:  'spread-radius',
  color:   'shadow-color',
};

/** Split on a separator that is not inside parentheses (`rgba(0, 0, 0, .2)` stays whole). */
export function splitTopLevel(value: string, separator: ',' | 'space'): string[] {
  const out: string[] = [];
  let depth = 0;
  let current = '';
  for (const ch of value) {
    if (ch === '(') { depth++; }
    if (ch === ')') { depth = Math.max(0, depth - 1); }
    const splits = depth === 0 && (separator === ',' ? ch === ',' : /\s/.test(ch));
    if (splits) {
      if (current.trim()) { out.push(current.trim()); }
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) { out.push(current.trim()); }
  return out;
}

const LENGTH_RE  = /^-?(\d+\.?\d*|\.\d+)([a-z]+|%)?$/i;
const CALC_RE    = /^(calc|min|max|clamp)\(/i;
const VAR_RE     = /^var\(\s*(--[\w-]+)\s*(,.*)?\)$/;
const COLOR_FN   = /^(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix|light-dark)\(/i;
const COLOR_WORD = /^(#[0-9a-f]{3,8}|transparent|currentcolor|[a-z]+)$/i;
/** A `var()` whose name says it holds a colour — decides an otherwise ambiguous reference. */
const COLOR_NAME = /colou?r|shadow-c|fill|tint|shade|ink/i;

const isLength = (t: string) => LENGTH_RE.test(t) || CALC_RE.test(t);
const isColor  = (t: string) => COLOR_FN.test(t) || (COLOR_WORD.test(t) && !isLength(t) && !VAR_RE.test(t));

/** The custom property a parameter points at, when it is exactly one `var()`. */
export function refOf(value: string | undefined): string | undefined {
  return value ? VAR_RE.exec(value.trim())?.[1] : undefined;
}

function parseLayer(text: string): ShadowLayer | null {
  const tokens = splitTopLevel(text, 'space');
  const inset  = tokens.some(t => t.toLowerCase() === 'inset');
  const items  = tokens.filter(t => t.toLowerCase() !== 'inset');

  // CSS lets the colour sit first or last. A literal colour settles it; a
  // `var()` is ambiguous (it could hold a length), so it is only read as the
  // colour when it sits at an end AND either its name says colour or the
  // lengths are already complete without it.
  let color: string | undefined;
  const lastIdx = items.length - 1;
  const literal = items.findIndex(isColor);
  if (literal !== -1) {
    color = items.splice(literal, 1)[0];
  } else if (items.length >= 3) {
    const pickVar = (i: number) => {
      const name = refOf(items[i]);
      if (!name) { return false; }
      const others = items.filter((_, j) => j !== i);
      return COLOR_NAME.test(name) || others.length >= 2 && others.every(isLength);
    };
    if (pickVar(lastIdx))  { color = items.splice(lastIdx, 1)[0]; }
    else if (pickVar(0))   { color = items.splice(0, 1)[0]; }
  }

  if (items.length < 2 || items.length > 4) { return null; }
  if (!items.every(t => isLength(t) || VAR_RE.test(t))) { return null; }
  const [offsetX, offsetY, blur, spread] = items;
  return { inset, offsetX, offsetY, blur, spread, color };
}

/** Parse a CSS `box-shadow` value into its layers; null when it is not one. */
export function parseShadow(value: string): ShadowLayer[] | null {
  const trimmed = value.trim();
  if (!trimmed || trimmed === 'none' || VAR_RE.test(trimmed)) { return null; }
  const layers = splitTopLevel(trimmed, ',').map(parseLayer);
  return layers.length > 0 && layers.every(Boolean) ? layers as ShadowLayer[] : null;
}

function formatLayer(layer: ShadowLayer): string {
  // Blur must be written if spread is; an omitted blur becomes 0 then.
  const blur = layer.blur ?? (layer.spread !== undefined ? '0' : undefined);
  return [
    layer.inset ? 'inset' : '',
    layer.offsetX, layer.offsetY, blur ?? '', layer.spread ?? '',
    layer.color ?? '',
  ].filter(Boolean).join(' ');
}

/** CSS `box-shadow` text for a list of layers — the inverse of {@link parseShadow}. */
export function formatShadow(layers: ShadowLayer[]): string {
  return layers.map(formatLayer).join(', ');
}

/** A copy of `layers` with one parameter of one layer replaced. */
export function withShadowField(
  layers: ShadowLayer[],
  layerIndex: number,
  field: ShadowField | 'inset',
  value: string,
): ShadowLayer[] {
  return layers.map((layer, i) => {
    if (i !== layerIndex) { return layer; }
    if (field === 'inset') { return { ...layer, inset: value.trim() === 'true' || value.trim() === 'inset' }; }
    const v = value.trim();
    return { ...layer, [field]: v === '' && field !== 'offsetX' && field !== 'offsetY' ? undefined : v };
  });
}

/** Handle/part id for one parameter: `blur`, or `1.blur` for the second layer on. */
export function shadowPartRole(layerIndex: number, field: ShadowField | 'inset'): string {
  return layerIndex === 0 ? field : `${layerIndex}.${field}`;
}

/** Inverse of {@link shadowPartRole}. */
export function parseShadowPartRole(role: string): { layer: number; field: ShadowField | 'inset' } | null {
  const m = /^(?:(\d+)\.)?(offsetX|offsetY|blur|spread|color|inset)$/.exec(role);
  return m ? { layer: m[1] ? Number(m[1]) : 0, field: m[2] as ShadowField | 'inset' } : null;
}

// ── DTCG ────────────────────────────────────────────────────────────────────

/** DTCG dimensions need a unit; CSS allows a bare 0. */
function dimension(v: string | undefined): string {
  if (v === undefined || v === '') { return '0px'; }
  return /^-?0*\.?0+$/.test(v) ? '0px' : v;
}

/**
 * The DTCG `$value` for a shadow: one object, or an array when there are
 * several layers. `alias` turns a custom-property name into a `{group.token}`
 * alias; a `var()` it can't resolve stays verbatim.
 */
export function shadowToDtcg(
  layers: ShadowLayer[],
  alias: (cssName: string) => string | undefined,
): unknown {
  const param = (v: string | undefined, fallback: string) => {
    if (v === undefined) { return fallback; }
    const ref = refOf(v);
    return ref ? alias(ref) ?? v : v;
  };
  const objects = layers.map(l => ({
    color:   param(l.color, '#000000'),
    offsetX: param(dimension(l.offsetX), '0px'),
    offsetY: param(dimension(l.offsetY), '0px'),
    blur:    param(dimension(l.blur), '0px'),
    spread:  param(dimension(l.spread), '0px'),
    ...(l.inset ? { inset: true } : {}),
  }));
  return objects.length === 1 ? objects[0] : objects;
}
