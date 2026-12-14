import { rmSync, writeFileSync } from 'node:fs';

/**
 * Readiness marker for the job pod: present only while the run is admitted. Written after the merged
 * config has loaded and validated; removed the moment a stop begins, so the pod's readiness probe
 * (`test -f <file>`) fails while it drains. No path configured => no-op (local runs).
 */
class ReadyFile {
  constructor(private readonly path: string | undefined) {}

  mark(): void {
    if (this.path) writeFileSync(this.path, 'ready\n');
  }

  clear(): void {
    if (this.path) rmSync(this.path, { force: true });
  }
}

export { ReadyFile };
