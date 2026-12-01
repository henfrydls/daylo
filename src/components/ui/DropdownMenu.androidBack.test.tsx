import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { DropdownMenu as DropdownMenuType } from './DropdownMenu'

/**
 * Android's back button with the menu open (#204). It left Daylo, because the menu never
 * told the back stack it was there, so nobody was listening and Android did its default.
 * It now closes the menu, the way Escape does, and only the menu.
 *
 * Driven the way the plugin drives it: Tauri's `addPluginListener` is replaced, and a press
 * is a call to whatever was handed to it last. A fresh copy of the stack for each test, as
 * lib/androidBack.test.ts does, so one test's open menu is not still open in the next.
 */

const unregister = vi.fn()
const addPluginListener = vi.fn()

vi.mock('@tauri-apps/api/core', () => ({
  isTauri: () => true,
  addPluginListener: (plugin: string, event: string, cb: () => void) =>
    addPluginListener(plugin, event, cb),
}))

let DropdownMenu: typeof DropdownMenuType
let onAndroidBack: (close: () => void) => () => void

const userAgent = Object.getOwnPropertyDescriptor(window.navigator, 'userAgent')

beforeEach(async () => {
  Object.defineProperty(window.navigator, 'userAgent', {
    value:
      'Mozilla/5.0 (Linux; Android 16; SM-S926B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140 Mobile Safari/537.36',
    configurable: true,
  })
  unregister.mockReset()
  addPluginListener.mockReset().mockResolvedValue({ unregister })
  vi.resetModules()
  ;({ DropdownMenu } = await import('./DropdownMenu'))
  ;({ onAndroidBack } = await import('../../lib/androidBack'))
})

afterEach(() => {
  if (userAgent) Object.defineProperty(window.navigator, 'userAgent', userAgent)
  else Reflect.deleteProperty(window.navigator, 'userAgent')
})

/** Lets the registration with the plugin, which is a promise, finish. */
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })

/** The back button: whatever the plugin was last handed. */
const back = () =>
  act(() => {
    const calls = addPluginListener.mock.calls
    calls[calls.length - 1][2]()
  })

const reminder = vi.fn()
const settings = vi.fn()

const show = () =>
  render(
    <DropdownMenu
      trigger={<span>More options</span>}
      items={[
        { label: 'Daily reminder', onClick: reminder },
        { label: 'Settings', onClick: settings },
      ]}
    />
  )

const trigger = () => screen.getByRole('button', { name: 'More options' })

describe('Android back with the menu open', () => {
  it('closes the menu', async () => {
    const user = userEvent.setup()
    show()
    await user.click(trigger())
    await settle()
    expect(trigger()).toHaveAttribute('aria-expanded', 'true')

    back()

    expect(trigger()).toHaveAttribute('aria-expanded', 'false')
    expect(reminder).not.toHaveBeenCalled()
    expect(settings).not.toHaveBeenCalled()
  })

  // Back on the main screen has to go on closing Daylo, which it does only while nobody is
  // listening. A menu that kept its place on the stack once closed would leave the app
  // unable to be closed at all.
  it('lets go once the menu has closed, so the next back leaves Daylo as before', async () => {
    const user = userEvent.setup()
    show()
    await user.click(trigger())
    await settle()

    back()
    await settle()

    expect(unregister).toHaveBeenCalledOnce()
  })

  it.each([
    ['Escape', async (user: ReturnType<typeof userEvent.setup>) => user.keyboard('{Escape}')],
    [
      'an entry',
      async (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByText('Settings')),
    ],
    [
      'the trigger again',
      async (user: ReturnType<typeof userEvent.setup>) => user.click(trigger()),
    ],
  ])('lets go when it is closed by %s', async (_, close) => {
    const user = userEvent.setup()
    show()
    await user.click(trigger())
    await settle()

    await close(user)
    await settle()

    expect(trigger()).toHaveAttribute('aria-expanded', 'false')
    expect(unregister).toHaveBeenCalledOnce()
  })

  it('takes nothing from the back button while it is closed', async () => {
    show()
    await settle()

    expect(addPluginListener).not.toHaveBeenCalled()
  })

  // The menu opened over something that already answers back: one press, one thing.
  it('closes only the menu when something under it also answers back', async () => {
    const user = userEvent.setup()
    const under = vi.fn()
    const stopUnder = onAndroidBack(under)
    show()
    await user.click(trigger())
    await settle()

    back()

    expect(trigger()).toHaveAttribute('aria-expanded', 'false')
    expect(under).not.toHaveBeenCalled()

    back()
    expect(under).toHaveBeenCalledOnce()
    stopUnder()
  })
})
