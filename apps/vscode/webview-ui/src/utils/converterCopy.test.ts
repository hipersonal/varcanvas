import { describe, it, expect } from 'vitest';
import { converterStatusLine, statusTitle, writtenByCaption } from './converterCopy';

describe('converterStatusLine', () => {
  it('says nothing while in sync', () => {
    expect(converterStatusLine({ status: 'inSync', drift: 0, live: true })).toBeUndefined();
  });

  it('tells an edited output from an out-of-date one', () => {
    expect(converterStatusLine({ status: 'drifted', drift: 1, cause: 'output', live: true }))
      .toEqual({ text: 'Edited · 1 step differ', tone: 'warn' });
    expect(converterStatusLine({ status: 'drifted', drift: 3, cause: 'input', live: true }))
      .toEqual({ text: 'Out of date · 3 steps to update', tone: 'warn' });
  });

  it('names a paused link and a missing end', () => {
    expect(converterStatusLine({ status: 'paused', drift: 2, live: true })?.tone).toBe('muted');
    expect(converterStatusLine({ status: 'sourceMissing', drift: 0, live: true })?.text).toBe('Input set not found');
    expect(converterStatusLine({ status: 'targetMissing', drift: 0, live: true })?.text).toBe('Output set not found');
  });
});

describe('statusTitle', () => {
  it('has a title for every status', () => {
    for (const s of ['inSync', 'drifted', 'paused', 'sourceMissing', 'targetMissing'] as const) {
      expect(statusTitle(s)).toBeTruthy();
    }
  });
});

describe('converterStatusLine — a converter waiting for sets', () => {
  it('says what it is waiting for, calmly and briefly (the card is narrow)', () => {
    expect(converterStatusLine({ status: 'incomplete', drift: 0, live: true, open: 'both' })).toEqual({ text: 'No sets attached', tone: 'muted' });
    expect(converterStatusLine({ status: 'incomplete', drift: 0, live: true, open: 'input' })?.text).toBe('No input set');
    expect(converterStatusLine({ status: 'incomplete', drift: 0, live: true, open: 'output' })?.text).toBe('No output set');
  });

  it('has a title for the status', () => {
    expect(statusTitle('incomplete')).toBe('Not attached');
  });
});

describe('a colour-ramp generator (VAR-33)', () => {
  it('has its set say where its steps come from', () => {
    expect(writtenByCaption({ kind: 'generator', detail: 'blue-seed' })).toBe('→ blue-seed');
    expect(writtenByCaption({ kind: 'setReversal', detail: 'color-brand-*' })).toBe('color-brand-* (reversed)');
  });

  it('says nothing while linked, and names what is missing in terms of a seed', () => {
    expect(converterStatusLine({ status: 'linked', drift: 0, live: true, kind: 'generator' })).toBeUndefined();
    expect(converterStatusLine({ status: 'incomplete', drift: 0, live: true, open: 'input', kind: 'generator' })?.text).toBe('No seed token');
    expect(converterStatusLine({ status: 'incomplete', drift: 0, live: true, open: 'input', kind: 'setReversal' })?.text).toBe('No input set');
    expect(converterStatusLine({ status: 'sourceMissing', drift: 0, live: true, kind: 'generator' })?.text).toBe('Seed token not found');
    expect(statusTitle('linked')).toBe('Linked');
  });
});

describe('converterStatusLine — on a loop', () => {
  it('says it is on a loop whatever else is true of it, but not while it waits for a set', () => {
    expect(converterStatusLine({ status: 'inSync', drift: 0, live: true, loop: true })).toEqual({ text: 'Loop · copies values', tone: 'warn' });
    expect(converterStatusLine({ status: 'drifted', drift: 2, cause: 'input', live: true, loop: true })?.text).toBe('Loop · copies values');
    expect(converterStatusLine({ status: 'incomplete', drift: 0, live: true, loop: true, open: 'input' })?.tone).toBe('muted');
  });
});
