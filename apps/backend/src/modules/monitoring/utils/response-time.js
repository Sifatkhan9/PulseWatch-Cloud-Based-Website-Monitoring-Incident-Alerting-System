import { performance } from 'node:perf_hooks';

export function startResponseTimer() {
  const startedAt = performance.now();
  return () => Math.max(0, Math.round(performance.now() - startedAt));
}
