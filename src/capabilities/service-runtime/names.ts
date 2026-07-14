export function isOneOf<T extends string>(value: string, permitted: readonly T[]): value is T {
  return (permitted as readonly string[]).includes(value);
}
