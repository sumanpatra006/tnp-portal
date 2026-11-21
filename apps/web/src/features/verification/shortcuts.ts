/** The verification screen's keys, shown by `?`. */
export const SHORTCUTS = [
  ['J', 'Next student'],
  ['K', 'Previous student'],
  ['A', 'Approve the next pending document'],
  ['R', 'Reject the next pending document (asks for the reason)'],
  ['V', 'Verify the profile'],
  ['Esc', 'Close the review'],
  ['?', 'Show these shortcuts'],
] as const;

/** True while the user types or a dialog is open, when single-letter keys must not act. */
export function isTyping(event: KeyboardEvent) {
  if (event.metaKey || event.ctrlKey || event.altKey) return true;
  const target = event.target as HTMLElement | null;
  if (
    target?.closest(
      'input, textarea, select, [contenteditable="true"], [role="dialog"], [role="alertdialog"], [role="listbox"]',
    )
  ) {
    return true;
  }
  return document.querySelector('[role="dialog"], [role="alertdialog"]') !== null;
}
