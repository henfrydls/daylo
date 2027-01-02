import { useState, useRef, useEffect, useCallback, useMemo } from 'react'
import type { ReactNode } from 'react'
import { useAnimatedPresence } from '../../hooks'
import { isTab } from '../../lib/keys'
import { onAndroidBack } from '../../lib/androidBack'

export interface DropdownMenuActionItem {
  type?: 'action'
  label: string
  icon?: ReactNode
  onClick: () => void
  disabled?: boolean
  /**
   * Drawn after the label. It exists for the dot that says an update is waiting, and it is
   * a node rather than a flag so the menu does not have to know what any particular entry
   * wants to say about itself.
   */
  trailing?: ReactNode
}

export interface DropdownMenuDivider {
  type: 'divider'
}

export interface DropdownMenuInfoItem {
  type: 'info'
  label: string
  icon?: ReactNode
}

export type DropdownMenuItem = DropdownMenuActionItem | DropdownMenuDivider | DropdownMenuInfoItem

export interface DropdownMenuProps {
  trigger: ReactNode
  items: DropdownMenuItem[]
  'data-testid'?: string
  /** Told when it opens and closes, so what must not come up over it can wait. */
  onOpenChange?: (open: boolean) => void
}

export function DropdownMenu({
  trigger,
  items,
  'data-testid': testId,
  onOpenChange,
}: DropdownMenuProps) {
  const [isOpen, setIsOpen] = useState(false)
  // In a ref, so a caller that writes the function inline is not told again on every render.
  const tell = useRef(onOpenChange)
  useEffect(() => {
    tell.current = onOpenChange
  })
  useEffect(() => {
    tell.current?.(isOpen)
    // Taken out of the page while open (the corner turning from a menu into the gear): it
    // says it closed, or whoever was waiting for it waits for ever. Only an open one says
    // so, which is also what lets two of these share one listener: the copy that is never
    // opened never speaks after it mounts.
    if (!isOpen) return
    return () => tell.current?.(false)
  }, [isOpen])
  const { shouldRender: shouldRenderMenu, isVisible: isMenuVisible } = useAnimatedPresence(
    isOpen,
    100
  )
  const dropdownRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const [focusedIndex, setFocusedIndex] = useState(-1)

  // Android's back takes the menu away, the way Escape does, and not Daylo with it (#204).
  // On the stack only while open: with nothing there, back goes on closing the app.
  useEffect(() => {
    if (!isOpen) return
    return onAndroidBack(() => setIsOpen(false))
  }, [isOpen])

  // Closed when its button stops being drawn (68 in the list after 1.6.7). The header holds
  // one menu for a phone held upright and another for a wider window, and only one is
  // drawn: turning a phone with the menu open hid the open one, which stayed open out of
  // sight and on the back stack, so the next back closed it and nothing seen changed.
  useEffect(() => {
    if (!isOpen) return
    const stillDrawn = () => {
      const trigger = triggerRef.current
      if (trigger !== null && trigger.getClientRects().length === 0) setIsOpen(false)
    }
    window.addEventListener('resize', stillDrawn)
    return () => window.removeEventListener('resize', stillDrawn)
  }, [isOpen])

  // Close on click outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside)
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [isOpen])

  // Helper to check if item is an action item
  const isActionItem = (item: DropdownMenuItem): item is DropdownMenuActionItem => {
    return item.type === undefined || item.type === 'action'
  }

  // Get only action items for keyboard navigation (memoized for stable reference)
  const actionItems = useMemo(() => items.filter(isActionItem), [items])

  // Define handleItemClick before useEffect that uses it
  const handleItemClick = useCallback((item: DropdownMenuActionItem) => {
    if (item.disabled) return
    item.onClick()
    setIsOpen(false)
  }, [])

  // Handle keyboard navigation (only for action items)
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!isOpen) return
      // Tab first, and not in the switch: on Linux Shift+Tab has no name (see isTab).
      if (isTab(event)) {
        setIsOpen(false)
        return
      }

      switch (event.key) {
        case 'Escape':
          event.preventDefault()
          setIsOpen(false)
          triggerRef.current?.focus()
          break
        case 'ArrowDown':
          event.preventDefault()
          setFocusedIndex((prev) => {
            const enabledItems = actionItems.filter((item) => !item.disabled)
            if (enabledItems.length === 0) return -1
            if (prev === -1) return actionItems.indexOf(enabledItems[0])
            const currentEnabledIndex = enabledItems.findIndex(
              (_, i) => actionItems.indexOf(enabledItems[i]) === prev
            )
            const nextIndex = currentEnabledIndex + 1
            if (nextIndex >= enabledItems.length) return actionItems.indexOf(enabledItems[0])
            return actionItems.indexOf(enabledItems[nextIndex])
          })
          break
        case 'ArrowUp':
          event.preventDefault()
          setFocusedIndex((prev) => {
            const enabledItems = actionItems.filter((item) => !item.disabled)
            if (enabledItems.length === 0) return -1
            if (prev === -1) return actionItems.indexOf(enabledItems[enabledItems.length - 1])
            const currentEnabledIndex = enabledItems.findIndex(
              (_, i) => actionItems.indexOf(enabledItems[i]) === prev
            )
            const nextIndex = currentEnabledIndex - 1
            if (nextIndex < 0) return actionItems.indexOf(enabledItems[enabledItems.length - 1])
            return actionItems.indexOf(enabledItems[nextIndex])
          })
          break
        case 'Enter':
        case ' ':
          event.preventDefault()
          if (
            focusedIndex >= 0 &&
            actionItems[focusedIndex] &&
            !actionItems[focusedIndex].disabled
          ) {
            handleItemClick(actionItems[focusedIndex])
          }
          break
      }
    }

    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown)
    }

    return () => {
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen, focusedIndex, actionItems, handleItemClick])

  // Reset focus when menu opens — start with no focus so mobile/touch
  // doesn't show a pre-selected item. Keyboard arrows will set focus.
  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect */
    setFocusedIndex(-1)
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [isOpen, actionItems])

  const handleTriggerClick = () => {
    setIsOpen((prev) => !prev)
  }

  const handleTriggerKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Enter' || event.key === ' ' || event.key === 'ArrowDown') {
      event.preventDefault()
      setIsOpen(true)
    }
  }

  return (
    <div className="relative inline-block" ref={dropdownRef} data-testid={testId}>
      <button
        ref={triggerRef}
        onClick={handleTriggerClick}
        onKeyDown={handleTriggerKeyDown}
        className="inline-flex items-center focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-1 rounded-lg"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-controls={isOpen ? 'dropdown-menu' : undefined}
        type="button"
      >
        {trigger}
      </button>

      {shouldRenderMenu && (
        <div
          ref={menuRef}
          id="dropdown-menu"
          className={`
            absolute right-0 mt-2 min-w-[160px] z-50
            bg-white border border-gray-200 rounded-lg shadow-lg
            py-1 origin-top-right
            transition-[transform,opacity]
            ${
              isMenuVisible
                ? 'opacity-100 scale-100 duration-150 ease-[var(--ease-emphasized-decel)]'
                : 'opacity-0 scale-95 duration-100 ease-[var(--ease-emphasized-accel)]'
            }
          `}
          role="menu"
          aria-orientation="vertical"
          aria-label="Options menu"
        >
          {items.map((item, index) => {
            // Render divider
            if (item.type === 'divider') {
              return (
                <div
                  key={index}
                  className="my-1 border-t border-gray-100"
                  role="separator"
                  aria-hidden="true"
                />
              )
            }

            // Render info item (non-interactive)
            if (item.type === 'info') {
              return (
                <div
                  key={index}
                  className="px-4 py-2 text-xs text-gray-400 flex items-center gap-2"
                  role="presentation"
                >
                  {item.icon && (
                    <span className="w-3.5 h-3.5 flex-shrink-0" aria-hidden="true">
                      {item.icon}
                    </span>
                  )}
                  <span className="whitespace-nowrap">{item.label}</span>
                </div>
              )
            }

            // Render action item (default)
            const actionIndex = actionItems.indexOf(item)
            return (
              <button
                key={index}
                onClick={() => handleItemClick(item)}
                disabled={item.disabled}
                className={`
                  w-full px-4 py-2 text-sm text-left
                  flex items-center gap-2
                  transition-colors duration-150
                  focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-500
                  min-h-[44px] sm:min-h-0
                  ${
                    item.disabled
                      ? 'text-gray-400 cursor-not-allowed'
                      : 'text-gray-700 hover:bg-gray-100'
                  }
                  ${focusedIndex === actionIndex && !item.disabled ? 'bg-gray-100' : ''}
                `}
                role="menuitem"
                tabIndex={-1}
                aria-disabled={item.disabled}
              >
                {item.icon && (
                  <span className="w-4 h-4 flex-shrink-0" aria-hidden="true">
                    {item.icon}
                  </span>
                )}
                {/* The menu grows to fit the entry; the entry does not shrink to fit the
                    menu. Without this the label is allowed to shrink inside the flex row
                    and the box sizes itself to the shrunk label: "Check for new versions"
                    came out as three lines, measured at 1440 and again at 800, and worse
                    with the dot beside it. */}
                <span className="whitespace-nowrap">{item.label}</span>
                {item.trailing}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
