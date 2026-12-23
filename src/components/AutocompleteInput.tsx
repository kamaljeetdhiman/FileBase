import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { IOS_DROPDOWN_EXIT, IOS_SPRING_DROPDOWN } from '../utils/motion';

interface AutocompleteInputProps {
  value: string;
  onChange: (value: string) => void;
  suggestions: string[];
  placeholder?: string;
  ariaLabel: string;
  inputRef?: React.RefObject<HTMLInputElement | null>;
  className?: string;
  onEnterKey?: () => void;
  onSelectSuggestion?: (value: string) => void;
  required?: boolean;
  id?: string;
}

interface MenuCoords {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
  placement: 'bottom' | 'top';
}

/**
 * Fast, keyboard-first autocomplete combobox tailored for Excel-speed batch entry.
 * Renders its iOS-style glass suggestion menu in a fixed portal (`document.body`)
 * so parent `overflow-hidden` / scroll containers can never clip it.
 */
export function AutocompleteInput({
  value,
  onChange,
  suggestions,
  placeholder,
  ariaLabel,
  inputRef,
  className = '',
  onEnterKey,
  onSelectSuggestion,
  required = false,
  id,
}: AutocompleteInputProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [coords, setCoords] = useState<MenuCoords | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);
  const listboxId = useId();

  const matches = useMemo(() => {
    const q = value.trim().toLowerCase();
    const list = q
      ? suggestions.filter((s) => s.toLowerCase().includes(q) && s.toLowerCase() !== q)
      : suggestions;
    return list.slice(0, 7);
  }, [value, suggestions]);

  const isMenuVisible = open && matches.length > 0;

  const updateCoords = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const margin = 8;
    const gap = 5;
    const spaceBelow = window.innerHeight - rect.bottom - margin - gap;
    const spaceAbove = rect.top - margin - gap;
    const desired = 224;
    const flipUp = spaceBelow < 150 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(96, Math.min(desired, flipUp ? spaceAbove : spaceBelow));
    const width = Math.max(rect.width, 180);
    const left = Math.max(margin, Math.min(rect.left, window.innerWidth - width - margin));

    if (flipUp) {
      setCoords({
        left,
        width,
        bottom: window.innerHeight - rect.top + gap,
        maxHeight,
        placement: 'top',
      });
    } else {
      setCoords({
        left,
        width,
        top: rect.bottom + gap,
        maxHeight,
        placement: 'bottom',
      });
    }
  }, []);

  useLayoutEffect(() => {
    if (!isMenuVisible) return;
    updateCoords();
  }, [isMenuVisible, matches.length, updateCoords]);

  useEffect(() => {
    if (!isMenuVisible) return;
    const onScrollOrResize = () => updateCoords();
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);
    return () => {
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [isMenuVisible, updateCoords]);

  useEffect(() => {
    setActiveIndex(-1);
  }, [value]);

  useEffect(() => {
    if (!open) return;
    function handleOutside(e: PointerEvent) {
      const target = e.target as Node;
      if (containerRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      setOpen(false);
    }
    document.addEventListener('pointerdown', handleOutside);
    return () => document.removeEventListener('pointerdown', handleOutside);
  }, [open]);

  const commitOption = (option: string) => {
    onChange(option);
    setOpen(false);
    setActiveIndex(-1);
    onSelectSuggestion?.(option);
  };

  return (
    <div ref={containerRef} className="relative w-full">
      <input
        ref={inputRef}
        id={id}
        type="text"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={isMenuVisible}
        aria-controls={listboxId}
        aria-autocomplete="list"
        autoComplete="off"
        required={required}
        value={value}
        placeholder={placeholder}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            if (!open) setOpen(true);
            if (matches.length > 0) {
              e.preventDefault();
              setActiveIndex((prev) => (prev + 1) % matches.length);
            }
          } else if (e.key === 'ArrowUp') {
            if (open && matches.length > 0) {
              e.preventDefault();
              setActiveIndex((prev) => (prev <= 0 ? matches.length - 1 : prev - 1));
            }
          } else if (e.key === 'Escape') {
            if (open) {
              e.preventDefault();
              e.stopPropagation();
              setOpen(false);
            }
          } else if (e.key === 'Tab' && open && activeIndex >= 0 && matches[activeIndex]) {
            commitOption(matches[activeIndex]);
          } else if (e.key === 'Enter') {
            if (open && activeIndex >= 0 && matches[activeIndex]) {
              e.preventDefault();
              commitOption(matches[activeIndex]);
            } else if (onEnterKey) {
              e.preventDefault();
              setOpen(false);
              onEnterKey();
            }
          }
        }}
        className={className}
      />

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {isMenuVisible && coords && (
              <motion.ul
                ref={menuRef}
                id={listboxId}
                role="listbox"
                initial={{
                  opacity: 0,
                  scale: 0.94,
                  y: coords.placement === 'top' ? 4 : -4,
                }}
                animate={{
                  opacity: 1,
                  scale: 1,
                  y: 0,
                  transition: IOS_SPRING_DROPDOWN,
                }}
                exit={{
                  opacity: 0,
                  scale: 0.94,
                  y: coords.placement === 'top' ? 4 : -4,
                  transition: IOS_DROPDOWN_EXIT,
                }}
                style={{
                  position: 'fixed',
                  left: coords.left,
                  width: coords.width,
                  top: coords.top,
                  bottom: coords.bottom,
                  maxHeight: coords.maxHeight,
                  transformOrigin: coords.placement === 'top' ? 'bottom center' : 'top center',
                  zIndex: 9999,
                }}
                className="fb-ios-popover overflow-y-auto p-1.5"
              >
                {matches.map((option, idx) => {
                  const active = idx === activeIndex;
                  return (
                    <li
                      key={option}
                      role="option"
                      aria-selected={active}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        commitOption(option);
                      }}
                      onPointerDown={(e) => {
                        // Support touch selection cleanly before input loses focus
                        if (e.pointerType === 'touch') {
                          e.preventDefault();
                          commitOption(option);
                        }
                      }}
                      onMouseEnter={() => setActiveIndex(idx)}
                      className={`cursor-pointer truncate rounded-[10px] px-3 py-2 text-[13.5px] transition-colors duration-100 active:scale-[0.985] ${
                        active
                          ? 'bg-[var(--fb-accent-soft)] font-medium text-[var(--fb-accent)]'
                          : 'text-[var(--fb-text)] hover:bg-black/[0.05] dark:hover:bg-white/[0.08]'
                      }`}
                    >
                      {option}
                    </li>
                  );
                })}
              </motion.ul>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </div>
  );
}
