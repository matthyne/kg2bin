// DOM-free undo/redo stack used by App.
export class History<T> {
  private past: T[] = [];
  private future: T[] = [];
  private cur: T;

  constructor(initial: T, private limit = 100) {
    this.cur = initial;
  }

  get current(): T {
    return this.cur;
  }

  push(v: T): void {
    this.past.push(this.cur);
    if (this.past.length > this.limit) this.past.splice(0, this.past.length - this.limit);
    this.cur = v;
    this.future = [];
  }

  undo(): T | null {
    const prev = this.past.pop();
    if (prev === undefined) return null;
    this.future.push(this.cur);
    this.cur = prev;
    return prev;
  }

  redo(): T | null {
    const next = this.future.pop();
    if (next === undefined) return null;
    this.past.push(this.cur);
    this.cur = next;
    return next;
  }

  canUndo(): boolean {
    return this.past.length > 0;
  }

  canRedo(): boolean {
    return this.future.length > 0;
  }
}
