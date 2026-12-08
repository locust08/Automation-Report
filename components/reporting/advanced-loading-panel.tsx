import { useEffect, useState } from "react";

import { Spinner } from "@/components/ui/spinner";

export function AdvancedLoadingPanel({ title, message }: { title: string; message: string }) {
  return <div role="status" aria-live="polite" className="my-6 overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm">
    <div className="flex items-center gap-4 px-5 py-4 sm:px-6">
      <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600 ring-1 ring-red-100"><Spinner className="size-6" /></span>
      <div><p className="font-semibold text-neutral-900">{title}</p><p className="mt-1 text-sm text-neutral-600">{message}</p></div>
    </div>
    <div className="px-5 pb-5 sm:px-6"><div className="h-2.5 overflow-hidden rounded-full bg-neutral-200"><div className="h-full w-1/2 animate-pulse rounded-full bg-gradient-to-r from-red-700 via-red-500 to-red-400" /></div></div>
  </div>;
}

const EXPECTED_SECONDS = 240;
const SLOW_AFTER_SECONDS = 300;
const MAX_PERCENT = 95;

// The server reports no progress, so the bar is an estimate from elapsed time.
export function AdvancedGenerationPanel({ title, elapsedSeconds }: { title: string; elapsedSeconds: number }) {
  const percent = Math.min(MAX_PERCENT, Math.round((elapsedSeconds / EXPECTED_SECONDS) * MAX_PERCENT));
  const elapsed = `${Math.floor(elapsedSeconds / 60)}:${String(elapsedSeconds % 60).padStart(2, "0")}`;
  const hint = elapsedSeconds > SLOW_AFTER_SECONDS ? "Taking longer than usual." : "Usually takes 2–5 minutes.";

  return <div className="my-6 overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm">
    <div className="flex items-center gap-4 px-5 py-4 sm:px-6">
      <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600 ring-1 ring-red-100"><Spinner className="size-6" /></span>
      <div className="flex-1"><p className="font-semibold text-neutral-900">{title}</p><p role="status" className="mt-1 text-sm text-neutral-600">{hint} Keep this page open.</p></div>
      <p className="text-sm font-medium tabular-nums text-neutral-600">{elapsed} elapsed</p>
    </div>
    <div className="px-5 pb-5 sm:px-6">
      <div role="progressbar" aria-label="Estimated progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="h-2.5 overflow-hidden rounded-full bg-neutral-200">
        <div className="h-full rounded-full bg-gradient-to-r from-red-700 via-red-500 to-red-400 transition-[width] duration-1000 ease-linear" style={{ width: `${percent}%` }} />
      </div>
    </div>
  </div>;
}

export function AdvancedGenerationProgress({ title }: { title: string }) {
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  useEffect(() => {
    const startedAt = Date.now();
    const timer = window.setInterval(() => setElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, []);

  return <AdvancedGenerationPanel title={title} elapsedSeconds={elapsedSeconds} />;
}
