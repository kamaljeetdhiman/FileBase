import { useEffect, useId, useMemo, useRef, useState } from 'react';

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

/**
 * Fast, keyboard-first autocomplete combobox tailored for Excel-speed batch entry.
 * Supports ArrowUp/Down navigation, Enter to select (or submit when menu closed),
 * Tab to accept highlighted item, and Escape to dismiss suggestions.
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
  const containerRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();

  const matches = useMemo(() => {
    const q = value.trim().toLowerCase();
    const list = q
      ? suggestions.filter((s) => s.toLowerCase().includes(q) && s.toLowerCase() !== q)
      : suggestions;
    return list.slice(0, 7);
  }, [value, suggestions]);

  useEffect(() => {
    setActiveIndex(-1);
  }, [value]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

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
        aria-expanded={open && matches.length > 0}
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

      {open && matches.length > 0 && (
        <ul
          id={listboxId}
          role="listbox"
          className="absolute left-0 right-0 top-[calc(100%+4px)] z-50 max-h-56 overflow-y-auto rounded-md border border-[var(--fb-border-strong)] bg-[var(--fb-surface)] py-1 shadow-[var(--fb-shadow-md)]"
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
                onMouseEnter={() => setActiveIndex(idx)}
                className={`cursor-pointer truncate px-3 py-1.5 text-[13.5px] transition-colors ${
                  active
                    ? 'bg-[var(--fb-accent-soft)] text-[var(--fb-accent)] font-medium'
                    : 'text-[var(--fb-text)] hover:bg-[var(--fb-surface-hover)]'
                }`}
              >
                {option}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
