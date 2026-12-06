import { describe, expect, it } from 'vitest';
import { convert, guessMapping, parseTable, type ImportOptions } from '../src/core/import';

const opts: ImportOptions = { radio: 'kg107', zones: 2, bank: 0, firstChannel: 1, useFileNumbers: true };
const run = (text: string, o: Partial<ImportOptions> = {}) => {
  const t = parseTable(text);
  const { mapping, start } = guessMapping(t);
  return { format: mapping.format, rows: convert(t, start, mapping, { ...opts, ...o }) };
};

const CHIRP =
  'Location,Name,Frequency,Duplex,Offset,Tone,rToneFreq,cToneFreq,DtcsCode,DtcsPolarity,Mode,TStep,Skip,Comment\n' +
  '0,VK3RML,146.700000,-,0.600000,Tone,91.5,88.5,023,NN,FM,5.00,,\n' +
  '1,SIMPLEX,146.500000,,0.000000,,88.5,88.5,023,NN,NFM,5.00,,\n' +
  '2,TSQL,147.000000,+,0.600000,TSQL,88.5,123.0,023,NN,FM,5.00,,\n' +
  '3,SPLIT,146.900000,split,147.500000,,88.5,88.5,023,NN,FM,5.00,,\n' +
  '4,RXONLY,147.100000,off,0.000000,,88.5,88.5,023,NN,FM,5.00,,\n' +
  '5,DSTAR,146.400000,,0.000000,,88.5,88.5,023,NN,DV,5.00,,\n' +
  '6,DCS,146.450000,,0.000000,DTCS,88.5,88.5,023,NN,FM,5.00,,\n';

describe('CSV import', () => {
  it('reads CHIRP / RepeaterBook exports', () => {
    const { format, rows } = run(CHIRP);
    expect(format).toBe('CHIRP / RepeaterBook');
    const r = rows.map((x) => x.row);
    expect(r[0]).toEqual({ bank: '0', channel: '1', rx: '146.7000', tx: '146.1000', spacing: '25', txTone: '91.5', name: 'VK3RML' });
    expect(r[1]).toMatchObject({ channel: '2', rx: '146.5000', tx: '146.5000', txTone: '' });
    expect(r[2]).toMatchObject({ tx: '147.6000', txTone: '123.0' });
    expect(r[3]).toMatchObject({ tx: '147.5000' });
    expect(r[4]).toMatchObject({ tx: '' });
    expect(rows[4].ok).toBe(true);
    expect(rows[5].ok).toBe(false);
    expect(rows[6]).toMatchObject({ ok: true });
    expect(rows[6].reason).toMatch(/tone mode DTCS/);
  });

  it('RepeaterBook duplex - with offset 0.6 gives tx = rx - 0.6', () => {
    const { rows } = run('Location,Name,Frequency,Duplex,Offset,Tone,rToneFreq,cToneFreq,Mode\n1,R,146.9500,-,0.6,Tone,100.0,100.0,FM\n');
    expect(rows[0].row).toMatchObject({ rx: '146.9500', tx: '146.3500', txTone: '100.0' });
  });

  it('drops tones for the Sawtron 999 with a reason', () => {
    const { rows } = run(CHIRP, { radio: 'saw999' });
    expect(rows[0].row.txTone).toBe('');
    expect(rows[0].reason).toMatch(/Sawtron 999 has no CTCSS/);
    expect(rows[0].include).toBe(true);
  });

  it('reads a RadioReference table copied from the web page (tab separated)', () => {
    const { format, rows } = run(
      'Frequency\tInput\tLicense\tType\tTone\tAlpha Tag\tDescription\tMode\tTag\n' +
      '146.85000\t146.25000\tKA1ABC\tRM\t100.0 PL\tCity Rptr\tCity Repeater\tFM\tHam\n' +
      '154.43000\t\tKB2XYZ\tBM\tCSQ\tFire Disp\tFire Dispatch\tFMN\tFire Dispatch\n' +
      '155.47500\t\t\tBM\t293 NAC\tPD\tPolice\tP25\tLaw Dispatch\n' +
      '151.00000\t\t\tBM\t023 DPL\tDPL ch\tDPL\tFMN\tBusiness\n',
      { useFileNumbers: false, firstChannel: 10 });
    expect(format).toBe('RadioReference');
    expect(rows[0].row).toMatchObject({ channel: '10', rx: '146.8500', tx: '146.2500', txTone: '100.0', name: 'City Rptr' });
    expect(rows[1].row).toMatchObject({ channel: '11', txTone: '', tx: '154.4300' });
    expect(rows[1].include).toBe(true);
    expect(rows[2].ok).toBe(false);
    expect(rows[3].row.txTone).toBe('');
    expect(rows[3].reason).toMatch(/DCS/);
  });

  it('reads a headerless list, a generic spreadsheet and a kg2bin CSV', () => {
    expect(run('147.0\n146.4 147.0\n').rows.map((r) => [r.row.channel, r.row.rx, r.row.tx])).toEqual([['1', '147.0000', '147.0000'], ['2', '146.4000', '147.0000']]);
    const g = run('Name;Output Freq;Offset;Uplink Tone\nA;438,1250;-7.6;91.5\nB;439.9875;0;\n');
    expect(g.rows[0].row).toMatchObject({ rx: '438.1250', tx: '430.5250', txTone: '91.5', name: 'A' });
    expect(g.rows[1].row).toMatchObject({ rx: '439.9875', tx: '439.9875' });
    const k = run('bank,channel,tx_freq,rx_freq,desc,spacing\n1,5,146.1,146.7,Rptr,25\n0,6,,146.5,Listen,25\n');
    expect(k.format).toBe('kg2bin CSV');
    expect(k.rows[0].row).toMatchObject({ bank: '1', channel: '5', rx: '146.7000', tx: '146.1000', name: 'Rptr' });
    expect(k.rows[1].row).toMatchObject({ bank: '0', channel: '6', tx: '' });
  });

  it('accepts kHz, MHz-suffixed and plain-Hz frequencies', () => {
    const { rows } = run('Frequency,Name\n146700 kHz,a\n146.7 MHz,b\n146700000,c\n');
    expect(rows.map((r) => r.row.rx)).toEqual(['146.7000', '146.7000', '146.7000']);
  });

  it('flags off-grid and over-precise frequencies without throwing', () => {
    const a = run('Frequency\n146.80625\n').rows[0];
    expect(a.ok).toBe(false);
    expect(a.reason).toMatch(/not on any channel grid/);
    const b = run('Frequency\n146.7000001\n').rows[0];
    expect(b.ok).toBe(false);
    expect(b.reason).toMatch(/not a frequency/);
    const c = run('Frequency\nabc\n').rows[0];
    expect(c.ok).toBe(false);
  });

  it('numbers sequentially across banks', () => {
    const text = 'Frequency\n' + Array.from({ length: 150 }, () => '146.7000').join('\n') + '\n';
    const { rows } = run(text);
    expect(rows[98].row).toMatchObject({ bank: '0', channel: '99' });
    expect(rows[99].row).toMatchObject({ bank: '1', channel: '1' });
    expect(rows[149].row).toMatchObject({ bank: '1', channel: '51' });
    expect(rows[149].reason).toBe('');
  });

  it('convert overflows into next bank', () => {
    const text = 'Frequency\n' + Array.from({ length: 250 }, () => '146.7000').join('\n') + '\n';
    const { rows } = run(text);
    expect(rows[198].row).toMatchObject({ bank: '2', channel: '1' });
    expect(rows[198]).toMatchObject({ ok: true, include: true });
    expect(rows[198].reason).toMatch(/needs the 4-zone option/);
    const four = run(text, { zones: 4 });
    expect(four.rows[198].reason).toBe('');
  });

  it('notes file numbers that wrap into the next bank and +/- with no offset', () => {
    const w = run('Location,Frequency\n1,146.7\n120,146.7\n').rows[1];
    expect(w.row).toMatchObject({ bank: '1', channel: '21' });
    expect(w.reason).toBe('channel 120 placed at bank 1 ch 21');
    const d = run('Frequency,Duplex\n146.7,-\n').rows[0];
    expect(d.row.tx).toBe('146.7000');
    expect(d.reason).toBe('no offset given: simplex');
  });
});
