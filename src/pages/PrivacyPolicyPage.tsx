import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  List,
  Moon,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { IOS_SPRING_GENTLE, IOS_SPRING_SNAPPY, IOS_TAP_SCALE } from '../utils/motion';
import type { WebRoute } from '../lib/router';

interface PrivacyPolicyPageProps {
  onNavigate: (to: WebRoute) => void;
  theme: 'light' | 'dark';
  onToggleTheme: (e?: React.MouseEvent<HTMLElement>) => void;
}

const SECTIONS = [
  {
    id: 'overview',
    title: 'Overview',
    body: [
      'FileBase (“we”, “our”, or “us”) provides a desktop and web business ledger designed to work directly with your own Google Sheets account. We believe your financial and customer records belong strictly to you — not on our servers.',
      'This Privacy Policy explains what information FileBase accesses, how it is processed and secured, and the controls you have over your data.',
    ],
  },
  {
    id: 'data-collection',
    title: 'Data Collection',
    body: [
      'When you choose to sign in with Google, FileBase requests limited OAuth permissions solely to operate the features you explicitly initiate:',
      '• Google Account Email & Basic Profile (openid, email): Used to display your signed-in account inside Settings and associate your local session.',
      '• Google Sheets (spreadsheets): Used to read, write, format, and synchronize transaction rows, monthly tabs, and customer balance details in the spreadsheet you create or connect.',
      '• Google Drive File Access (drive.file): Used solely to create a new “Business Ledger” spreadsheet when you opt in during sign-up or setup. FileBase does not browse or read unrelated files in your Drive.',
      'We do not collect telemetry, advertising identifiers, or copies of your business transactions on any FileBase-operated server. No analytics trackers or third-party advertising pixels are embedded in the desktop or web applications.',
    ],
  },
  {
    id: 'usage',
    title: 'How We Use Data',
    body: [
      'Your ledger data and Google credentials are used strictly to:',
      '• Render, search, filter, and summarize your entries locally inside the FileBase desktop or web app.',
      '• Create, update, delete, and 3-way merge records directly with the Google Sheet you selected.',
      '• Export CSV backups or import spreadsheets locally when you explicitly trigger those actions.',
      'We never sell, rent, share, or use your Google user data for targeted advertising, creditworthiness evaluation, or training machine learning models.',
    ],
  },
  {
    id: 'google-limited-use',
    title: 'Google API Limited Use',
    body: [
      'FileBase’s use and transfer to any other app of information received from Google APIs will adhere to the Google API Services User Data Policy, including the Limited Use requirements.',
      'Specifically, FileBase only reads or modifies Google Sheets and Drive files that you explicitly create or connect through the app, and transfers data only between your device and Google’s official API endpoints.',
    ],
  },
  {
    id: 'storage-security',
    title: 'Storage & Security',
    body: [
      'Desktop App (Windows): OAuth tokens and optional API keys are encrypted locally using the operating system’s credential protection (Electron safeStorage / Windows DPAPI). Ledger records are cached in a local cache.json file inside your OS user data directory for instant offline access.',
      'Web Companion: OAuth access tokens and offline cache state are stored locally in your browser’s storage on your device so you can keep working through temporary connection drops. No client secret is embedded in the web application.',
      'All network communication with Google APIs uses encrypted HTTPS (TLS) connections. Because FileBase does not maintain a central database of user records, there is no server-side retention period — your data persists only as long as you keep it inside your Google Sheet and local device storage.',
    ],
  },
  {
    id: 'third-party',
    title: 'Third-Party Services',
    body: [
      'FileBase interacts directly with the following third-party services depending on the features you choose to use:',
      '• Google OAuth 2.0, Google Sheets API v4, and Google Drive API v3 (for authentication and direct spreadsheet storage).',
      '• Optional Google Gemini API (only if you manually supply your own API key in the Desktop app to assist with Excel column mapping).',
      'Each third-party service is governed by its own privacy policy and terms of service.',
    ],
  },
  {
    id: 'user-rights',
    title: 'Your Rights & Data Control',
    body: [
      'You retain complete ownership and control of your data at all times:',
      '• Export: Download a complete CSV backup of your records from Settings or Mass Delete at any time.',
      '• Disconnect or Log Out: Sign out inside Settings to clear active session tokens from your device immediately.',
      '• Revoke Google Access: Remove FileBase’s access anytime from your Google Account Security settings (myaccount.google.com/permissions).',
      '• Delete Data: Because your records live inside your Google Sheet and local device cache, deleting the spreadsheet in Google Drive and clearing local app data permanently removes all copies.',
    ],
  },
  {
    id: 'changes',
    title: 'Changes to This Policy',
    body: [
      'We may update this Privacy Policy periodically as FileBase evolves. Material updates will be reflected by updating the “Last updated” date at the top of this page.',
    ],
  },
  {
    id: 'contact',
    title: 'Contact Information',
    body: [
      'If you have questions about this Privacy Policy, your data rights, or FileBase’s Google API usage, please contact us:',
      '• Operator: Kamaljeet Singh',
      '• Support Email: dhiman7727.kamaljeet@gmail.com',
      '• Website: https://filebase-lake.vercel.app',
    ],
  },
];

export function PrivacyPolicyPage({ onNavigate, theme, onToggleTheme }: PrivacyPolicyPageProps) {
  const [activeId, setActiveId] = useState<string>(SECTIONS[0].id);
  const [mobileTocOpen, setMobileTocOpen] = useState(false);

  useEffect(() => {
    const els = SECTIONS.map((s) => document.getElementById(s.id)).filter(
      (el): el is HTMLElement => Boolean(el),
    );
    if (els.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]?.target.id) {
          setActiveId(visible[0].target.id);
        }
      },
      { rootMargin: '-96px 0px -65% 0px', threshold: 0.05 },
    );

    els.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  const scrollToSection = (id: string) => {
    setActiveId(id);
    setMobileTocOpen(false);
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="fb-ambient-bg min-h-screen w-full overflow-x-clip text-[var(--fb-text)]">
      {/* Frosted sticky top nav */}
      <header className="sticky top-0 z-40 border-b border-black/[0.06] bg-white/70 backdrop-blur-xl dark:border-white/[0.07] dark:bg-[#131718]/75 pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              aria-label="Back to FileBase homepage"
              className="fb-focus flex h-9 items-center gap-1.5 rounded-full bg-black/[0.04] px-3 text-[13px] font-medium text-[var(--fb-text-secondary)] transition-colors hover:bg-black/[0.08] hover:text-[var(--fb-text)] dark:bg-white/[0.06] dark:hover:bg-white/[0.1]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Home</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="fb-focus flex items-center gap-2 rounded-full"
            >
              <BrandMark size={24} />
              <span className="text-[16px] font-semibold tracking-[-0.02em] text-[var(--fb-text)]">
                FileBase
              </span>
            </button>
          </div>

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
                  initial={{ rotate: -65, scale: 0.5, opacity: 0 }}
                  animate={{ rotate: 0, scale: 1, opacity: 1 }}
                  exit={{ rotate: 65, scale: 0.5, opacity: 0 }}
                  transition={IOS_SPRING_SNAPPY}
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
              className="fb-ios-cta fb-focus inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-[13px] font-semibold text-white"
            >
              <span>Launch App</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </motion.button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-24 pt-10 sm:px-6 sm:pt-14">
        {/* Title */}
        <div className="mb-10 max-w-2xl">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-[var(--fb-accent-border)] bg-[var(--fb-accent-soft)] px-3 py-1 text-[11.5px] font-semibold text-[var(--fb-accent)]">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Legal &amp; Privacy</span>
          </div>
          <h1 className="text-[32px] font-bold tracking-[-0.03em] text-[var(--fb-text)] sm:text-[44px]">
            Privacy Policy
          </h1>
          <p className="mt-2.5 text-[14px] text-[var(--fb-text-muted)]">
            Last updated: December 23, 2026
          </p>
        </div>

        {/* Mobile collapsible TOC */}
        <div className="mb-6 lg:hidden">
          <div className="overflow-hidden rounded-2xl border border-black/[0.07] bg-white/70 backdrop-blur-md dark:border-white/[0.08] dark:bg-white/[0.04]">
            <button
              type="button"
              onClick={() => setMobileTocOpen((v) => !v)}
              className="flex h-12 w-full items-center justify-between px-4 text-[13.5px] font-semibold text-[var(--fb-text)]"
            >
              <span className="flex items-center gap-2">
                <List className="h-4 w-4 text-[var(--fb-accent)]" />
                On this page
              </span>
              <ChevronDown
                className={`h-4 w-4 text-[var(--fb-text-muted)] transition-transform duration-200 ${
                  mobileTocOpen ? 'rotate-180' : 'rotate-0'
                }`}
              />
            </button>
            <AnimatePresence initial={false}>
              {mobileTocOpen && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={IOS_SPRING_GENTLE}
                  className="overflow-hidden border-t border-black/[0.06] dark:border-white/[0.06]"
                >
                  <nav className="flex flex-col p-2">
                    {SECTIONS.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => scrollToSection(s.id)}
                        className={`flex min-h-[42px] items-center rounded-xl px-3 text-left text-[13px] font-medium transition-colors ${
                          activeId === s.id
                            ? 'bg-[var(--fb-accent-soft)] text-[var(--fb-accent)]'
                            : 'text-[var(--fb-text-secondary)] hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
                        }`}
                      >
                        {s.title}
                      </button>
                    ))}
                  </nav>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Desktop sticky TOC + content */}
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-[240px_1fr]">
          <aside className="hidden lg:block">
            <div className="sticky top-24 rounded-2xl border border-black/[0.06] bg-white/60 p-3 backdrop-blur-md dark:border-white/[0.07] dark:bg-white/[0.03]">
              <div className="mb-2 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--fb-text-muted)]">
                Contents
              </div>
              <nav aria-label="Privacy policy sections" className="space-y-0.5">
                {SECTIONS.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => scrollToSection(s.id)}
                    className={`flex w-full items-center rounded-xl px-2.5 py-2 text-left text-[13px] font-medium transition-colors ${
                      activeId === s.id
                        ? 'bg-[var(--fb-accent-soft)] text-[var(--fb-accent)]'
                        : 'text-[var(--fb-text-secondary)] hover:bg-black/[0.04] hover:text-[var(--fb-text)] dark:hover:bg-white/[0.05]'
                    }`}
                  >
                    {s.title}
                  </button>
                ))}
              </nav>
            </div>
          </aside>

          <article className="space-y-6">
            {/* Highlight callout */}
            <div className="rounded-2xl border border-[var(--fb-accent-border)] bg-[var(--fb-accent-soft)]/50 p-5">
              <div className="text-[12px] font-semibold uppercase tracking-wider text-[var(--fb-accent)]">
                Key Promise
              </div>
              <p className="mt-1.5 text-[14.5px] leading-relaxed text-[var(--fb-text)]">
                FileBase has no central database holding your business transactions. Your entries stay directly inside your own Google Sheet and your device&apos;s local offline cache.
              </p>
            </div>

            <div className="divide-y divide-black/[0.06] overflow-hidden rounded-[24px] border border-black/[0.06] bg-white/65 backdrop-blur-md dark:divide-white/[0.06] dark:border-white/[0.07] dark:bg-white/[0.03]">
              {SECTIONS.map((sec, idx) => (
                <section
                  key={sec.id}
                  id={sec.id}
                  className="scroll-mt-24 px-6 py-7 sm:px-8"
                >
                  <h2 className="text-[19px] font-semibold tracking-tight text-[var(--fb-text)] sm:text-[21px]">
                    <span className="mr-2 text-[14px] font-semibold tabular-nums text-[var(--fb-accent)]">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    {sec.title}
                  </h2>
                  <div className="mt-3 space-y-3 text-[14.5px] leading-[1.7] text-[var(--fb-text-secondary)]">
                    {sec.body.map((para, pIdx) => (
                      <p key={pIdx}>{para}</p>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          </article>
        </div>
      </main>

      <footer className="border-t border-black/[0.06] bg-white/40 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-8 dark:border-white/[0.07] dark:bg-black/15">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-4 text-[12.5px] text-[var(--fb-text-muted)] sm:flex-row sm:px-6">
          <div className="flex items-center gap-2">
            <BrandMark size={20} />
            <span className="font-semibold text-[var(--fb-text)]">FileBase</span>
          </div>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="transition-colors hover:text-[var(--fb-text)]"
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/app')}
              className="transition-colors hover:text-[var(--fb-text)]"
            >
              Launch Web App
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
