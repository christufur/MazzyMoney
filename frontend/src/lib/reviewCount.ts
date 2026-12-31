/**
 * The menu badge and the pages that change rows live in different parts of the tree.
 * Any saved edit that can change how many rows need review announces it here.
 */
const REVIEW_COUNT_CHANGED = 'mazzy:review-count-changed';

export const announceReviewCountChange = () => {
  window.dispatchEvent(new Event(REVIEW_COUNT_CHANGED));
};

export const onReviewCountChange = (listener: () => void) => {
  window.addEventListener(REVIEW_COUNT_CHANGED, listener);
  return () => window.removeEventListener(REVIEW_COUNT_CHANGED, listener);
};
