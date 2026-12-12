"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

export function CategoryNavigation({ children, className, label }: Readonly<{
  children: ReactNode;
  className: string;
  label: string;
}>) {
  const ref = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const nav = ref.current;
    const current = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !current) return;

    const revealSelection = () => {
      const bounds = nav.getBoundingClientRect();
      const item = current.getBoundingClientRect();
      if (item.left < bounds.left || item.right > bounds.right) {
        nav.scrollLeft += item.left - bounds.left + (item.width - bounds.width) / 2;
      }
    };

    revealSelection();
    window.addEventListener("resize", revealSelection);
    return () => window.removeEventListener("resize", revealSelection);
  }, [children]);

  return <nav ref={ref} className={className} aria-label={label}>{children}</nav>;
}
