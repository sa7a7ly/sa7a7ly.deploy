import React, { useState } from 'react';

const ICONS = {
  classroom: 'M4 19.5V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v13.5M2.5 20h19M9 8h6M9 12h6',
  users: 'M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a6.5 6.5 0 0 1 3.5 5.5M12.5 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0Z',
  file: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5ZM14 3v5h5M9 13h6M9 17h4',
  check: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5ZM14 3v5h5M9 14l2 2 4-4',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l3 2',
  star: 'm12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  key: 'M15 7a4 4 0 1 1-3.9 4.9L3 20v-3h3v-3h3l2.1-2.1A4 4 0 0 1 15 7Z',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21a8 8 0 0 1 16 0',
  shield: 'M12 3 4 6v6c0 5 3.4 8.4 8 9 4.6-.6 8-4 8-9V6l-8-3Z',
  inbox: 'M3 13h5l1.5 3h5L16 13h5M5 5h14l2 8v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-6l2-8Z',
};

const TONES = {
  emerald: 'bg-emerald-50 text-emerald-700 ring-emerald-100',
  sky: 'bg-sky-50 text-sky-700 ring-sky-100',
  amber: 'bg-amber-50 text-amber-700 ring-amber-100',
  violet: 'bg-violet-50 text-violet-700 ring-violet-100',
  rose: 'bg-rose-50 text-rose-700 ring-rose-100',
  slate: 'bg-slate-100 text-slate-700 ring-slate-200',
};

export const StatIcon = ({ name = 'chart', tone = 'emerald' }) => (
  <span
    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ring-1 ring-inset sm:h-11 sm:w-11 ${
      TONES[tone] || TONES.emerald
    }`}
    aria-hidden="true"
  >
    <svg
      className="h-5 w-5"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={ICONS[name] || ICONS.chart} />
    </svg>
  </span>
);

// Compact page title row: title, optional subtitle, optional actions on the end side.
export const PageIntro = ({ title, subtitle, actions }) => (
  <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
    <div className="min-w-0">
      <h2 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">{title}</h2>
      {subtitle && <p className="mt-1 max-w-3xl text-sm text-slate-600">{subtitle}</p>}
    </div>
    {actions && <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">{actions}</div>}
  </div>
);

export const StatCard = ({ label, value, icon, tone, children, wide = false }) => (
  <div
    className={`rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 ${
      wide ? 'col-span-2 sm:col-span-1' : ''
    }`}
  >
    <div className="flex items-center gap-3 sm:gap-4">
      <StatIcon name={icon} tone={tone} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-slate-500">{label}</p>
        <p className="truncate text-2xl font-bold tracking-tight text-slate-900">{value}</p>
      </div>
    </div>
    {children}
  </div>
);

// Stat card that shows a code (join code, assistant code) with a Copy button.
export const CopyStatCard = ({ label, code, copyLabel, copiedLabel, icon = 'key', tone = 'emerald', wide = true }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!code) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(code);
      } else {
        const el = document.createElement('textarea');
        el.value = code;
        document.body.appendChild(el);
        el.select();
        document.execCommand('copy');
        document.body.removeChild(el);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch (err) {
      // Clipboard can be blocked; the code stays visible to copy by hand.
    }
  };

  return (
    <div
      className={`rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 ${
        wide ? 'col-span-2 sm:col-span-1' : ''
      }`}
    >
      <div className="flex items-center gap-3 sm:gap-4">
        <StatIcon name={icon} tone={tone} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-slate-500">{label}</p>
          <p
            className="truncate font-mono text-xl font-bold tracking-wider text-emerald-700 rtl:text-right"
            dir="ltr"
          >
            {code || '—'}
          </p>
        </div>
        <button
          type="button"
          onClick={handleCopy}
          disabled={!code}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-50 disabled:opacity-50"
        >
          {copied ? (
            <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.4} aria-hidden="true">
              <path d="m5 12.5 4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          ) : (
            <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
              <rect x="9" y="9" width="11" height="11" rx="2" />
              <path d="M5 15V6a2 2 0 0 1 2-2h8" strokeLinecap="round" />
            </svg>
          )}
          {copied ? copiedLabel : copyLabel}
        </button>
      </div>
    </div>
  );
};

export const StatGrid = ({ children, columns = 3 }) => {
  const cols =
    columns >= 4
      ? 'sm:grid-cols-2 lg:grid-cols-4'
      : columns === 2
      ? 'sm:grid-cols-2'
      : columns === 1
      ? 'sm:grid-cols-1'
      : 'sm:grid-cols-3';
  return <div className={`grid grid-cols-2 gap-3 sm:gap-4 ${cols}`}>{children}</div>;
};

export const PageSummary = ({ title, subtitle, actions, children }) => (
  <section className="space-y-5">
    <PageIntro title={title} subtitle={subtitle} actions={actions} />
    {children}
  </section>
);

// Small inline "code + copy" chip for list rows.
export const CopyCodeChip = ({ code, copyLabel, copiedLabel }) => {
  const [copied, setCopied] = useState(false);
  const handleCopy = async () => {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch (err) {
      // ignore
    }
  };
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50/60 py-1 ps-2.5 pe-1">
      <span className="font-mono text-sm font-bold tracking-wider text-emerald-700" dir="ltr">
        {code}
      </span>
      <button
        type="button"
        onClick={handleCopy}
        className="rounded-md px-2 py-0.5 text-xs font-semibold text-emerald-700 transition hover:bg-white"
      >
        {copied ? copiedLabel : copyLabel}
      </button>
    </span>
  );
};

export default PageSummary;
