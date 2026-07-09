export function retryAfterSeconds(waitMs: number | undefined): number {
  if (waitMs === undefined) {
    return 1;
  }

  return Math.max(1, Math.ceil(waitMs / 1000));
}
