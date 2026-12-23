import { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowRight,
  CalendarRange,
  CheckCircle2,
  ChevronDown,
  Download,
  FileSpreadsheet,
  GitMerge,
  Globe,
  Laptop,
  Lock,
  Moon,
  Search,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  Table2,
  Users,
  Zap,
} from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { IOS_SPRING_GENTLE, IOS_SPRING_SNAPPY, IOS_TAP_SCALE } from '../utils/motion';
import type { WebRoute } from '../lib/router';

const WINDOWS_DOWNLOAD_URL = 'https://github.com/kamaljeetdhiman/FileBase/releases/latest';

interface LandingPageProps {
  onNavigate: (to: WebRoute) => void;
  theme: 'light' | 'dark';
  onToggleTheme: (e?: React.MouseEvent<HTMLElement>) => void;
}

interface DemoVisit {
  id: string;
  date: string;
  customer: string;
  address: string;
  ref: string;
  pending: number;
  items: Array<{ name: string; qty: number; rate: number; note?: string }>;
}

const DEMO_VISITS: DemoVisit[] = [
  {
    id: 'v1',
    date: '23 Dec 2026',
    customer: 'Ananya Verma',
    address: 'Model Town',
    ref: 'Dr. Kapoor',
    pending: 450,
    items: [
      { name: 'Consultation Follow-up', qty: 1, rate: 500 },
      { name: 'Prescription Pack A', qty: 2, rate: 275, note: 'Evening dose' },
    ],
  },
  {
    id: 'v2',
    date: '23 Dec 2026',
    customer: 'Rohan Sharma',
    address: 'Sector 14',
    ref: '',
    pending: 0,
    items: [
      { name: 'Monthly Care Bundle', qty: 1, rate: 1200, note: 'Paid via UPI' },
      { name: 'Vitamin D3 Supplement', qty: 1, rate: 320 },
    ],
  },
  {
    id: 'v3',
    date: '22 Dec 2026',
    customer: 'Meera Nair',
    address: 'Civil Lines',
    ref: 'Suresh',
    pending: 0,
    items: [
      { name: 'Diagnostic Strip Box', qty: 2, rate: 480 },
    ],
  },
];

const DEMO_MONTHS = [
  { month: 'December 2026', visits: 142, total: '₹1,84,650', pct: 100 },
  { month: 'November 2026', visits: 128, total: '₹1,62,400', pct: 88 },
  { month: 'October 2026', visits: 115, total: '₹1,41,920', pct: 77 },
];

const FEATURES = [
  {
    icon: FileSpreadsheet,
    title: 'Direct Google Sheets Storage',
    description:
      'Every transaction writes straight into monthly tabs like december2026 in your own Google Drive — zero SQL databases or third-party lock-in.',
  },
  {
    icon: GitMerge,
    title: '3-Way Offline Merge Sync',
    description:
      'Add entries offline on desktop or mobile while editing in Sheets. FileBase merges both sides cleanly with automatic retry when you reconnect.',
  },
  {
    icon: Search,
    title: 'Spotlight Search',
    description:
      'Jump straight to any customer, date, medicine, address tag, or reference person in milliseconds with debounced iOS-style search.',
  },
  {
    icon: Users,
    title: 'Balances & Customer Tags',
    description:
      'Track optional addresses, reference people with one-click swap, pending dues, and extra advance payments across every visit.',
  },
  {
    icon: Sparkles,
    title: 'Smart Excel / CSV Import',
    description:
      'Migrate years of existing Excel workbooks in one pass — detects multi-tab layouts, Indian currency strings, and grouped clinic bills.',
  },
  {
    icon: Lock,
    title: 'Private by Architecture',
    description:
      'No FileBase backend stores your ledger. Desktop tokens use OS encryption, and web sync communicates directly with Google APIs.',
  },
];

function InteractivePreview() {
  const [tab, setTab] = useState<'ledger' | 'monthly' | 'customers'>('ledger');
  const [query, setQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string>('v1');

  const filteredVisits = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return DEMO_VISITS;
    return DEMO_VISITS.filter(
      (v) =>
        v.customer.toLowerCase().includes(q) ||
        v.address.toLowerCase().includes(q) ||
        v.ref.toLowerCase().includes(q) ||
        v.items.some((it) => it.name.toLowerCase().includes(q)),
    );
  }, [query]);

  return (
    <div className="relative mx-auto w-full max-w-5xl">
      {/* Subtle emerald aura */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-x-6 -top-8 bottom-0 rounded-[40px] bg-gradient-to-b from-[#32ad69]/18 via-[#14b8a6]/8 to-transparent blur-3xl"
      />

      <div className="fb-glass-modal relative overflow-hidden rounded-[24px] p-2 sm:rounded-[28px] sm:p-3">
        <div className="overflow-hidden rounded-[18px] border border-black/[0.06] bg-[var(--fb-canvas)] dark:border-white/[0.08] sm:rounded-[20px]">
          {/* Window chrome */}
          <div className="flex items-center justify-between border-b border-black/[0.06] bg-white/60 px-4 py-2.5 dark:border-white/[0.07] dark:bg-white/[0.03]">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]/90" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]/90" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]/90" />
              <span className="ml-2 hidden text-[11.5px] font-medium text-[var(--fb-text-muted)] sm:inline">
                Business Ledger — Synced to Google Sheets
              </span>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--fb-accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--fb-accent)]">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--fb-accent)]" />
              Live preview
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-[200px_1fr]">
            {/* Mini sidebar */}
            <div className="flex flex-row items-center gap-2 overflow-x-auto border-b border-black/[0.06] bg-white/50 p-3 dark:border-white/[0.06] dark:bg-white/[0.02] md:flex-col md:items-stretch md:border-b-0 md:border-r">
              <div className="mr-2 hidden items-center gap-2 px-2 pb-2 md:flex">
                <BrandMark size={22} />
                <span className="text-[14px] font-semibold tracking-tight text-[var(--fb-text)]">
                  FileBase
                </span>
              </div>
              {(
                [
                  { id: 'ledger', label: 'Ledger', icon: Table2, count: '1,157' },
                  { id: 'monthly', label: 'Monthly', icon: CalendarRange, count: '11' },
                  { id: 'customers', label: 'Customers', icon: Users, count: '124' },
                ] as const
              ).map(({ id, label, icon: Icon, count }) => {
                const active = tab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setTab(id)}
                    className={`relative flex h-9 shrink-0 items-center justify-between gap-2 rounded-full px-3 text-[12.5px] font-medium transition-colors ${
                      active
                        ? 'text-[var(--fb-accent)]'
                        : 'text-[var(--fb-text-secondary)] hover:text-[var(--fb-text)]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="landing-demo-tab"
                        transition={IOS_SPRING_SNAPPY}
                        className="fb-glass-nav-active pointer-events-none absolute inset-0 rounded-full"
                      />
                    )}
                    <span className="relative z-10 flex items-center gap-2">
                      <Icon className="h-3.5 w-3.5" />
                      {label}
                    </span>
                    <span className="relative z-10 hidden text-[11px] tabular-nums opacity-70 md:inline">
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Preview content */}
            <div className="min-h-[300px] p-3.5 sm:p-4">
              <AnimatePresence mode="wait">
                {tab === 'ledger' ? (
                  <motion.div
                    key="demo-ledger"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.18 }}
                    className="space-y-3"
                  >
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--fb-text-muted)]" />
                      <input
                        type="text"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Try filtering: Ananya, Model Town, Vitamin..."
                        aria-label="Filter interactive preview"
                        className="fb-ios-search-field h-9 w-full rounded-full pl-9 pr-3 text-[12.5px] text-[var(--fb-text)] placeholder:text-[var(--fb-text-muted)]"
                      />
                    </div>

                    <div className="space-y-2">
                      {filteredVisits.length === 0 ? (
                        <div className="rounded-2xl border border-black/[0.06] bg-white/40 py-8 text-center text-[13px] text-[var(--fb-text-muted)] dark:border-white/[0.06] dark:bg-white/[0.02]">
                          No matching preview visits.
                        </div>
                      ) : (
                        filteredVisits.map((v) => {
                          const open = expandedId === v.id;
                          const total = v.items.reduce((s, it) => s + it.qty * it.rate, 0);
                          return (
                            <div
                              key={v.id}
                              className="overflow-hidden rounded-2xl border border-black/[0.06] bg-white/65 dark:border-white/[0.07] dark:bg-white/[0.03]"
                            >
                              <button
                                type="button"
                                onClick={() => setExpandedId(open ? '' : v.id)}
                                className="flex w-full flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-left transition-colors hover:bg-black/[0.02] dark:hover:bg-white/[0.03]"
                              >
                                <div className="flex min-w-0 items-center gap-2.5">
                                  <ChevronDown
                                    className={`h-4 w-4 shrink-0 text-[var(--fb-text-muted)] transition-transform duration-200 ${
                                      open ? 'rotate-0' : '-rotate-90'
                                    }`}
                                  />
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="truncate text-[13.5px] font-semibold text-[var(--fb-text)]">
                                        {v.customer}
                                      </span>
                                      <span className="rounded-full bg-black/[0.05] px-2 py-0.5 text-[10.5px] font-medium text-[var(--fb-text-secondary)] dark:bg-white/[0.08]">
                                        {v.address}
                                      </span>
                                      {v.ref && (
                                        <span className="rounded-full bg-[var(--fb-accent-soft)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--fb-accent)]">
                                          Ref: {v.ref}
                                        </span>
                                      )}
                                      {v.pending > 0 && (
                                        <span className="rounded-full bg-[var(--fb-warn-soft)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--fb-warn)]">
                                          Pending ₹{v.pending}
                                        </span>
                                      )}
                                    </div>
                                    <span className="text-[11px] text-[var(--fb-text-muted)]">
                                      {v.date} · {v.items.length}{' '}
                                      {v.items.length === 1 ? 'item' : 'items'}
                                    </span>
                                  </div>
                                </div>
                                <span className="text-[13.5px] font-semibold tabular-nums text-[var(--fb-text)]">
                                  ₹{total.toLocaleString('en-IN')}
                                </span>
                              </button>

                              <AnimatePresence initial={false}>
                                {open && (
                                  <motion.div
                                    initial={{ height: 0, opacity: 0 }}
                                    animate={{ height: 'auto', opacity: 1 }}
                                    exit={{ height: 0, opacity: 0 }}
                                    transition={IOS_SPRING_GENTLE}
                                    className="overflow-hidden border-t border-black/[0.05] dark:border-white/[0.06]"
                                  >
                                    <div className="divide-y divide-black/[0.04] px-3.5 dark:divide-white/[0.05]">
                                      {v.items.map((it) => (
                                        <div
                                          key={it.name}
                                          className="flex items-center justify-between gap-2 py-2 text-[12.5px]"
                                        >
                                          <div className="min-w-0">
                                            <span className="font-medium text-[var(--fb-text)]">
                                              {it.name}
                                            </span>
                                            {it.note && (
                                              <span className="ml-2 text-[11px] text-[var(--fb-text-muted)]">
                                                {it.note}
                                              </span>
                                            )}
                                          </div>
                                          <div className="flex shrink-0 items-center gap-4 tabular-nums text-[var(--fb-text-secondary)]">
                                            <span>×{it.qty}</span>
                                            <span className="font-semibold text-[var(--fb-text)]">
                                              ₹{(it.qty * it.rate).toLocaleString('en-IN')}
                                            </span>
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  </motion.div>
                                )}
                              </AnimatePresence>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </motion.div>
                ) : tab === 'monthly' ? (
                  <motion.div
                    key="demo-monthly"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.18 }}
                    className="space-y-3"
                  >
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--fb-text-muted)]">
                      Monthly Revenue Breakdown
                    </div>
                    {DEMO_MONTHS.map((m) => (
                      <div
                        key={m.month}
                        className="rounded-2xl border border-black/[0.06] bg-white/65 p-3.5 dark:border-white/[0.07] dark:bg-white/[0.03]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <div className="text-[13.5px] font-semibold text-[var(--fb-text)]">
                              {m.month}
                            </div>
                            <div className="text-[11.5px] text-[var(--fb-text-muted)]">
                              {m.visits} customer visits
                            </div>
                          </div>
                          <div className="text-[14.5px] font-bold tabular-nums text-[var(--fb-accent)]">
                            {m.total}
                          </div>
                        </div>
                        <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
                          <motion.div
                            initial={{ scaleX: 0 }}
                            animate={{ scaleX: m.pct / 100 }}
                            transition={IOS_SPRING_GENTLE}
                            className="h-full origin-left rounded-full bg-gradient-to-r from-[#24a45a] to-[#34c772]"
                          />
                        </div>
                      </div>
                    ))}
                  </motion.div>
                ) : (
                  <motion.div
                    key="demo-customers"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.18 }}
                    className="divide-y divide-black/[0.05] overflow-hidden rounded-2xl border border-black/[0.06] bg-white/65 dark:divide-white/[0.06] dark:border-white/[0.07] dark:bg-white/[0.03]"
                  >
                    {DEMO_VISITS.map((v) => {
                      const total = v.items.reduce((s, it) => s + it.qty * it.rate, 0);
                      return (
                        <div
                          key={v.id}
                          className="flex items-center justify-between gap-3 px-4 py-3"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--fb-accent-soft)] text-[12px] font-bold text-[var(--fb-accent)]">
                              {v.customer[0]}
                            </span>
                            <div className="min-w-0">
                              <div className="truncate text-[13.5px] font-semibold text-[var(--fb-text)]">
                                {v.customer}
                              </div>
                              <div className="truncate text-[11.5px] text-[var(--fb-text-muted)]">
                                {v.address}
                                {v.ref ? ` · Ref: ${v.ref}` : ''}
                              </div>
                            </div>
                          </div>
                          <div className="text-right tabular-nums">
                            <div className="text-[13px] font-semibold text-[var(--fb-text)]">
                              ₹{total.toLocaleString('en-IN')}
                            </div>
                            {v.pending > 0 ? (
                              <div className="text-[11px] font-semibold text-[var(--fb-warn)]">
                                ₹{v.pending} pending
                              </div>
                            ) : (
                              <div className="text-[11px] text-[var(--fb-accent)]">Settled</div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function LandingPage({ onNavigate, theme, onToggleTheme }: LandingPageProps) {
  return (
    <div className="fb-ambient-bg min-h-screen w-full overflow-x-clip text-[var(--fb-text)]">
      {/* Frosted sticky header */}
      <header className="sticky top-0 z-40 w-full border-b border-black/[0.06] bg-white/70 pt-[env(safe-area-inset-top)] backdrop-blur-xl dark:border-white/[0.07] dark:bg-[#131718]/75">
        <div className="mx-auto flex h-15 max-w-6xl items-center justify-between gap-2 px-3 sm:h-16 sm:gap-3 sm:px-6">
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="fb-focus flex items-center gap-2.5 rounded-full pr-2"
          >
            <BrandMark size={26} />
            <span className="text-[17px] font-semibold tracking-[-0.02em] text-[var(--fb-text)]">
              FileBase
            </span>
          </button>

          <nav aria-label="Site navigation" className="hidden items-center gap-6 text-[13.5px] font-medium text-[var(--fb-text-secondary)] md:flex">
            <a href="#preview" className="transition-colors hover:text-[var(--fb-text)]">
              Preview
            </a>
            <a href="#features" className="transition-colors hover:text-[var(--fb-text)]">
              Features
            </a>
            <a href="#platforms" className="transition-colors hover:text-[var(--fb-text)]">
              Platforms
            </a>
            <button
              type="button"
              onClick={() => onNavigate('/privacy')}
              className="transition-colors hover:text-[var(--fb-text)]"
            >
              Privacy
            </button>
          </nav>

          <div className="flex items-center gap-2">
            <motion.button
              type="button"
              whileTap={IOS_TAP_SCALE}
              onClick={(e) => onToggleTheme(e)}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
              className="fb-focus flex h-10 w-10 items-center justify-center rounded-full bg-black/[0.05] text-[var(--fb-text-secondary)] transition-colors hover:bg-black/[0.09] hover:text-[var(--fb-text)] dark:bg-white/[0.07] dark:hover:bg-white/[0.12]"
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={theme}
                  initial={{ opacity: 0, scale: 0.78, y: 3 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.78, y: -3 }}
                  transition={{ duration: 0.16, ease: [0.32, 0.72, 0, 1] }}
                  className="flex items-center justify-center"
                >
                  {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                </motion.span>
              </AnimatePresence>
            </motion.button>
            <motion.button
              type="button"
              whileTap={IOS_TAP_SCALE}
              onClick={() => onNavigate('/app')}
              className="fb-ios-cta fb-focus inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-[12.5px] font-semibold text-white sm:h-10 sm:px-4 sm:text-[13px]"
            >
              <span>Launch App</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </motion.button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
        {/* Hero */}
        <section className="flex flex-col items-center pb-14 pt-16 text-center sm:pb-20 sm:pt-24">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={IOS_SPRING_SNAPPY}
            className="mb-6 inline-flex items-center gap-2 rounded-full border border-[var(--fb-accent-border)] bg-[var(--fb-accent-soft)] px-3.5 py-1 text-[12px] font-semibold text-[var(--fb-accent)]"
          >
            <Zap className="h-3.5 w-3.5" />
            <span>Direct Google Sheets Sync · Offline Ready</span>
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...IOS_SPRING_GENTLE, delay: 0.05 }}
            className="max-w-3xl text-[36px] font-bold leading-[1.08] tracking-[-0.035em] text-[var(--fb-text)] sm:text-[54px] lg:text-[62px]"
          >
            The business ledger built for speed, not spreadsheets.
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...IOS_SPRING_GENTLE, delay: 0.1 }}
            className="mt-5 max-w-2xl text-[15.5px] leading-relaxed text-[var(--fb-text-secondary)] sm:text-[18px]"
          >
            Record multi-item visits, track pending dues and advances, and search thousands of entries instantly — while every row lives safely in your own Google Sheet.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...IOS_SPRING_GENTLE, delay: 0.15 }}
            className="mt-8 flex w-full flex-col items-center justify-center gap-3 sm:w-auto sm:flex-row"
          >
            <motion.button
              type="button"
              whileTap={IOS_TAP_SCALE}
              onClick={() => onNavigate('/app')}
              className="fb-ios-cta fb-focus inline-flex h-12 w-full items-center justify-center gap-2 rounded-full px-7 text-[15px] font-semibold text-white sm:w-auto"
            >
              <span>Launch Web App</span>
              <ArrowRight className="h-4 w-4" />
            </motion.button>
            <motion.a
              href={WINDOWS_DOWNLOAD_URL}
              target="_blank"
              rel="noopener noreferrer"
              whileTap={IOS_TAP_SCALE}
              className="fb-focus inline-flex h-12 w-full items-center justify-center gap-2 rounded-full border border-black/[0.1] bg-white/70 px-6 text-[15px] font-medium text-[var(--fb-text)] backdrop-blur-md transition-colors hover:bg-white/90 dark:border-white/[0.12] dark:bg-white/[0.06] dark:hover:bg-white/[0.1] sm:w-auto"
            >
              <Download className="h-4 w-4 text-[var(--fb-accent)]" />
              <span>Download for Windows</span>
            </motion.a>
          </motion.div>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[12.5px] text-[var(--fb-text-muted)]">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-[var(--fb-accent)]" />
              Zero SQL database
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-[var(--fb-accent)]" />
              Your Google Drive owns every row
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-[var(--fb-accent)]" />
              Desktop + Web 3-way merge
            </span>
          </div>
        </section>

        {/* Interactive App Preview */}
        <section id="preview" className="scroll-mt-24 pb-20 sm:pb-28">
          <InteractivePreview />
        </section>

        {/* Feature Bento Grid */}
        <section id="features" className="scroll-mt-24 pb-20 sm:pb-28">
          <div className="mx-auto mb-12 max-w-2xl text-center">
            <div className="text-[11.5px] font-semibold uppercase tracking-[0.14em] text-[var(--fb-accent)]">
              Designed for Daily Work
            </div>
            <h2 className="mt-2 text-[28px] font-bold tracking-[-0.025em] text-[var(--fb-text)] sm:text-[38px]">
              Everything Excel made slow, made effortless.
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, description }) => (
              <div
                key={title}
                className="fb-glass-card rounded-[22px] border border-black/[0.06] p-6 dark:border-white/[0.07]"
              >
                <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--fb-accent-soft)] text-[var(--fb-accent)]">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="text-[16px] font-semibold tracking-tight text-[var(--fb-text)]">
                  {title}
                </h3>
                <p className="mt-2 text-[13.5px] leading-relaxed text-[var(--fb-text-secondary)]">
                  {description}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Cross-platform Sync Strip */}
        <section id="platforms" className="scroll-mt-24 pb-20 sm:pb-28">
          <div className="fb-glass-modal rounded-[28px] p-7 sm:p-10">
            <div className="grid grid-cols-1 items-center gap-8 md:grid-cols-[1.2fr_1fr]">
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--fb-accent-soft)] px-3 py-1 text-[11.5px] font-semibold text-[var(--fb-accent)]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  One Sheet. Every Screen.
                </div>
                <h2 className="mt-3 text-[26px] font-bold tracking-[-0.025em] text-[var(--fb-text)] sm:text-[34px]">
                  Desktop power meets mobile convenience.
                </h2>
                <p className="mt-3 text-[14.5px] leading-relaxed text-[var(--fb-text-secondary)]">
                  Run FileBase as a native Windows desktop app at the counter, and check balances or add entries on your phone or tablet via the installable web companion.
                </p>
              </div>
              <div className="grid grid-cols-3 gap-3">
                {[
                  { icon: Laptop, label: 'Windows', sub: 'Desktop App' },
                  { icon: Globe, label: 'Web', sub: 'Any Browser' },
                  { icon: Smartphone, label: 'Mobile', sub: 'Add to Home' },
                ].map(({ icon: Icon, label, sub }) => (
                  <div
                    key={label}
                    className="flex flex-col items-center justify-center rounded-2xl border border-black/[0.06] bg-white/60 px-3 py-5 text-center dark:border-white/[0.08] dark:bg-white/[0.04]"
                  >
                    <Icon className="mb-2 h-6 w-6 text-[var(--fb-accent)]" />
                    <div className="text-[13px] font-semibold text-[var(--fb-text)]">{label}</div>
                    <div className="mt-0.5 text-[11px] text-[var(--fb-text-muted)]">{sub}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Bottom CTA */}
        <section className="pb-12 text-center">
          <div className="mx-auto max-w-xl">
            <h2 className="text-[28px] font-bold tracking-[-0.025em] text-[var(--fb-text)] sm:text-[36px]">
              Ready to modernize your ledger?
            </h2>
            <p className="mt-3 text-[15px] text-[var(--fb-text-secondary)]">
              Sign in with Google to create a fresh Business Ledger sheet automatically, or try the workspace offline first.
            </p>
            <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <motion.button
                type="button"
                whileTap={IOS_TAP_SCALE}
                onClick={() => onNavigate('/app')}
                className="fb-ios-cta fb-focus inline-flex h-12 w-full items-center justify-center gap-2 rounded-full px-7 text-[15px] font-semibold text-white sm:w-auto"
              >
                <span>Launch Web App</span>
                <ArrowRight className="h-4 w-4" />
              </motion.button>
              <motion.a
                href={WINDOWS_DOWNLOAD_URL}
                target="_blank"
                rel="noopener noreferrer"
                whileTap={IOS_TAP_SCALE}
                className="fb-focus inline-flex h-12 w-full items-center justify-center gap-2 rounded-full border border-black/[0.1] bg-white/70 px-6 text-[15px] font-medium text-[var(--fb-text)] backdrop-blur-md transition-colors hover:bg-white/90 dark:border-white/[0.12] dark:bg-white/[0.06] dark:hover:bg-white/[0.1] sm:w-auto"
              >
                <Download className="h-4 w-4 text-[var(--fb-accent)]" />
                <span>Download for Windows</span>
              </motion.a>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-black/[0.06] bg-white/40 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-8 dark:border-white/[0.07] dark:bg-black/15">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 text-[12.5px] text-[var(--fb-text-muted)] sm:flex-row sm:px-6">
          <div className="flex items-center gap-2">
            <BrandMark size={20} />
            <span className="font-semibold text-[var(--fb-text)]">FileBase</span>
            <span>· © {new Date().getFullYear()} FileBase</span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-5">
            <button
              type="button"
              onClick={() => onNavigate('/app')}
              className="transition-colors hover:text-[var(--fb-text)]"
            >
              Web App
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/login')}
              className="transition-colors hover:text-[var(--fb-text)]"
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/privacy')}
              className="transition-colors hover:text-[var(--fb-text)]"
            >
              Privacy Policy
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
