/** True when the ISO timestamp is in the future (evaluated at request/revalidate time). */
export function isFuture(iso: string | null | undefined): boolean {
  return Boolean(iso) && new Date(iso as string).getTime() > Date.now();
}
