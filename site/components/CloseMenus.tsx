"use client";

import { useEffect } from "react";

/** Closes open Add to calendar menus on an outside tap or Escape, and keeps only one open at a time. */
export default function CloseMenus() {
  useEffect(() => {
    const closeAll = (except?: Element | null) => {
      document.querySelectorAll("details.cal[open]").forEach((d) => { if (d !== except) d.removeAttribute("open"); });
    };
    const onClick = (e: MouseEvent) => closeAll((e.target as Element | null)?.closest("details.cal"));
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") closeAll(); };
    document.addEventListener("click", onClick);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("click", onClick); document.removeEventListener("keydown", onKey); };
  }, []);
  return null;
}
