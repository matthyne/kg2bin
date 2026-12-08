import { describe, expect, it } from 'vitest';
import { addExampleZones, applyImport, exampleZones, pickOpen, targetZones, zonesWithChannels } from '../src/ui/openfile';
import { analyze } from '../src/core/analyze';
import { parseKgCsv } from '../src/core/csv';
import { EXAMPLES } from '../src/core/examples.gen';
import { blankRow, newProject, type Row } from '../src/core/project';

const row = (bank: string, channel: string, rx = '146.000'): Row => ({ ...blankRow(), bank, channel, rx, tx: rx, spacing: '25' });

describe('pickOpen', () => {
  const names = (n: string[]) => n.map((name) => ({ name }));
  it('prefers .bin, then .chl, then json, then csv/txt', () => {
    expect(pickOpen(names(['a.json', 'b.BIN']))).toEqual({ kind: 'bin', index: 1 });
    expect(pickOpen(names(['a.job', 'x.CHL']))).toEqual({ kind: 'chl', index: 1 });
    expect(pickOpen(names(['a.csv', 'b.json']))).toEqual({ kind: 'json', index: 1 });
    expect(pickOpen(names(['a.TXT']))).toEqual({ kind: 'table', index: 0 });
    expect(pickOpen(names(['a.CSV']))).toEqual({ kind: 'table', index: 0 });
  });
  it('a lone .job has no channels; unknown types are unknown; empty is null', () => {
    expect(pickOpen(names(['a.JOB']))).toEqual({ kind: 'job', index: 0 });
    expect(pickOpen(names(['a.png']))).toEqual({ kind: 'unknown', index: 0 });
    expect(pickOpen([])).toBeNull();
  });
});

describe('applyImport', () => {
  const base = { ...newProject(), name: 'KEEP', rows: [row('0', '1'), blankRow(), row('1', '5')] };
  it('replace swaps the rows, sets the name and turns on 4 zones when needed', () => {
    const r = applyImport(base, [row('2', '1')], 'replace', 'NEW');
    expect(r.project.rows).toEqual([row('2', '1')]);
    expect(r.project.name).toBe('NEW');
    expect(r.project.zones).toBe(4);
    expect(r.zonesTurnedOn).toBe(true);
  });
  it('replace keeps the name when none is given and goes back to 2 zones', () => {
    const r = applyImport({ ...base, zones: 4 }, [row('0', '1')], 'replace');
    expect(r.project.name).toBe('KEEP');
    expect(r.project.zones).toBe(2);
    expect(r.zonesTurnedOn).toBe(false);
  });
  it('append keeps the non-blank rows, then adds; a project already on 4 zones stays', () => {
    const r = applyImport(base, [row('0', '9')], 'append');
    expect(r.project.rows).toEqual([row('0', '1'), row('1', '5'), row('0', '9')]);
    expect(r.project.name).toBe('KEEP');
    expect(applyImport({ ...base, zones: 4 }, [row('0', '9')], 'append').project.zones).toBe(4);
    expect(applyImport(base, [row('3', '9')], 'append').zonesTurnedOn).toBe(true);
  });
  it('does not mutate its input', () => {
    const before = JSON.stringify(base);
    applyImport(base, [row('3', '1')], 'replace', 'X');
    expect(JSON.stringify(base)).toBe(before);
  });
});

describe('adding an example to a zone', () => {
  const ex = (id: string) => parseKgCsv(EXAMPLES.find((e) => e.id === id)!.csv);
  const marine = ex('marine'), uhfcb = ex('uhfcb');

  it('lists the zones an example uses', () => {
    expect(exampleZones(marine)).toEqual([0]);
    expect(exampleZones(uhfcb)).toEqual([0, 1]);
  });

  it('whole zones only: the zones must fit in 1-4', () => {
    expect(targetZones(2, 2)).toEqual([2, 3]);
    expect(targetZones(2, 3)).toBeNull();
    const p = { ...newProject(), radio: 'saw999' as const };
    expect(() => addExampleZones(p, uhfcb, [0, 1], 3)).toThrow('2 zones won\'t fit from zone 4: pick zone 1-3');
  });

  it('puts VHF Marine into zone 2, replacing what was there and keeping the other zones', () => {
    const p = { ...newProject(), rows: [row('0', '1'), row('1', '7'), blankRow(), row('1', '8')] };
    expect(zonesWithChannels(p, [1])).toEqual([1]);
    const r = addExampleZones(p, marine, [0], 1);
    expect(r.added).toBe(99);
    expect(r.zonesTurnedOn).toBe(false);
    expect(r.project.rows[0]).toEqual(row('0', '1'));
    expect(r.project.rows.slice(1, 100).every((x) => x.bank === '1')).toBe(true);
    expect(r.project.rows.slice(1, 100).map(({ bank, ...rest }) => rest)).toEqual(marine.map(({ bank, ...rest }) => rest));
    expect(r.project.rows[100]).toEqual(blankRow());
    expect(r.project.rows).toHaveLength(101);
  });

  it('UHF CB zones 1-2 into zones 2-3 turns on 4 zones and builds', () => {
    const p = { ...newProject(), radio: 'saw999' as const };
    const r = addExampleZones(p, uhfcb, [0, 1], 1);
    expect(r.targets).toEqual([1, 2]);
    expect(r.zonesTurnedOn).toBe(true);
    expect(r.project.zones).toBe(4);
    const whole = analyze({ ...p, rows: uhfcb, zones: 2 });
    const moved = analyze(r.project);
    expect(moved.channels.length).toBe(whole.channels.length);
    expect(moved.channels.every((c) => c.bank === 1 || c.bank === 2)).toBe(true);
  });

  it('only the selected example zone: UHF CB zone 2 into zone 1', () => {
    const r = addExampleZones({ ...newProject(), radio: 'saw999' }, uhfcb, [1], 0);
    expect(r.added).toBe(uhfcb.filter((x) => x.bank === '1').length);
    expect(r.project.rows.filter((x) => x.bank !== '').every((x) => x.bank === '0')).toBe(true);
    expect(r.zonesTurnedOn).toBe(false);
  });
});
