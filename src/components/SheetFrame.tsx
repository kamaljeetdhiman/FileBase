import type { ReactNode } from 'react';
import { motion, useDragControls, useMotionValue, useTransform, type PanInfo } from 'framer-motion';
import {
  IOS_SPRING_SHEET,
  SHEET_DISMISS_OFFSET_PX,
  SHEET_DISMISS_VELOCITY,
} from '../utils/motion';

interface SheetFrameProps {
  children: ReactNode;
  onClose: () => void;
  ariaLabelledBy?: string;
  maxWidthClass?: string;
  canDismiss?: boolean;
}

/**
 * Interruptible iOS-inspired sheet/modal container.
 * - Direct 1:1 vertical drag tracking via the grab handle (pointer capture built into Motion)
 * - Momentum handoff on release: dismisses if dragged > 110px OR velocity.y > 500 px/s
 * - Backdrop opacity tracks live drag position smoothly (GPU-composited only)
 * - Never locks input mid-transition; allows reversing or grabbing mid-flight
 */
export function SheetFrame({
  children,
  onClose,
  ariaLabelledBy,
  maxWidthClass = 'max-w-2xl',
  canDismiss = true,
}: SheetFrameProps) {
  const dragControls = useDragControls();
  const y = useMotionValue(0);
  const backdropOpacity = useTransform(y, [0, 320], [1, 0.2]);

  const handleDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (!canDismiss) return;
    if (info.offset.y > SHEET_DISMISS_OFFSET_PX || info.velocity.y > SHEET_DISMISS_VELOCITY) {
      onClose();
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
      style={{ opacity: backdropOpacity }}
      className="animate-fb-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={ariaLabelledBy}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && canDismiss) onClose();
      }}
    >
      <motion.div
        style={{ y }}
        initial={{ opacity: 0, y: 24, scale: 0.965 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 20, scale: 0.97 }}
        transition={IOS_SPRING_SHEET}
        drag={canDismiss ? 'y' : false}
        dragControls={dragControls}
        dragListener={false}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0.08, bottom: 0.65 }}
        onDragEnd={handleDragEnd}
        className={`fb-glass-modal flex max-h-[90vh] w-full ${maxWidthClass} flex-col overflow-hidden rounded-2xl`}
      >
        {/* Tactile grab handle — always mounted to prevent layout jump when canDismiss toggles */}
        <div
          onPointerDown={canDismiss ? (e) => dragControls.start(e) : undefined}
          title={canDismiss ? 'Drag down to dismiss' : undefined}
          className={`flex shrink-0 items-center justify-center pb-0.5 pt-2 transition-opacity duration-150 ${
            canDismiss
              ? 'cursor-grab touch-none opacity-100 active:cursor-grabbing'
              : 'pointer-events-none opacity-40'
          }`}
        >
          <span
            className="h-1 w-9 rounded-full bg-[var(--fb-border-strong)]/80"
            aria-hidden="true"
          />
        </div>
        {children}
      </motion.div>
    </motion.div>
  );
}
