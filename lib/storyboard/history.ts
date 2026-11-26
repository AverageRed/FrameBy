export class EditHistory<T> {
  private past: T[] = [];
  private future: T[] = [];

  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }

  record(value: T) {
    this.past.push(structuredClone(value));
    if (this.past.length > 32) this.past.shift();
    this.future = [];
  }

  step(current: T, redo: boolean): T | undefined {
    const from = redo ? this.future : this.past;
    const to = redo ? this.past : this.future;
    if (!from.length) return;
    to.push(structuredClone(current));
    return from.pop();
  }

  clear() {
    this.past = [];
    this.future = [];
  }
}
