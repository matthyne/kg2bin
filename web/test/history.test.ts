import { describe, expect, it } from 'vitest';
import { History } from '../src/ui/history';

describe('History', () => {
  it('undo and redo walk the pushed values', () => {
    const h = new History(0);
    h.push(1); h.push(2); h.push(3);
    expect(h.undo()).toBe(2);
    expect(h.undo()).toBe(1);
    expect(h.undo()).toBe(0);
    expect(h.undo()).toBeNull();
    expect(h.canUndo()).toBe(false);
    expect(h.redo()).toBe(1);
    expect(h.current).toBe(1);
    expect(h.canRedo()).toBe(true);
  });
  it('first-value check: push 3, undo twice', () => {
    const h = new History('a');
    h.push('b'); h.push('c');
    h.undo();
    expect(h.undo()).toBe('a');
    expect(h.redo()).toBe('b');
  });
  it('push after undo drops the redo branch', () => {
    const h = new History(0);
    h.push(1); h.push(2);
    h.undo();
    h.push(9);
    expect(h.canRedo()).toBe(false);
    expect(h.redo()).toBeNull();
    expect(h.current).toBe(9);
    expect(h.undo()).toBe(1);
  });
  it('limit drops the oldest entries', () => {
    const h = new History(0, 100);
    for (let i = 1; i <= 150; i++) h.push(i);
    let n = 0;
    while (h.undo() !== null) n++;
    expect(n).toBe(100);
    expect(h.current).toBe(50);
  });
});
