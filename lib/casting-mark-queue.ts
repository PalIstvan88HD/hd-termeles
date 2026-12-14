export type MarkChange = { key: string; value: boolean; version: number };
export class CastingMarkQueue {
  private pending = new Map<string, MarkChange>();
  private version = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private flight: Promise<void> | null = null;
  constructor(
    private send: (marks: Record<string, boolean>) => Promise<void>,
    private changed: (change: MarkChange) => void,
    private saved: (marks: Record<string, boolean>) => void,
    private failed: (batch: MarkChange[], error: string) => void,
    private status: (saving: boolean) => void,
    private delay = 160,
  ) {}
  set(key: string, value: boolean) {
    const change = { key, value, version: ++this.version };
    this.pending.set(key, change);
    this.changed(change);
    this.status(true);
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), this.delay);
  }
  flush(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }
    if (this.flight) return this.flight;
    if (!this.pending.size) {
      this.status(false);
      return Promise.resolve();
    }
    const batch = [...this.pending.values()].slice(0, 25);
    for (const item of batch) this.pending.delete(item.key);
    const marks = Object.fromEntries(batch.map(c => [c.key, c.value]));
    this.status(true);
    this.flight = (async () => {
      try {
        await this.send(marks);
        this.saved(marks);
      } catch (e) {
        this.failed(batch, (e as Error).message);
      } finally {
        this.flight = null;
        if (this.pending.size) void this.flush();
        else this.status(false);
      }
    })();
    return this.flight;
  }
}
