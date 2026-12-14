import "server-only";
import { revalidatePath } from "next/cache";

/** Storefront pages are ISR-cached; call after any admin change that affects them. */
export function revalidateStorefront() {
  try {
    revalidatePath("/", "layout");
  } catch {
    /* outside a request context (tests/scripts) */
  }
}
