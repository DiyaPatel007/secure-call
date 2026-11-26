"use client";

// Measures main-thread blocking: the browser reports every task that kept the main
// thread busy for more than 50 ms ("long task"). During a call, these cause UI jank.
// Because crypto runs in a worker, it should not add long tasks here.

import { useEffect, useState } from "react";

export interface MainThreadStats {
  longTasks: number;
  longTaskMs: number;
  worstMs: number;
  supported: boolean;
}

export function useMainThreadMonitor(active: boolean): MainThreadStats {
  const [stats, setStats] = useState<MainThreadStats>({ longTasks: 0, longTaskMs: 0, worstMs: 0, supported: true });

  useEffect(() => {
    if (!active) return;
    if (!PerformanceObserver.supportedEntryTypes?.includes("longtask")) {
      queueMicrotask(() => setStats((s) => ({ ...s, supported: false })));
      return;
    }
    const totals = { longTasks: 0, longTaskMs: 0, worstMs: 0 };
    const observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        totals.longTasks++;
        totals.longTaskMs += entry.duration;
        totals.worstMs = Math.max(totals.worstMs, entry.duration);
      }
    });
    observer.observe({ type: "longtask" });
    const timer = setInterval(() => setStats({ ...totals, supported: true }), 1000);
    return () => {
      observer.disconnect();
      clearInterval(timer);
    };
  }, [active]);

  return stats;
}
