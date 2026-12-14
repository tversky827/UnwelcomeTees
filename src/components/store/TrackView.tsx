"use client";
import { useEffect } from "react";
import { track } from "@/lib/analytics/client";

export function CollectionView({ collectionId }: { collectionId: string }) {
  useEffect(() => { track("page_view", { collectionId }); }, [collectionId]);
  return null;
}

export function ProductView({ productId, designId, name, valueCents }: { productId: string; designId: string | null; name: string; valueCents: number }) {
  useEffect(() => { track("product_view", { productId, designId, name, valueCents }); }, [productId, designId, name, valueCents]);
  return null;
}
