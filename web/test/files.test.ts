import { describe, expect, it } from 'vitest';
import { outName } from '../src/ui/files';

describe('outName', () => {
  it('puts the radio in the download file name', () => {
    expect(outName('UHF CB', 'saw999', 'bin')).toBe('UHF_CB-saw999.bin');
    expect(outName('NEWJOB', 'kg107', 'bin')).toBe('NEWJOB-kg107.bin');
    expect(outName('NEWJOB', 'kg107', 'cbn')).toBe('NEWJOB-kg107.cbn');
    expect(outName('', 'kg107', 'cbn')).toBe('NEWJOB-kg107.cbn');
  });
});
