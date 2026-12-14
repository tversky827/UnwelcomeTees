const MAX_VARIANTS = 100; // Printify limit per product

/** Choose catalog variants matching selected colors/sizes, capped at the provider limit. */
export function selectVariants<T extends { id: number; color: string | null; size: string | null }>(
  variants: T[],
  colors: string[],
  sizes: string[],
): T[] {
  const c = new Set(colors.map((x) => x.toLowerCase()));
  const s = new Set(sizes.map((x) => x.toLowerCase()));
  return variants
    .filter((v) => (c.size === 0 || (v.color && c.has(v.color.toLowerCase()))) && (s.size === 0 || (v.size && s.has(v.size.toLowerCase()))))
    .slice(0, MAX_VARIANTS);
}
