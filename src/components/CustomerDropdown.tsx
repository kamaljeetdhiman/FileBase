import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronDown, Search, Users, X } from 'lucide-react';
import {
  IOS_DROPDOWN_EXIT,
  IOS_SPRING_DROPDOWN,
  IOS_TAP_SCALE,
} from '../utils/motion';

interface CustomerDropdownProps {
  customers: string[];
  value: string;
  onChange: (customer: string) => void;
}

export function CustomerDropdown({ customers, value, onChange }: CustomerDropdownProps) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter((name) => name.toLowerCase().includes(q));
  }, [customers, filter]);

  // Flat option list (empty string represents "All Customers")
  const options = useMemo(
    () => (filter.trim() ? filtered : ['', ...filtered]),
    [filter, filtered],
  );

  useEffect(() => {
    if (!open) {
      setFilter('');
      setActiveIndex(0);
      return;
    }
    const raf = requestAnimationFrame(() => searchRef.current?.focus());
    const onPointerDown = (e: PointerEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [filter]);

  useEffect(() => {
    if (!open) return;
    const el = listRef.current?.querySelector(`[data-idx="${activeIndex}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, open]);

  const handleSelect = (name: string) => {
    onChange(name);
    // Tiny visual tick before closing smoothly so selection highlight registers
    window.setTimeout(() => setOpen(false), 55);
  };

  const handleMenuKeyDown = (e: React.KeyboardEvent) => {
    if (!open) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (options.length === 0) return;
      setActiveIndex((prev) => (prev + 1) % options.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (options.length === 0) return;
      setActiveIndex((prev) => (prev - 1 + options.length) % options.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = options[activeIndex];
      if (target !== undefined) handleSelect(target);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
    }
  };

  const label = value || 'All Customers';

  return (
    <div ref={wrapperRef} className="relative" onKeyDown={handleMenuKeyDown}>
      <motion.button
        type="button"
        whileTap={IOS_TAP_SCALE}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Filter by customer"
        onClick={() => setOpen((prev) => !prev)}
        className={`fb-ios-search-field fb-focus flex h-8.5 max-w-[205px] items-center justify-between gap-2 rounded-full pl-3 pr-2.5 text-[12.5px] font-medium ${
          value ? 'text-[var(--fb-accent)]' : 'text-[var(--fb-text)]'
        }`}
      >
        <span className="truncate">{label}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-[var(--fb-text-muted)] transition-transform duration-200 ${
            open ? 'rotate-180 text-[var(--fb-accent)]' : ''
          }`}
        />
      </motion.button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0, transition: IOS_SPRING_DROPDOWN }}
            exit={{ opacity: 0, scale: 0.92, y: -4, transition: IOS_DROPDOWN_EXIT }}
            style={{ transformOrigin: 'top left' }}
            className="fb-ios-popover absolute left-0 top-[calc(100%+6px)] z-[60] flex w-[252px] flex-col overflow-hidden p-1.5"
          >
            {customers.length >= 6 && (
              <div className="relative mb-1.5 px-0.5 pt-0.5">
                <Search className="pointer-events-none absolute left-3 top-[calc(50%+1px)] h-3.5 w-3.5 -translate-y-1/2 text-[var(--fb-text-muted)]" />
                <input
                  ref={searchRef}
                  type="text"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  placeholder="Find customer"
                  aria-label="Find customer"
                  className="fb-ios-search-field h-8 w-full rounded-full pl-8 pr-7 text-[12.5px] text-[var(--fb-text)] placeholder:text-[var(--fb-text-muted)]"
                />
                {filter && (
                  <button
                    type="button"
                    aria-label="Clear customer search"
                    onClick={() => {
                      setFilter('');
                      searchRef.current?.focus();
                    }}
                    className="absolute right-2.5 top-[calc(50%+1px)] flex h-4.5 w-4.5 -translate-y-1/2 items-center justify-center rounded-full bg-[var(--fb-text-muted)]/25 text-[var(--fb-text-secondary)] hover:text-[var(--fb-text)]"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                )}
              </div>
            )}

            <div
              ref={listRef}
              role="listbox"
              aria-label="Customers"
              className="max-h-[280px] overflow-y-auto"
            >
              {options.length === 0 ? (
                <div className="px-3 py-5 text-center text-[12px] text-[var(--fb-text-muted)]">
                  No matching customers
                </div>
              ) : (
                options.map((name, idx) => {
                  const isAll = name === '';
                  const selected = isAll ? !value : value === name;
                  const isFocused = idx === activeIndex;
                  return (
                    <div key={isAll ? '__all__' : name}>
                      <button
                        data-idx={idx}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        onMouseMove={() => {
                          if (activeIndex !== idx) setActiveIndex(idx);
                        }}
                        onClick={() => handleSelect(name)}
                        className={`fb-focus flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-1.5 text-left text-[12.5px] font-medium transition-colors duration-100 active:scale-[0.985] ${
                          selected
                            ? 'bg-[var(--fb-accent-soft)] text-[var(--fb-accent)]'
                            : isFocused
                              ? 'bg-black/[0.05] text-[var(--fb-text)] dark:bg-white/[0.08]'
                              : 'text-[var(--fb-text)] hover:bg-black/[0.05] dark:hover:bg-white/[0.08]'
                        }`}
                      >
                        <span className="flex h-4 w-4 shrink-0 items-center justify-center">
                          {selected ? (
                            <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                          ) : isAll ? (
                            <Users className="h-3.5 w-3.5 text-[var(--fb-text-muted)]" />
                          ) : null}
                        </span>
                        <span className="truncate">{isAll ? 'All Customers' : name}</span>
                      </button>
                      {isAll && options.length > 1 && (
                        <div
                          className="mx-2 my-1 h-[0.5px] bg-black/[0.08] dark:bg-white/[0.1]"
                          aria-hidden="true"
                        />
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
