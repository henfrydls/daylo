import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DropdownMenu } from './DropdownMenu'
import type { DropdownMenuItem } from './DropdownMenu'

const createItems = (overrides: Partial<DropdownMenuItem>[] = []): DropdownMenuItem[] => [
  { label: 'Edit', onClick: vi.fn(), ...overrides[0] },
  { label: 'Delete', onClick: vi.fn(), ...overrides[1] },
  { label: 'Share', onClick: vi.fn(), ...overrides[2] },
]

describe('DropdownMenu', () => {
  describe('Rendering', () => {
    it('should render the trigger element', () => {
      const items = createItems()
      render(<DropdownMenu trigger={<span>Open Menu</span>} items={items} />)
      expect(screen.getByText('Open Menu')).toBeInTheDocument()
    })

    it('should not render menu items initially', () => {
      const items = createItems()
      render(<DropdownMenu trigger={<span>Open Menu</span>} items={items} />)
      expect(screen.queryByRole('menu')).not.toBeInTheDocument()
      expect(screen.queryByText('Edit')).not.toBeInTheDocument()
    })

    it('should render with custom data-testid', () => {
      const items = createItems()
      render(
        <DropdownMenu
          trigger={<span>Open Menu</span>}
          items={items}
          data-testid="custom-dropdown"
        />
      )
      expect(screen.getByTestId('custom-dropdown')).toBeInTheDocument()
    })

    it('should render item icons when provided', async () => {
      const user = userEvent.setup()
      const items: DropdownMenuItem[] = [
        { label: 'Edit', onClick: vi.fn(), icon: <span data-testid="edit-icon">E</span> },
      ]
      render(<DropdownMenu trigger={<span>Open Menu</span>} items={items} />)

      await user.click(screen.getByText('Open Menu'))
      expect(screen.getByTestId('edit-icon')).toBeInTheDocument()
    })
  })

  describe('Opening and Closing', () => {
    it('should open menu when trigger is clicked', async () => {
      const user = userEvent.setup()
      const items = createItems()
      render(<DropdownMenu trigger={<span>Open Menu</span>} items={items} />)

      await user.click(screen.getByText('Open Menu'))
      expect(screen.getByRole('menu')).toBeInTheDocument()
      expect(screen.getByText('Edit')).toBeInTheDocument()
      expect(screen.getByText('Delete')).toBeInTheDocument()
      expect(screen.getByText('Share')).toBeInTheDocument()
    })

    it('should close menu when trigger is clicked again', async () => {
      const user = userEvent.setup()
      const items = createItems()
      render(<DropdownMenu trigger={<span>Open Menu</span>} items={items} />)

      await user.click(screen.getByText('Open Menu'))
      expect(screen.getByRole('menu')).toBeInTheDocument()

      await user.click(screen.getByText('Open Menu'))
      await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())
    })

    it('should close menu when clicking outside', async () => {
      const user = userEvent.setup()
      const items = createItems()
      render(
        <div>
          <DropdownMenu trigger={<span>Open Menu</span>} items={items} />
          <button>Outside Button</button>
        </div>
      )

      await user.click(screen.getByText('Open Menu'))
      expect(screen.getByRole('menu')).toBeInTheDocument()

      // Click outside the dropdown
      fireEvent.mouseDown(screen.getByText('Outside Button'))
      await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())
    })

    it('should close menu when Escape key is pressed', async () => {
      const user = userEvent.setup()
      const items = createItems()
      render(<DropdownMenu trigger={<span>Open Menu</span>} items={items} />)

      await user.click(screen.getByText('Open Menu'))
      expect(screen.getByRole('menu')).toBeInTheDocument()

      await user.keyboard('{Escape}')
      await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())
    })

    it('should return focus to trigger after Escape closes menu', async () => {
      const user = userEvent.setup()
      const items = createItems()
      render(<DropdownMenu trigger={<span>Open Menu</span>} items={items} />)

      const triggerButton = screen.getByRole('button', { name: 'Open Menu' })
      await user.click(triggerButton)
      expect(screen.getByRole('menu')).toBeInTheDocument()

      await user.keyboard('{Escape}')
      expect(triggerButton).toHaveFocus()
    })

    it('should close menu when Tab key is pressed', async () => {
      const user = userEvent.setup()
      const items = createItems()
      render(<DropdownMenu trigger={<span>Open Menu</span>} items={items} />)

      await user.click(screen.getByText('Open Menu'))
      expect(screen.getByRole('menu')).toBeInTheDocument()

      await user.keyboard('{Tab}')
      await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())
    })

    it('should stay open on Ctrl+Tab, which changes the browser tab and not the menu', async () => {
      const user = userEvent.setup()
      render(<DropdownMenu trigger={<span>Open Menu</span>} items={createItems()} />)
      await user.click(screen.getByText('Open Menu'))

      fireEvent.keyDown(document, { key: 'Tab', code: 'Tab', ctrlKey: true })

      expect(screen.getByRole('button', { name: 'Open Menu' })).toHaveAttribute(
        'aria-expanded',
        'true'
      )
    })

    // WebKitGTK, the Linux app's engine, names Shift+Tab "Unidentified" (code "Tab").
    it('should close menu on the Shift+Tab WebKitGTK sends', async () => {
      const user = userEvent.setup()
      render(<DropdownMenu trigger={<span>Open Menu</span>} items={createItems()} />)
      await user.click(screen.getByText('Open Menu'))
      expect(screen.getByRole('menu')).toBeInTheDocument()

      fireEvent.keyDown(document, { key: 'Unidentified', code: 'Tab', shiftKey: true })

      await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())
    })
  })

  describe('Item Interaction', () => {
    it('should execute onClick and close menu when item is clicked', async () => {
      const user = userEvent.setup()
      const handleEdit = vi.fn()
      const items: DropdownMenuItem[] = [
        { label: 'Edit', onClick: handleEdit },
        { label: 'Delete', onClick: vi.fn() },
      ]
      render(<DropdownMenu trigger={<span>Open Menu</span>} items={items} />)

      await user.click(screen.getByText('Open Menu'))
      await user.click(screen.getByText('Edit'))

      expect(handleEdit).toHaveBeenCalledTimes(1)
      await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())
    })

    it('should not execute onClick for disabled items', async () => {
      const user = userEvent.setup()
      const handleEdit = vi.fn()
      const items: DropdownMenuItem[] = [
        { label: 'Edit', onClick: handleEdit, disabled: true },
        { label: 'Delete', onClick: vi.fn() },
      ]
      render(<DropdownMenu trigger={<span>Open Menu</span>} items={items} />)

      await user.click(screen.getByText('Open Menu'))
      await user.click(screen.getByText('Edit'))

      expect(handleEdit).not.toHaveBeenCalled()
    })

    it('should keep menu open when clicking disabled item', async () => {
      const user = userEvent.setup()
      const items: DropdownMenuItem[] = [
        { label: 'Edit', onClick: vi.fn(), disabled: true },
        { label: 'Delete', onClick: vi.fn() },
      ]
      render(<DropdownMenu trigger={<span>Open Menu</span>} items={items} />)

      await user.click(screen.getByText('Open Menu'))
      await user.click(screen.getByText('Edit'))

      expect(screen.getByRole('menu')).toBeInTheDocument()
    })
  })

  describe('Keyboard Navigation', () => {
    it('should open menu with Enter key on trigger', async () => {
      const user = userEvent.setup()
      const items = createItems()
      render(<DropdownMenu trigger={<span>Open Menu</span>} items={items} />)

      screen.getByRole('button', { name: 'Open Menu' }).focus()
      await user.keyboard('{Enter}')

      expect(screen.getByRole('menu')).toBeInTheDocument()
    })

    it('should open menu with Space key on trigger', async () => {
      const user = userEvent.setup()
      const items = createItems()
      render(<DropdownMenu trigger={<span>Open Menu</span>} items={items} />)

      screen.getByRole('button', { name: 'Open Menu' }).focus()
      await user.keyboard(' ')

      expect(screen.getByRole('menu')).toBeInTheDocument()
    })

    it('should open menu with ArrowDown key on trigger', async () => {
      const user = userEvent.setup()
      const items = createItems()
      render(<DropdownMenu trigger={<span>Open Menu</span>} items={items} />)

      screen.getByRole('button', { name: 'Open Menu' }).focus()
      await user.keyboard('{ArrowDown}')

      expect(screen.getByRole('menu')).toBeInTheDocument()
    })

    it('should not focus any item when menu opens (mobile-friendly)', async () => {
      const user = userEvent.setup()
      const items = createItems()
      render(<DropdownMenu trigger={<span>Open Menu</span>} items={items} />)

      await user.click(screen.getByText('Open Menu'))

      // No item should have visual focus on open
      const editItem = screen.getByText('Edit').closest('button')
      const deleteItem = screen.getByText('Delete').closest('button')
      const shareItem = screen.getByText('Share').closest('button')
      expect(editItem).not.toHaveClass('bg-gray-100')
      expect(deleteItem).not.toHaveClass('bg-gray-100')
      expect(shareItem).not.toHaveClass('bg-gray-100')
    })

    it('should focus first enabled item on first ArrowDown press', async () => {
      const user = userEvent.setup()
      const items: DropdownMenuItem[] = [
        { label: 'Edit', onClick: vi.fn(), disabled: true },
        { label: 'Delete', onClick: vi.fn() },
        { label: 'Share', onClick: vi.fn() },
      ]
      render(<DropdownMenu trigger={<span>Open Menu</span>} items={items} />)

      await user.click(screen.getByText('Open Menu'))

      // No focus initially
      expect(screen.getByText('Delete').closest('button')).not.toHaveClass('bg-gray-100')

      // ArrowDown should focus first enabled item (Delete, since Edit is disabled)
      await user.keyboard('{ArrowDown}')
      expect(screen.getByText('Delete').closest('button')).toHaveClass('bg-gray-100')
    })

    it('should move focus down with ArrowDown key', async () => {
      const user = userEvent.setup()
      const items = createItems()
      render(<DropdownMenu trigger={<span>Open Menu</span>} items={items} />)

      await user.click(screen.getByText('Open Menu'))

      // First ArrowDown focuses first item
      await user.keyboard('{ArrowDown}')
      expect(screen.getByText('Edit').closest('button')).toHaveClass('bg-gray-100')

      // Second ArrowDown moves to second item
      await user.keyboard('{ArrowDown}')
      expect(screen.getByText('Edit').closest('button')).not.toHaveClass('bg-gray-100')
      expect(screen.getByText('Delete').closest('button')).toHaveClass('bg-gray-100')
    })

    it('should move focus up with ArrowUp key', async () => {
      const user = userEvent.setup()
      const items = createItems()
      render(<DropdownMenu trigger={<span>Open Menu</span>} items={items} />)

      await user.click(screen.getByText('Open Menu'))
      // ArrowDown twice: first focuses Edit, second focuses Delete
      await user.keyboard('{ArrowDown}')
      await user.keyboard('{ArrowDown}')

      // Second item focused
      expect(screen.getByText('Delete').closest('button')).toHaveClass('bg-gray-100')

      await user.keyboard('{ArrowUp}')

      // First item should now be focused
      expect(screen.getByText('Edit').closest('button')).toHaveClass('bg-gray-100')
    })

    it('should wrap focus from last to first item with ArrowDown', async () => {
      const user = userEvent.setup()
      const items = createItems()
      render(<DropdownMenu trigger={<span>Open Menu</span>} items={items} />)

      await user.click(screen.getByText('Open Menu'))

      // Navigate to last item (3 ArrowDowns: -1→Edit→Delete→Share)
      await user.keyboard('{ArrowDown}')
      await user.keyboard('{ArrowDown}')
      await user.keyboard('{ArrowDown}')
      expect(screen.getByText('Share').closest('button')).toHaveClass('bg-gray-100')

      // Wrap to first
      await user.keyboard('{ArrowDown}')
      expect(screen.getByText('Edit').closest('button')).toHaveClass('bg-gray-100')
    })

    it('should wrap focus from first to last item with ArrowUp', async () => {
      const user = userEvent.setup()
      const items = createItems()
      render(<DropdownMenu trigger={<span>Open Menu</span>} items={items} />)

      await user.click(screen.getByText('Open Menu'))

      // No item focused initially; ArrowUp should go to last item
      await user.keyboard('{ArrowUp}')
      expect(screen.getByText('Share').closest('button')).toHaveClass('bg-gray-100')
    })

    it('should skip disabled items during navigation', async () => {
      const user = userEvent.setup()
      const items: DropdownMenuItem[] = [
        { label: 'Edit', onClick: vi.fn() },
        { label: 'Delete', onClick: vi.fn(), disabled: true },
        { label: 'Share', onClick: vi.fn() },
      ]
      render(<DropdownMenu trigger={<span>Open Menu</span>} items={items} />)

      await user.click(screen.getByText('Open Menu'))

      // First ArrowDown focuses Edit
      await user.keyboard('{ArrowDown}')
      expect(screen.getByText('Edit').closest('button')).toHaveClass('bg-gray-100')

      // Second ArrowDown should skip disabled Delete and focus Share
      await user.keyboard('{ArrowDown}')
      expect(screen.getByText('Share').closest('button')).toHaveClass('bg-gray-100')
    })

    it('should execute onClick with Enter key on focused item', async () => {
      const user = userEvent.setup()
      const handleDelete = vi.fn()
      const items: DropdownMenuItem[] = [
        { label: 'Edit', onClick: vi.fn() },
        { label: 'Delete', onClick: handleDelete },
      ]
      render(<DropdownMenu trigger={<span>Open Menu</span>} items={items} />)

      await user.click(screen.getByText('Open Menu'))
      // Two ArrowDowns: -1→Edit→Delete
      await user.keyboard('{ArrowDown}')
      await user.keyboard('{ArrowDown}')
      await user.keyboard('{Enter}')

      expect(handleDelete).toHaveBeenCalledTimes(1)
      await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())
    })

    it('should execute onClick with Space key on focused item', async () => {
      const user = userEvent.setup()
      const handleEdit = vi.fn()
      const items: DropdownMenuItem[] = [
        { label: 'Edit', onClick: handleEdit },
        { label: 'Delete', onClick: vi.fn() },
      ]
      render(<DropdownMenu trigger={<span>Open Menu</span>} items={items} />)

      await user.click(screen.getByText('Open Menu'))
      // Focus first item via keyboard, then activate with Space
      await user.keyboard('{ArrowDown}')
      await user.keyboard(' ')

      expect(handleEdit).toHaveBeenCalledTimes(1)
      await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())
    })

    it('should skip disabled items and focus first enabled via ArrowDown', async () => {
      const user = userEvent.setup()
      const handleEdit = vi.fn()
      const items: DropdownMenuItem[] = [
        { label: 'Edit', onClick: handleEdit, disabled: true },
        { label: 'Delete', onClick: vi.fn() },
      ]
      render(<DropdownMenu trigger={<span>Open Menu</span>} items={items} />)

      await user.click(screen.getByText('Open Menu'))

      // No item focused on open
      expect(screen.getByText('Delete').closest('button')).not.toHaveClass('bg-gray-100')

      // ArrowDown should skip disabled Edit and focus Delete
      await user.keyboard('{ArrowDown}')
      expect(screen.getByText('Delete').closest('button')).toHaveClass('bg-gray-100')
    })
  })

  describe('Accessibility', () => {
    it('should have aria-haspopup on trigger button', () => {
      const items = createItems()
      render(<DropdownMenu trigger={<span>Open Menu</span>} items={items} />)

      const trigger = screen.getByRole('button', { name: 'Open Menu' })
      expect(trigger).toHaveAttribute('aria-haspopup', 'menu')
    })

    it('should have aria-expanded=false when menu is closed', () => {
      const items = createItems()
      render(<DropdownMenu trigger={<span>Open Menu</span>} items={items} />)

      const trigger = screen.getByRole('button', { name: 'Open Menu' })
      expect(trigger).toHaveAttribute('aria-expanded', 'false')
    })

    it('should have aria-expanded=true when menu is open', async () => {
      const user = userEvent.setup()
      const items = createItems()
      render(<DropdownMenu trigger={<span>Open Menu</span>} items={items} />)

      const trigger = screen.getByRole('button', { name: 'Open Menu' })
      await user.click(trigger)

      expect(trigger).toHaveAttribute('aria-expanded', 'true')
    })

    it('should have aria-controls pointing to menu when open', async () => {
      const user = userEvent.setup()
      const items = createItems()
      render(<DropdownMenu trigger={<span>Open Menu</span>} items={items} />)

      const trigger = screen.getByRole('button', { name: 'Open Menu' })
      await user.click(trigger)

      expect(trigger).toHaveAttribute('aria-controls', 'dropdown-menu')
    })

    it('should not have aria-controls when menu is closed', () => {
      const items = createItems()
      render(<DropdownMenu trigger={<span>Open Menu</span>} items={items} />)

      const trigger = screen.getByRole('button', { name: 'Open Menu' })
      expect(trigger).not.toHaveAttribute('aria-controls')
    })

    it('should have role="menu" on the dropdown container', async () => {
      const user = userEvent.setup()
      const items = createItems()
      render(<DropdownMenu trigger={<span>Open Menu</span>} items={items} />)

      await user.click(screen.getByText('Open Menu'))
      expect(screen.getByRole('menu')).toBeInTheDocument()
    })

    it('should have role="menuitem" on each item', async () => {
      const user = userEvent.setup()
      const items = createItems()
      render(<DropdownMenu trigger={<span>Open Menu</span>} items={items} />)

      await user.click(screen.getByText('Open Menu'))

      const menuItems = screen.getAllByRole('menuitem')
      expect(menuItems).toHaveLength(3)
    })

    it('should have aria-disabled on disabled items', async () => {
      const user = userEvent.setup()
      const items: DropdownMenuItem[] = [
        { label: 'Edit', onClick: vi.fn(), disabled: true },
        { label: 'Delete', onClick: vi.fn() },
      ]
      render(<DropdownMenu trigger={<span>Open Menu</span>} items={items} />)

      await user.click(screen.getByText('Open Menu'))

      const editItem = screen.getByText('Edit').closest('button')
      const deleteItem = screen.getByText('Delete').closest('button')

      expect(editItem).toHaveAttribute('aria-disabled', 'true')
      // Non-disabled items don't have aria-disabled attribute (undefined becomes no attribute)
      expect(deleteItem).not.toHaveAttribute('aria-disabled', 'true')
    })

    it('should have aria-orientation on menu', async () => {
      const user = userEvent.setup()
      const items = createItems()
      render(<DropdownMenu trigger={<span>Open Menu</span>} items={items} />)

      await user.click(screen.getByText('Open Menu'))

      const menu = screen.getByRole('menu')
      expect(menu).toHaveAttribute('aria-orientation', 'vertical')
    })

    it('should have aria-label on menu', async () => {
      const user = userEvent.setup()
      const items = createItems()
      render(<DropdownMenu trigger={<span>Open Menu</span>} items={items} />)

      await user.click(screen.getByText('Open Menu'))

      const menu = screen.getByRole('menu')
      expect(menu).toHaveAttribute('aria-label', 'Options menu')
    })

    it('should have tabIndex=-1 on menu items', async () => {
      const user = userEvent.setup()
      const items = createItems()
      render(<DropdownMenu trigger={<span>Open Menu</span>} items={items} />)

      await user.click(screen.getByText('Open Menu'))

      const menuItems = screen.getAllByRole('menuitem')
      menuItems.forEach((item) => {
        expect(item).toHaveAttribute('tabindex', '-1')
      })
    })

    it('should have type="button" on trigger', () => {
      const items = createItems()
      render(<DropdownMenu trigger={<span>Open Menu</span>} items={items} />)

      const trigger = screen.getByRole('button', { name: 'Open Menu' })
      expect(trigger).toHaveAttribute('type', 'button')
    })
  })

  // The menu grows to fit its entries; the entries do not shrink to fit the menu. Measured
  // in the real engine before this existed: "Check for new versions" came out as three
  // lines at 1440 and again at 800, because the label span was allowed to shrink inside
  // the flex row and the box sized itself to the shrunk label. jsdom lays nothing out, so
  // this guards the instruction rather than the result; the result is a capture.
  describe('Labels on one line', () => {
    it('keeps an action item on one line', async () => {
      const user = userEvent.setup()
      render(
        <DropdownMenu
          trigger={<span>Open Menu</span>}
          items={[{ label: 'Check for new versions', onClick: vi.fn() }]}
        />
      )

      await user.click(screen.getByText('Open Menu'))

      expect(screen.getByText('Check for new versions')).toHaveClass('whitespace-nowrap')
    })

    it('keeps an info item on one line too', async () => {
      const user = userEvent.setup()
      render(
        <DropdownMenu
          trigger={<span>Open Menu</span>}
          items={[{ type: 'info', label: 'v1.4.0' }]}
        />
      )

      await user.click(screen.getByText('Open Menu'))

      expect(screen.getByText('v1.4.0')).toHaveClass('whitespace-nowrap')
    })
  })

  describe('Edge Cases', () => {
    it('should handle empty items array', async () => {
      const user = userEvent.setup()
      render(<DropdownMenu trigger={<span>Open Menu</span>} items={[]} />)

      await user.click(screen.getByText('Open Menu'))

      expect(screen.getByRole('menu')).toBeInTheDocument()
      expect(screen.queryAllByRole('menuitem')).toHaveLength(0)
    })

    it('should handle all disabled items', async () => {
      const user = userEvent.setup()
      const items: DropdownMenuItem[] = [
        { label: 'Edit', onClick: vi.fn(), disabled: true },
        { label: 'Delete', onClick: vi.fn(), disabled: true },
      ]
      render(<DropdownMenu trigger={<span>Open Menu</span>} items={items} />)

      await user.click(screen.getByText('Open Menu'))

      // No item should have the focused style since all are disabled
      const editItem = screen.getByText('Edit').closest('button')
      const deleteItem = screen.getByText('Delete').closest('button')
      expect(editItem).not.toHaveClass('bg-gray-100')
      expect(deleteItem).not.toHaveClass('bg-gray-100')
    })

    it('should handle single item', async () => {
      const user = userEvent.setup()
      const handleClick = vi.fn()
      const items: DropdownMenuItem[] = [{ label: 'Edit', onClick: handleClick }]
      render(<DropdownMenu trigger={<span>Open Menu</span>} items={items} />)

      await user.click(screen.getByText('Open Menu'))
      await user.click(screen.getByText('Edit'))

      expect(handleClick).toHaveBeenCalledTimes(1)
    })

    it('should reset focus index when menu closes and reopens', async () => {
      const user = userEvent.setup()
      const items = createItems()
      render(<DropdownMenu trigger={<span>Open Menu</span>} items={items} />)

      // Open and navigate
      await user.click(screen.getByText('Open Menu'))
      await user.keyboard('{ArrowDown}')
      await user.keyboard('{ArrowDown}')
      expect(screen.getByText('Delete').closest('button')).toHaveClass('bg-gray-100')

      // Close
      await user.keyboard('{Escape}')

      // Reopen - should start with no focus
      await user.click(screen.getByText('Open Menu'))
      expect(screen.getByText('Edit').closest('button')).not.toHaveClass('bg-gray-100')
      expect(screen.getByText('Delete').closest('button')).not.toHaveClass('bg-gray-100')
      expect(screen.getByText('Share').closest('button')).not.toHaveClass('bg-gray-100')
    })
  })

  // So something beside the menu can wait for it: the update sheet must not come up over
  // a menu somebody is in the middle of using.
  describe('Telling whoever asked', () => {
    it('says when it opens and when it closes', async () => {
      const onOpenChange = vi.fn()
      render(
        <DropdownMenu
          trigger={<span>Open Menu</span>}
          items={createItems()}
          onOpenChange={onOpenChange}
        />
      )
      onOpenChange.mockClear()

      await userEvent.click(screen.getByText('Open Menu'))
      expect(onOpenChange).toHaveBeenLastCalledWith(true)

      await userEvent.click(screen.getByText('Edit'))
      expect(onOpenChange).toHaveBeenLastCalledWith(false)
    })

    // The header's corner turns from the menu into the gear when reminders turn out not to
    // exist. An open menu taken away that way must still say it is closed.
    it('says it closed when it is taken away open', async () => {
      const onOpenChange = vi.fn()
      const { unmount } = render(
        <DropdownMenu
          trigger={<span>Open Menu</span>}
          items={createItems()}
          onOpenChange={onOpenChange}
        />
      )
      await userEvent.click(screen.getByText('Open Menu'))
      expect(onOpenChange).toHaveBeenLastCalledWith(true)

      unmount()

      expect(onOpenChange).toHaveBeenLastCalledWith(false)
    })

    it('says nothing when it is taken away closed', () => {
      const onOpenChange = vi.fn()
      const { unmount } = render(
        <DropdownMenu
          trigger={<span>Open Menu</span>}
          items={createItems()}
          onOpenChange={onOpenChange}
        />
      )
      onOpenChange.mockClear()

      unmount()

      expect(onOpenChange).not.toHaveBeenCalled()
    })
  })
})
