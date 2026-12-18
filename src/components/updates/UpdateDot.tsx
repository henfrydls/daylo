/**
 * The dot that says a new version is still waiting.
 *
 * It exists because Later means later, not no, and because the pill in the header says a
 * version for three visits only (#325). Something has to hold the offer after that, and a
 * pill that never left would be the app saying the same thing at every visit.
 *
 * Only this has one. A dot on everything is a dot that means nothing.
 *
 * emerald-600 and not emerald-500: 3.67:1 against white where 1.4.11 asks 3:1, while the
 * lighter one is 2.46:1. It is the only thing carrying this meaning, so it has to be
 * visible on its own.
 *
 * It says nothing by itself, and a dot nobody can hear is decoration. What speaks is the
 * text beside it in the menu entry, and the label of the button it sits on.
 */
export function UpdateDot({ className = '' }: { className?: string }) {
  return (
    <span
      className={`h-2 w-2 shrink-0 rounded-full bg-emerald-600 ${className}`}
      aria-hidden="true"
      data-testid="update-dot"
    />
  )
}
