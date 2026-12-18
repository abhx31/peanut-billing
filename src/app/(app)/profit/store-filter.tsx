"use client";

import { useRouter, useSearchParams } from "next/navigation";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

/** "This store" (the one you're working at) or "Both stores". Writes `?s=all`. */
export function StoreFilter({ storeName, both }: { storeName: string; both: boolean }) {
  const router = useRouter();
  const sp = useSearchParams();
  const label = (v: string) => (v === "all" ? "Both stores" : storeName);

  function onChange(v: string) {
    const next = new URLSearchParams(sp);
    if (v === "all") next.set("s", "all");
    else next.delete("s");
    router.replace(`?${next.toString()}`);
  }

  return (
    <Select value={both ? "all" : "this"} onValueChange={(v) => v && onChange(v)}>
      <SelectTrigger aria-label="Store" title="Store" className="min-w-32">
        <SelectValue>{(v) => label((v as string) ?? "this")}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="this" label={storeName}>
          {storeName}
        </SelectItem>
        <SelectItem value="all" label="Both stores">
          Both stores
        </SelectItem>
      </SelectContent>
    </Select>
  );
}
