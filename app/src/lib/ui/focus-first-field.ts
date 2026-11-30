// focusFirstField —— moves focus to the first field inside `root`. A "new" button stays enabled while
// its form is open; pressing it again brings the owner back to the form instead of doing nothing.
export function focusFirstField(root: HTMLElement | null): void {
  root?.querySelector<HTMLElement>('input, textarea, select')?.focus();
}
