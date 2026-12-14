import type { SizeChartRow } from "@/lib/types";

/** Fallback charts (inches, garment measurements) when a product has no size_chart. */
const TEE: SizeChartRow[] = [
  { size: "S", "Width (in)": 18, "Length (in)": 28 },
  { size: "M", "Width (in)": 20, "Length (in)": 29 },
  { size: "L", "Width (in)": 22, "Length (in)": 30 },
  { size: "XL", "Width (in)": 24, "Length (in)": 31 },
  { size: "2XL", "Width (in)": 26, "Length (in)": 32 },
  { size: "3XL", "Width (in)": 28, "Length (in)": 33 },
];
const FLEECE: SizeChartRow[] = [
  { size: "S", "Width (in)": 20, "Length (in)": 27, "Sleeve (in)": 33.5 },
  { size: "M", "Width (in)": 22, "Length (in)": 28, "Sleeve (in)": 34.5 },
  { size: "L", "Width (in)": 24, "Length (in)": 29, "Sleeve (in)": 35.5 },
  { size: "XL", "Width (in)": 26, "Length (in)": 30, "Sleeve (in)": 36.5 },
  { size: "2XL", "Width (in)": 28, "Length (in)": 31, "Sleeve (in)": 37.5 },
  { size: "3XL", "Width (in)": 30, "Length (in)": 32, "Sleeve (in)": 38.5 },
];
const LONG: SizeChartRow[] = TEE.map((r, i) => ({ ...r, "Sleeve (in)": 33.5 + i }));

export function defaultSizeChart(productType: string): SizeChartRow[] | null {
  switch (productType) {
    case "tshirt":
    case "premium_tshirt":
      return TEE;
    case "long_sleeve":
      return LONG;
    case "hoodie":
    case "sweatshirt":
      return FLEECE;
    default:
      return null;
  }
}
