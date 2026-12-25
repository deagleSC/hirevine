"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** A part of the page further down: the things in it arrive one after another, once, when it scrolls into view.
 *  Without JavaScript, or with reduced motion, they are simply there. What is in view when the page opens uses the
 *  `arrive` classes in app/globals.css instead. */
export function Arrive({ as: Tag = "div", id, className, children }: {
  as?: "div" | "section";
  id?: string;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (el.getBoundingClientRect().top < window.innerHeight) return; // already seen
    el.dataset.arrive = "waiting";
    const io = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      el.dataset.arrive = "arrived";
      io.disconnect();
    }, { rootMargin: "0px 0px -8% 0px" });
    io.observe(el);
    return () => {
      io.disconnect();
      delete el.dataset.arrive;
    };
  }, []);
  return <Tag ref={ref} id={id} className={className}>{children}</Tag>;
}
