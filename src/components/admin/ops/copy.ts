"use client";
import { toast } from "@/components/ui/Toast";

export async function copyText(text: string, what = "Copied") {
  try {
    await navigator.clipboard.writeText(text);
    toast(what);
  } catch {
    toast.error("Clipboard blocked — select and copy manually.");
  }
}
