import { describe, expect, it } from 'vitest';
import { blankRow, type Row } from '../src/core/project';
import { clearTones, countTones, fillRows, pasteRows, roundRow, rowOffset, sortRows } from '../src/ui/grid';

const row = (o: Partial<Row>): Row => ({ ...blankRow(), ...o });

describe('sortRows', () => {
  it('sorts by bank then channel numerically, blanks last, stable', () => {
    const rows = [
      row({ bank: '1', channel: '2', name: 'a' }),
      row({}),
      row({ bank: '0', channel: '10', name: 'b' }),
      row({ bank: '0', channel: '9', name: 'c' }),
      row({ bank: '', channel: '', rx: '1', name: 'nobank' }),
      row({ bank: '0', channel: '9', name: 'c2' }),
    ];
    expect(sortRows(rows).map((r) => r.name)).toEqual(['c', 'c2', 'b', 'a', 'nobank', '']);
  });
  it('does not mutate its input', () => {
    const rows = [row({ bank: '1', channel: '1' }), row({ bank: '0', channel: '1' })];
    sortRows(rows);
    expect(rows[0].bank).toBe('1');
  });
});

describe('fillRows', () => {
  it('overwrites from `at` and appends, using the bank of the row at `at`', () => {
    const rows = [row({ bank: '0', channel: '1', rx: '1' }), row({ bank: '1', channel: '5', rx: '2', name: 'old' })];
    const out = fillRows(rows, 1, { startCh: 10, startHz: 476_425_000, stepHz: 12_500, count: 3 });
    expect(out).toHaveLength(4);
    expect(out[0]).toEqual(rows[0]);
    expect(out.slice(1).map((r) => [r.bank, r.channel, r.rx, r.tx, r.name])).toEqual([
      ['1', '10', '476.4250', '476.4250', ''],
      ['1', '11', '476.4375', '476.4375', ''],
      ['1', '12', '476.4500', '476.4500', ''],
    ]);
  });
  it('appends when `at` is past the end (bank taken from the last row)', () => {
    const out = fillRows([row({ bank: '1', channel: '1' })], 1, { startCh: 1, startHz: 146_000_000, stepHz: 25_000, count: 2 });
    expect(out.map((r) => r.bank)).toEqual(['1', '1', '1']);
  });
  it('uses the bank given in the spec', () => {
    const out = fillRows([row({ bank: '0', channel: '1' })], 0, { startCh: 1, startHz: 146_000_000, stepHz: 25_000, count: 1, bank: '1' });
    expect(out[0].bank).toBe('1');
  });
  it('with targets (zone filter) never touches hidden rows and appends the rest', () => {
    const rows = [
      row({ bank: '1', channel: '1', rx: '146.5000', tx: '146.5000' }),
      row({}),
      row({ bank: '0', channel: '7', name: 'HIDDEN' }),
    ];
    // Zone 2 filter: visible rows 0 and 1; Fill from row 2 (index 1), count 2
    const out = fillRows(rows, 1, { startCh: 2, startHz: 146_525_000, stepHz: 25_000, count: 2, bank: '1' }, [1]);
    expect(out[0]).toBe(rows[0]);
    expect(out[2]).toBe(rows[2]);
    expect(out).toHaveLength(4);
    expect([out[1], out[3]].map((r) => [r.bank, r.channel, r.rx])).toEqual([['1', '2', '146.5250'], ['1', '3', '146.5500']]);
  });
});

describe('pasteRows', () => {
  it('maps zone (1-based) to bank and columns in grid order, appending rows', () => {
    const rows = [row({ bank: '0', channel: '1' })];
    const out = pasteRows(rows, 0, '2\t5\t146.5\t147.1\t25\t88.5\tNAME\r\n1\t6\t146.6\t\t\t\tX\r\n');
    expect(out).toHaveLength(2);
    expect(out[0]).toEqual(row({ bank: '1', channel: '5', rx: '146.5', tx: '147.1', spacing: '25', txTone: '88.5', name: 'NAME' }));
    expect(out[1]).toEqual(row({ bank: '0', channel: '6', rx: '146.6', name: 'X' }));
  });
  it('leaves fields unchanged for missing trailing columns', () => {
    const rows = [row({ bank: '0', channel: '1', rx: '1', tx: '2', spacing: '25', txTone: '88.5', name: 'keep' })];
    const out = pasteRows(rows, 0, '2\t7\t146.5');
    expect(out[0]).toEqual({ ...rows[0], bank: '1', channel: '7', rx: '146.5' });
  });
  it('starts at `at` and leaves earlier rows alone', () => {
    const rows = [row({ channel: '1' }), row({ channel: '2' })];
    const out = pasteRows(rows, 1, '1\t9\t100');
    expect(out[0]).toBe(rows[0]);
    expect(out[1].channel).toBe('9');
  });
  it('without a tone column the name comes after spacing', () => {
    const out = pasteRows([row({})], 0, '1\t3\t446.0\t446.0\t12.5\tCB 3', false);
    expect(out[0]).toMatchObject({ spacing: '12.5', txTone: '', name: 'CB 3' });
  });
  it('with targets (zone filter) skips hidden rows and appends the rest in the filtered zone', () => {
    const rows = [
      row({ bank: '0', channel: '1', name: 'a' }),
      row({ bank: '1', channel: '1', name: 'hidden' }),
      row({ bank: '0', channel: '2', name: 'b' }),
    ];
    const out = pasteRows(rows, 0, 'x\t10\t100\n1\t11\t101\n\t12\t102', true, [0, 2], '0');
    expect(out[1]).toBe(rows[1]);
    expect(out).toHaveLength(4);
    expect(out.map((r) => r.channel)).toEqual(['10', '1', '11', '12']);
    expect(out[3].bank).toBe('0');            // new row: the filtered zone (empty zone cell keeps it)
  });
  it('a zone column in the paste wins over the filtered zone for appended rows', () => {
    const out = pasteRows([row({ bank: '0' })], 0, '2\t1\t100\n2\t2\t101', true, [0], '0');
    expect(out.map((r) => r.bank)).toEqual(['1', '1']);
  });
  it('without targets an empty zone cell clears the bank like any other empty cell', () => {
    const out = pasteRows([row({ bank: '1', channel: '1' })], 0, '\t5\t100');
    expect(out[0]).toMatchObject({ bank: '', channel: '5', rx: '100' });
  });
  it('keeps a non-numeric zone as typed so analysis flags it', () => {
    expect(pasteRows([row({})], 0, 'x\t1')[0].bank).toBe('x');
  });
  it('a column of Rx values pasted into the Rx column fills Rx and leaves zone and channel alone', () => {
    const rows = [row({ bank: '0', channel: '1' }), row({ bank: '0', channel: '2' }), row({ bank: '1', channel: '3' })];
    const out = pasteRows(rows, 0, '146.5000\n146.5250\n146.5500\n', true, undefined, '', 'rx');
    expect(out.map((r) => [r.bank, r.channel, r.rx, r.tx])).toEqual([
      ['0', '1', '146.5000', ''], ['0', '2', '146.5250', ''], ['1', '3', '146.5500', ''],
    ]);
  });
  it('starts at the given column and fills the columns to its right', () => {
    const out = pasteRows([row({ bank: '1', channel: '4', txTone: '88.5' })], 0, '146.5\t147.1\t25\t\tNAME', true, undefined, '', 'rx');
    expect(out[0]).toEqual(row({ bank: '1', channel: '4', rx: '146.5', tx: '147.1', spacing: '25', txTone: '', name: 'NAME' }));
    const noTone = pasteRows([row({ bank: '1', channel: '4' })], 0, '147.1\t12.5\tN', false, undefined, '', 'tx');
    expect(noTone[0]).toMatchObject({ bank: '1', channel: '4', tx: '147.1', spacing: '12.5', name: 'N' });
    const name = pasteRows([row({ channel: '1' }), row({ channel: '2' })], 0, 'A\nB', true, undefined, '', 'name');
    expect(name.map((r) => [r.channel, r.name])).toEqual([['1', 'A'], ['2', 'B']]);
  });
  it('a paste into the channel column with a zone filter keeps the rows\' zone and skips hidden rows', () => {
    const rows = [row({ bank: '1', channel: '1' }), row({ bank: '0', channel: '9', name: 'hidden' }), row({ bank: '1', channel: '2' })];
    const out = pasteRows(rows, 0, '5\t146.5\n6\t146.6\n7\t146.7', true, [0, 2], '1', 'channel');
    expect(out[1]).toBe(rows[1]);
    expect(out.map((r) => [r.bank, r.channel, r.rx])).toEqual([['1', '5', '146.5'], ['0', '9', ''], ['1', '6', '146.6'], ['1', '7', '146.7']]);
  });
});

describe('tones on a radio without CTCSS', () => {
  it('countTones counts rows with a tone; clearTones clears them all', () => {
    const rows = [row({ txTone: '88.5' }), row({ txTone: 'none' }), row({}), row({ txTone: ' 123.0 ', name: 'n' })];
    expect(countTones(rows)).toBe(2);
    const out = clearTones(rows);
    expect(out.map((r) => r.txTone)).toEqual(['', '', '', '']);
    expect(out[3].name).toBe('n');
    expect(countTones(out)).toBe(0);
    expect(rows[0].txTone).toBe('88.5');
  });
});

describe('roundRow', () => {
  it('Auto spacing keeps an Rx that is on a grid and rounds Tx to that step', () => {
    const out = roundRow(row({ rx: '146.5125', tx: '146.5130' }), 'kg107');
    expect(out).toMatchObject({ rx: '146.5125', tx: '146.5125' });
  });
  it('Auto spacing with no step for Rx uses 25 kHz on the KG107 and 12.5 kHz on the Sawtron 999', () => {
    expect(roundRow(row({ rx: '146.5130', tx: '146.5130' }), 'kg107')).toMatchObject({ rx: '146.5250', tx: '146.5250' });
    expect(roundRow(row({ rx: '476.4310', tx: '' }), 'saw999')).toMatchObject({ rx: '476.4250', tx: '' });
  });
  it('a set spacing wins', () => {
    expect(roundRow(row({ rx: '146.5130', tx: '146.5130', spacing: '12.5' }), 'kg107')).toMatchObject({ rx: '146.5125', tx: '146.5125' });
  });
});

describe('rowOffset (Channels grid offset column)', () => {
  it('from the typed Rx / Tx; blank when either is missing or not a number', () => {
    const r = (rx: string, tx: string) => ({ ...blankRow(), rx, tx });
    expect(rowOffset(r('146.7', '146.1'))).toBe('−0.6');
    expect(rowOffset(r('439.4', '434.4'))).toBe('−5');
    expect(rowOffset(r('146.5', '146.5'))).toBe('');
    expect(rowOffset(r('146.5', ''))).toBe('');
    expect(rowOffset(r('', '146.5'))).toBe('');
    expect(rowOffset(r('abc', '146.5'))).toBe('');
  });
});
