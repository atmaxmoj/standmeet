// FieldReason —— the line right under a field that says why the save refused it (useFieldError).
// Always mounted, so the field's aria-describedby can point at it the moment it is flagged; it takes
// no room while empty. className places it (a grid cell) where the field is on a grid.
// The gap from the field is its own mt-1 (4px) everywhere: a caller puts it in the same cell as the
// field, with no gap or space-y between the two.

export function FieldReason({ id, text, className = '' }: { id: string; text: string | null; className?: string }) {
  return <p id={id} className={`empty:hidden mt-1 mono text-meta text-(--color-accent) ${className}`}>{text}</p>;
}
