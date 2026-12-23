import type { Transition } from 'framer-motion';

/**
 * Reusable iOS-inspired velocity-aware spring presets for FileBase.
 * All transitions animate GPU-composited properties only (`transform`, `opacity`).
 * Respects `prefers-reduced-motion` automatically via `<MotionConfig reducedMotion="user">`.
 */

/** Fast, crisp spring for segmented controls, nav pills, and active indicators */
export const IOS_SPRING_SNAPPY: Transition = {
  type: 'spring',
  stiffness: 460,
  damping: 34,
  mass: 0.7,
};

/** Balanced spring for modals, sheets, and overlays with momentum handoff */
export const IOS_SPRING_SHEET: Transition = {
  type: 'spring',
  stiffness: 380,
  damping: 34,
  mass: 0.85,
};

/** Gentle spring for view swaps, expanded sections, and soft layout morphs */
export const IOS_SPRING_GENTLE: Transition = {
  type: 'spring',
  stiffness: 300,
  damping: 30,
  mass: 0.9,
};

/** Snappy iOS dropdown expansion with zero bouncy overshoot */
export const IOS_SPRING_DROPDOWN: Transition = {
  type: 'spring',
  stiffness: 450,
  damping: 32,
  mass: 0.8,
};

/** Faster exit transition for closing popovers/dropdowns */
export const IOS_DROPDOWN_EXIT: Transition = {
  duration: 0.13,
  ease: [0.16, 1, 0.3, 1],
};

/** Immediate tactile press scale feedback */
export const IOS_TAP_SCALE = {
  scale: 0.97,
};

/** Subtle button press for larger surfaces */
export const IOS_TAP_SUBTLE = {
  scale: 0.985,
};

/** Gesture thresholds for drag-to-dismiss sheets */
export const SHEET_DISMISS_OFFSET_PX = 110;
export const SHEET_DISMISS_VELOCITY = 500;
