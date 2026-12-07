import { describe, expect, it } from 'vitest';
import { applyImport, isKgCsv, pickOpen } from '../src/ui/openfile';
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

describe('isKgCsv', () => {
  it('needs bank, channel and rx_freq in the header', () => {
    expect(isKgCsv('bank,channel,rx_freq,tx_freq,desc,spacing\n0,1,146,146,x,25\n')).toBe(true);
    expect(isKgCsv('﻿"tx_freq", rx_freq ,Channel, BANK\n')).toBe(true);
    expect(isKgCsv('Location,Name,Frequency,Duplex\n0,A,146.0,\n')).toBe(false);
    expect(isKgCsv('channel,rx_freq\n')).toBe(false);
    expect(isKgCsv('')).toBe(false);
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
