import { describe, expect, it } from 'vitest';
import { blankRow, type Row } from '../src/core/project';
import { fillRows, pasteRows, sortRows } from '../src/ui/grid';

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
});
