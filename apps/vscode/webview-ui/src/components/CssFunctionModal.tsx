import { useEffect, useMemo, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { Modal } from './Modal';
import { Button } from './Button';
import { C, FieldLabel, MONO, SANS } from './ColourPicker';
import { SegmentedControl } from './ColourRampModal';
import { cssFunctionCopy as copy } from '../utils/cssFunctionCopy';
import {
  ARGUMENT_COUNT, CALC_OPERATORS, CSS_FUNCTIONS, DEFAULT_ARGUMENTS, argumentProblem, formatCssFunction,
  type CalcOperator, type CssFunction, type CssFunctionName,
} from '../../../src/lib/cssFunction';

// "New CSS function" (VAR-219): the composite modal for calc(), min(), max() and clamp().
//
// Picks the function, how many arguments it has and what each starts as, and names the token.
// Each argument becomes a connector on the card it creates, so a literal here is only a start:
// drop a token on the row to bind it. Sibling of the shade and spacing generators.

interface Props {
  open: boolean;
  onClose: () => void;
  theme?: 'light' | 'dark';
  /** Names already taken, so a clash is caught here and not after the write. */
  taken: ReadonlySet<string>;
  onCreate: (token: { name: string; value: string }) => void;
}

const fresh = (fn: CssFunctionName): CssFunction => ({ fn, args: [...DEFAULT_ARGUMENTS[fn].args], ops: [...DEFAULT_ARGUMENTS[fn].ops] });

/** `fluid gap` → `--fluid-gap`. */
const nameOf = (raw: string) => {
  const bare = raw.replace(/^--/, '').trim().replace(/\s+/g, '-');
  return bare ? `--${bare}` : '';
};

function argLabel(fn: CssFunctionName, i: number): string {
  if (fn === 'clamp') { return copy.clampLabels[i]; }
  return fn === 'calc' ? copy.operand(i + 1) : copy.argument(i + 1);
}

export function CssFunctionModal({ open, onClose, theme = 'light', taken, onCreate }: Props) {
  const [f, setF] = useState<CssFunction>(() => fresh('clamp'));
  const [raw, setRaw] = useState('');
  useEffect(() => { if (open) { setF(fresh('clamp')); setRaw(''); } }, [open]);

  const name = nameOf(raw);
  const value = useMemo(() => formatCssFunction(f), [f]);
  const problems = f.args.map(argumentProblem);
  const clash = name !== '' && taken.has(name);
  const canCreate = name !== '' && !clash && problems.every(p => p === undefined);
  const { min, max } = ARGUMENT_COUNT[f.fn];

  const setArg = (i: number, v: string) => setF(prev => ({ ...prev, args: prev.args.map((a, j) => (j === i ? v : a)) }));
  const setOp = (i: number, op: CalcOperator) => setF(prev => ({ ...prev, ops: prev.ops.map((o, j) => (j === i ? op : o)) }));
  const addArg = () => setF(prev => ({ ...prev, args: [...prev.args, '0px'], ops: prev.fn === 'calc' ? [...prev.ops, '+'] : prev.ops }));
  const removeArg = () => setF(prev => ({ ...prev, args: prev.args.slice(0, -1), ops: prev.ops.slice(0, Math.max(0, prev.args.length - 2)) }));

  const input: React.CSSProperties = {
    width: '100%', boxSizing: 'border-box', padding: '9px 13px', fontFamily: MONO, fontSize: 13, color: C.stepText,
    background: C.colSurface, border: `1px solid ${C.inputBorder}`, borderRadius: 8, outline: 'none',
  };

  return (
    <Modal
      title={copy.title}
      open={open}
      onClose={onClose}
      theme={theme}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} style={{ padding: '0 var(--spacing-16)' }}>{copy.cancel}</Button>
          <Button variant="primary" disabled={!canCreate} onClick={() => { onCreate({ name, value }); onClose(); }} style={{ padding: '0 var(--spacing-21)' }}>
            {copy.create}
          </Button>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-13)', padding: 'var(--modal-padding)' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <FieldLabel>{copy.functionLabel}</FieldLabel>
          <SegmentedControl<CssFunctionName> label={copy.functionLabel} options={[...CSS_FUNCTIONS]} value={f.fn} onChange={fn => setF(fresh(fn))} format={fn => `${fn}()`} />
          <span style={{ fontFamily: SANS, fontSize: 12, color: C.label }}>{copy.about[f.fn]}</span>
        </div>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <FieldLabel>{copy.nameLabel}</FieldLabel>
          <input
            aria-label={copy.nameLabel}
            placeholder={copy.namePlaceholder}
            value={raw}
            spellCheck={false}
            onChange={e => setRaw(e.target.value)}
            style={input}
          />
          {clash && <span role="alert" style={{ fontFamily: SANS, fontSize: 12, color: C.danger }}>{copy.nameTaken(name)}</span>}
        </label>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <FieldLabel>{copy.argumentsLabel}</FieldLabel>
            <span style={{ display: 'inline-flex', gap: 4 }}>
              <Button variant="secondary" ariaLabel={copy.removeArgument} title={copy.removeArgument} disabled={f.args.length <= min} onClick={removeArg}
                leadingIcon={<Minus size={14} strokeWidth={1.5} />} />
              <Button variant="secondary" ariaLabel={copy.addArgument} title={copy.addArgument} disabled={f.args.length >= max} onClick={addArg}
                leadingIcon={<Plus size={14} strokeWidth={1.5} />} />
            </span>
          </div>
          {f.args.map((arg, i) => (
            <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ width: 84, flexShrink: 0, fontFamily: SANS, fontSize: 12, color: C.label }}>{argLabel(f.fn, i)}</span>
                <input
                  aria-label={copy.argumentField(argLabel(f.fn, i))}
                  aria-invalid={problems[i] !== undefined || undefined}
                  value={arg}
                  spellCheck={false}
                  onChange={e => setArg(i, e.target.value)}
                  style={{ ...input, ...(problems[i] ? { borderColor: C.danger } : {}) }}
                />
              </div>
              {problems[i] && <span role="alert" style={{ fontFamily: SANS, fontSize: 12, color: C.danger, paddingLeft: 92 }}>{problems[i]}</span>}
              {f.fn === 'calc' && i < f.ops.length && (
                <div style={{ paddingLeft: 92 }}>
                  <SegmentedControl<CalcOperator> label={copy.operatorAfter(i + 1)} options={[...CALC_OPERATORS]} value={f.ops[i]} onChange={op => setOp(i, op)}
                    format={op => copy.operatorSymbol[op]} />
                </div>
              )}
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <FieldLabel>{copy.valueLabel}</FieldLabel>
          <code data-testid="css-function-value" style={{ ...input, background: C.panel, overflowWrap: 'anywhere' }}>{value}</code>
        </div>
      </div>
    </Modal>
  );
}
