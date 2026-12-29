import { expect, THIS_VERSION, type Page } from './test'

/**
 * What e2e/large-text.spec.ts runs and measures: the text zoom of an Android WebView as
 * near as Chromium gets to it, the Android app as far as the page can tell, the way to each
 * screen, and what on a screen would read as broken.
 */

/**
 * The phone's text size, as Android's WebView applies it, and as MainActivity hands it to
 * the page.
 *
 * The WebView's text zoom makes every computed font size bigger and nothing else, and that
 * includes what is measured in em: 1em is the size before the zoom. Measured on the
 * emulator's WebView 113 and 124, opened with text at 200% and changed to it while open:
 * `font-size` computes to 32px where 16px was declared, and a box 1em wide is 16px. A
 * container query in em (`@max-[10em]`) is read at the size before the zoom too, and
 * rem does not move. So a circle of `max(1.5rem, 1.45em + 4px)` stayed 24px around digits
 * of 24px on a Galaxy S24+. Desktop Chromium has no such zoom, so it is made here:
 *
 * - Every font size in the style sheets is multiplied where it is declared, by
 *   `--webview-zoom` on the root, and the body's too, which everything without a size of its
 *   own inherits. One relative to its parent (em, %) is left alone, as the parent's already
 *   is. The root's stays: it is what rem means.
 * - Every other length in em is divided by the same number, so it comes out as it would
 *   before the zoom. In a custom property too, which is where Tailwind keeps its letter
 *   spacing.
 * - A container query in em is written again with its lengths divided by the number, each
 *   time the number changes: a condition cannot hold a var().
 *
 * MainActivity gives the page a way out, as `DayloTextZoom`: `takeOver()` sets the WebView's
 * text zoom to 100% and answers the system's text size, which the page then applies
 * itself, and from then on a change of text size arrives as a `daylo-text-zoom` event, with
 * `scale()` to read it. The same is done here: taking over puts the zoom above back to 1.
 * A page that never takes over keeps the WebView's zoom, as on the phone.
 *
 * The sheets are rewritten as they arrive: the dev server adds them to the page as style
 * elements after the first script runs, so a MutationObserver catches each one, and a sheet
 * is never rewritten twice. `zoomText` changes the size on a page already open, as a phone
 * does when its text size changes.
 */
export function emulateTextZoom(scale: number) {
  const done = new WeakSet<CSSStyleSheet>()
  const fixedSize = /^(?!.*\d(em|%))(?!(inherit|initial|unset|revert|smaller|larger)$)./
  const emLength = /(-?(?:\d+\.?\d*|\.\d+))em\b/g
  let webviewZoom = scale
  let system = scale
  let takenOver = false

  // Container queries in em, each with its condition as the style sheet wrote it.
  const queries: { rule: CSSRule; prelude: string; body: string }[] = []
  const divided = (prelude: string) =>
    prelude.replace(emLength, (_, n) => `${Number(n) / webviewZoom}em`)
  const requery = () => {
    for (const q of queries) {
      const parent = (q.rule.parentRule ?? q.rule.parentStyleSheet) as
        | CSSStyleSheet
        | CSSGroupingRule
        | null
      if (parent === null) continue
      const at = [...parent.cssRules].indexOf(q.rule)
      if (at < 0) continue
      parent.deleteRule(at)
      parent.insertRule(`${divided(q.prelude)}${q.body}`, at)
      q.rule = parent.cssRules[at]
    }
  }

  const rewrite = (rules: CSSRuleList) => {
    for (const rule of [...rules]) {
      // A style rule, or the declarations Tailwind nests in one under a media or container
      // query (`sm:text-sm`, `@max-[10em]:text-[10px]`), which are not style rules.
      if ('style' in rule) {
        const style = (rule as CSSStyleRule).style
        const selector = (rule as CSSStyleRule).selectorText ?? ''
        const root = /(^|,)\s*(html|:root)\s*(,|$)/.test(selector)
        for (let i = 0; i < style.length; i++) {
          const name = style[i]
          const value = style.getPropertyValue(name).trim()
          const priority = style.getPropertyPriority(name)
          if (name === 'font-size') {
            if (!root && fixedSize.test(value)) {
              style.setProperty(name, `calc(${value} * var(--webview-zoom))`, priority)
            }
          } else if (emLength.test(value)) {
            emLength.lastIndex = 0
            style.setProperty(
              name,
              value.replace(emLength, (m) => `calc(${m} / var(--webview-zoom))`),
              priority
            )
          }
          emLength.lastIndex = 0
        }
      }
      if ('cssRules' in rule) rewrite((rule as CSSGroupingRule).cssRules)
      if (rule.constructor.name === 'CSSContainerRule') {
        const text = rule.cssText
        const open = text.indexOf('{')
        const prelude = text.slice(0, open)
        if (/\dem\b/.test(prelude)) queries.push({ rule, prelude, body: text.slice(open) })
      }
    }
  }

  const sweep = () => {
    let found = false
    for (const sheet of [...document.styleSheets]) {
      if (done.has(sheet)) continue
      try {
        rewrite(sheet.cssRules)
        done.add(sheet)
        found = true
      } catch {
        // A sheet from somewhere else cannot be read. Daylo has none.
      }
    }
    if (found) requery()
  }

  const setWebViewZoom = (to: number) => {
    webviewZoom = to
    document.documentElement?.style.setProperty('--webview-zoom', String(to))
    requery()
  }

  // What has no font size of its own inherits the body's, which inherits the root's. The
  // zoom is set here and not on the root element, which does not exist yet when this runs.
  const body = document.createElement('style')
  body.textContent = `:root { --webview-zoom: ${scale}; } body { font-size: calc(1rem * var(--webview-zoom)); }`
  new MutationObserver(() => {
    if (!body.isConnected && document.head) document.head.prepend(body)
    if (
      document.documentElement &&
      !document.documentElement.style.getPropertyValue('--webview-zoom')
    ) {
      document.documentElement.style.setProperty('--webview-zoom', String(webviewZoom))
    }
    sweep()
  }).observe(document, { childList: true, subtree: true, characterData: true })
  document.addEventListener('DOMContentLoaded', sweep)

  // MainActivity's side of it.
  Object.assign(window, {
    DayloTextZoom: {
      takeOver() {
        takenOver = true
        setWebViewZoom(1)
        return system
      },
      scale: () => system,
    },
    // What onConfigurationChanged does with a new text size.
    __systemTextSize(to: number) {
      system = to
      if (takenOver) window.dispatchEvent(new Event('daylo-text-zoom'))
      else setWebViewZoom(to)
    },
  })
}

/**
 * The phone draws Daylo in Roboto. Liberation Sans has the widths of Arial, which are close
 * to Roboto's, and it is on this machine and on CI, where Playwright's own dependencies
 * bring it, so a run measures the same here as there.
 */
export const FONT = "body{font-family:'Liberation Sans',sans-serif}"

export const TODAY = '2026-09-22T10:00:00'

export interface Seed {
  /** Whether the one-time offer of a daily reminder is still owed. */
  reminderOwed?: boolean
  /** Whether the daily reminder is on, which shows its time in Settings. */
  reminderOn?: boolean
  /** The version that ran last: an older one makes this launch show "What's new". */
  lastVersionRan?: string
  /** The newest version published, as the Android app hears it. */
  latest?: string
  /** Whether this copy can send the check-in, which makes "Send feedback" ask the question. */
  checkin?: boolean
  /** Days in a row up to yesterday, for a run longer than the three the data has. */
  run?: number
  /**
   * Whether the answer about the newest version waits until the test calls
   * `window.answerLatest()`, as it can on a phone, where it comes after the header is drawn.
   */
  holdLatest?: boolean
}

/**
 * The Android app as far as the page can tell: a Tauri bridge that answers every native
 * call here, with reminders on offer and the loose APK's way of hearing of a new version,
 * and five habits with three weeks of days, one of them with a long name.
 */
export async function asTheAndroidApp(page: Page, seed: Seed) {
  await page.route(/checkin\.henfrydls\.com/, (route) => route.abort())
  await page.addInitScript(
    ([version, latest, checkin, holdLatest]) => {
      let answerLatest = () => {}
      const latestAnswered = new Promise<void>((done) => (answerLatest = done))
      Object.assign(window, { answerLatest })
      let next = 1
      Object.assign(window, {
        isTauri: true,
        __TAURI_INTERNALS__: {
          metadata: {
            currentWindow: { label: 'main' },
            currentWebview: { windowLabel: 'main', label: 'main' },
          },
          transformCallback(callback: unknown) {
            const id = next++
            ;(window as unknown as Record<string, unknown>)[`_${id}`] = callback
            return id
          },
          unregisterCallback() {},
          invoke(command: string) {
            switch (command) {
              case 'install_format':
                return Promise.reject('not registered here')
              case 'install_source':
                return Promise.resolve('apk')
              case 'latest_version':
                return holdLatest ? latestAnswered.then(() => latest) : Promise.resolve(latest)
              case 'plugin:app|version':
                return Promise.resolve(version)
              case 'reminders_available':
              case 'plugin:notification|is_permission_granted':
                return Promise.resolve(true)
              case 'checkin_fields':
                return Promise.resolve(checkin ? { version, os: 'android', source: 'apk' } : null)
              case 'exact_alarms':
                return Promise.resolve({ requested: false, allowed: false, sdk: 34 })
              default:
                return Promise.resolve(null)
            }
          },
        },
      })
      Object.defineProperty(window, 'Notification', {
        configurable: true,
        value: { permission: 'granted' },
      })
    },
    [THIS_VERSION, seed.latest ?? THIS_VERSION, seed.checkin ?? false, !!seed.holdLatest] as const
  )
  await page.addInitScript(
    ([today, s]) => {
      if (sessionStorage.getItem('seeded')) return
      sessionStorage.setItem('seeded', '1')
      const day = (back: number) => {
        const d = new Date(today)
        d.setDate(d.getDate() - back)
        const pad = (n: number) => String(n).padStart(2, '0')
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
      }
      const names = [
        'Read',
        'Walk the dog around the park before work',
        'Exercise',
        'Water',
        'Journal',
      ]
      const colors = ['#10B981', '#F59E0B', '#8B5CF6', '#3B82F6', '#EC4899']
      const activities = names.map((name, i) => ({
        id: `a${i}`,
        name,
        color: colors[i],
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      }))
      // Yesterday and the two days before, with everything; scattered days before that.
      const logs = []
      const run = s.run ?? 3
      for (let back = 1; back <= Math.max(21, run); back++) {
        const scattered = back % 3 === 0 ? 2 : back % 5 === 0 ? 1 : 0
        const many = back <= 3 ? 5 : back <= run ? Math.max(1, scattered) : scattered
        for (let i = 0; i < many; i++) {
          logs.push({
            id: `l${back}-${i}`,
            activityId: `a${i}`,
            date: day(back),
            completed: true,
            createdAt: '2026-01-01T00:00:00.000Z',
          })
        }
      }
      const state: Record<string, unknown> = {
        activities,
        logs,
        firstOpenedAt: day(60),
        reminderOffered: !s.reminderOwed,
        reminderEnabled: !!s.reminderOn,
        reminderHour: 21,
        reminderMinute: 0,
        feedbackInviteSeen: true,
        checkinEnabled: false,
      }
      if (s.lastVersionRan !== undefined) state.lastVersionRan = s.lastVersionRan
      localStorage.setItem('simple-calendar-storage', JSON.stringify({ state, version: 0 }))
    },
    [TODAY, seed] as const
  )
}

/** Every animation over, and the fonts in: what is measured is where things land. */
export async function settle(page: Page) {
  await page.evaluate(() => document.fonts.ready)
  // Two frames first: a dialog starts to arrive a frame after it is put in the page, and
  // before that there is nothing running to wait for.
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
  )
  await page.waitForFunction(
    () =>
      document.getAnimations().every((a) => a.playState !== 'running') &&
      document.querySelector('[data-shown="false"]') === null
  )
}

/** The control in the corner of the header: on Android, the menu of three dots. */
const MENU = '[data-testid="more-options"] > button:visible'

async function fromTheMenu(page: Page, item: string) {
  await page.locator(MENU).click()
  await page.getByRole('menuitem', { name: item }).click()
}

async function settingsButton(page: Page, name: string | RegExp) {
  await fromTheMenu(page, 'Settings')
  const settings = page.getByTestId('settings')
  await expect(settings).toBeVisible()
  await settle(page)
  await settings.getByRole('button', { name }).click()
}

export interface Screen {
  name: string
  seed?: Seed
  /** From the month, as it opens, to the screen. */
  open?: (page: Page) => Promise<void>
}

export const SCREENS: Screen[] = [
  { name: 'the month' },
  {
    name: 'the year',
    open: async (page) => {
      await page.getByRole('button', { name: 'Year', exact: true }).click()
    },
  },
  {
    // What the year shows when it is set to each activity, which a person can leave it at:
    // a row of the switch and "Last 26 weeks", which ran past the card at 320px with text
    // at 200% on a Galaxy S24+.
    name: 'the year, by activity',
    open: async (page) => {
      await page.getByRole('button', { name: 'Year', exact: true }).click()
      await page.getByRole('button', { name: 'By activity' }).click()
      await expect(page.getByText('Last 26 weeks')).toBeVisible()
    },
  },
  {
    name: 'the day sheet',
    open: async (page) => {
      await page.getByTestId('log-today-bar').click()
      await expect(page.getByTestId('quicklog-modal')).toBeVisible()
    },
  },
  {
    name: 'Activities',
    open: async (page) => {
      await page.locator('[data-testid="fab-button"]:visible').click()
      await expect(page.getByTestId('bottom-sheet')).toBeVisible()
    },
  },
  {
    name: 'an activity being edited',
    open: async (page) => {
      await page.locator('[data-testid="fab-button"]:visible').click()
      await page.getByRole('button', { name: 'Edit Read' }).click()
      await expect(page.getByTestId('activity-form-modal')).toBeVisible()
    },
  },
  {
    name: 'the question before deleting',
    open: async (page) => {
      await page.locator('[data-testid="fab-button"]:visible').click()
      await page.getByRole('button', { name: 'Edit Read' }).click()
      await page.getByTestId('activity-form-delete').click()
      await expect(page.getByTestId('delete-activity-confirm')).toBeVisible()
    },
  },
  {
    name: 'the menu',
    open: async (page) => {
      await page.locator(MENU).click()
      await expect(page.getByRole('menu')).toBeVisible()
    },
  },
  {
    name: 'Settings',
    open: async (page) => {
      await fromTheMenu(page, 'Settings')
      await expect(page.getByTestId('settings')).toBeVisible()
    },
  },
  {
    name: 'Settings at the daily reminder',
    seed: { reminderOn: true },
    open: async (page) => {
      await fromTheMenu(page, 'Daily reminder')
      await expect(page.getByTestId('reminder-time')).toBeVisible()
    },
  },
  {
    name: 'the offer of a daily reminder',
    seed: { reminderOwed: true },
    // It comes after something is ticked, once the day sheet has closed.
    open: async (page) => {
      await page.getByTestId('log-today-bar').click()
      await page.getByTestId('quicklog-activity-checkbox').first().click()
      await page.getByTestId('quicklog-done-button').click()
      await expect(page.getByTestId('reminder-offer')).toBeVisible()
    },
  },
  {
    name: "What's new, in the header",
    seed: { lastVersionRan: '0.0.1' },
    open: async (page) => {
      await expect(page.locator('[data-testid="whats-new-pill"]:visible')).toBeVisible()
    },
  },
  {
    name: 'a new version, in the header',
    seed: { latest: '99.0.0' },
    open: async (page) => {
      await expect(page.locator('[data-testid="update-pill"]:visible')).toBeVisible()
    },
  },
  {
    name: "What's new, in the header, beside a run of 128 days",
    seed: { lastVersionRan: '0.0.1', run: 128 },
    open: async (page) => {
      await expect(page.locator('[data-testid="whats-new-pill"]:visible')).toBeVisible()
      await expect(page.locator('[data-testid="streak-chip"]:visible')).toHaveAccessibleName(
        /^128 days in a row/
      )
    },
  },
  {
    name: 'a new version, in the header, beside a run of 128 days',
    seed: { latest: '99.0.0', run: 128 },
    open: async (page) => {
      await expect(page.locator('[data-testid="update-pill"]:visible')).toBeVisible()
      await expect(page.locator('[data-testid="streak-chip"]:visible')).toHaveAccessibleName(
        /^128 days in a row/
      )
    },
  },
  {
    name: "What's new",
    seed: { lastVersionRan: '0.0.1' },
    open: async (page) => {
      await page.locator('[data-testid="whats-new-pill"]:visible').click()
      await expect(page.getByTestId('whats-new-sheet')).toBeVisible()
    },
  },
  {
    name: 'a new version',
    seed: { latest: '99.0.0' },
    open: async (page) => {
      await page.locator('[data-testid="update-pill"]:visible').click()
      await expect(page.getByTestId('update-sheet')).toBeVisible()
    },
  },
  {
    name: 'the run of days',
    open: async (page) => {
      await page.locator('[data-testid="streak-chip"]:visible').click()
      await expect(page.getByTestId('streak-sheet')).toBeVisible()
    },
  },
  {
    name: 'Export',
    open: async (page) => {
      await settingsButton(page, /^Export/)
      await expect(page.getByRole('dialog', { name: /Export/ })).toBeVisible()
    },
  },
  {
    name: 'Import',
    open: async (page) => {
      await settingsButton(page, /^Import/)
      await expect(page.getByRole('dialog', { name: /Import/ })).toBeVisible()
    },
  },
  {
    name: 'the question with stars',
    seed: { checkin: true },
    open: async (page) => {
      await page.locator(MENU).click()
      await page.getByRole('menuitem', { name: 'Settings' }).click()
      await settle(page)
      await page.getByTestId('settings-feedback').click()
      await expect(page.getByTestId('feedback-rating')).toBeVisible()
    },
  },
]

/**
 * Text that is cut on purpose, by its design, and only that. Each one is a name somebody
 * typed, which can be any length: its row gives it what there is and ends it with an
 * ellipsis or after a second line, and the whole name is a press away.
 */
export const MEANT_TO_CUT = [
  // An activity's name in the list: one line with an ellipsis, or two lines on a phone.
  '[data-testid="activity-item"] span[title]',
  // The drawn month of What's new: a strip of eight columns of which seven are seen, the
  // eighth waiting on the right to slide in. Hidden there on purpose.
  '[data-testid="mini-month"]',
]

/** A day's number in the month, in its circle, in its day. */
export const DAY_NUMBER =
  '[data-testid="calendar-card"] button[aria-label^="20"] > span:first-child'

/** Everything on the top layer of the screen that would read as broken, in words. */
export const whatIsBroken = (page: Page) =>
  page.evaluate(
    ([meantToCut, DAY_NUMBER]) => {
      const problems: string[] = []
      const width = document.documentElement.clientWidth
      const name = (e: Element) => {
        const id = e.getAttribute('data-testid')
        const label = e.getAttribute('aria-label')
        const text = (e.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40)
        return `<${e.tagName.toLowerCase()}${id ? ` ${id}` : ''}>${label ? ` "${label}"` : text ? ` "${text}"` : ''}`
      }
      const px = (n: number) => Math.round(n * 10) / 10

      if (document.documentElement.scrollWidth > width) {
        problems.push(
          `the page scrolls sideways: ${document.documentElement.scrollWidth}px in ${width}px`
        )
      }

      // What is shown: not out of reach and out of sight (the view beside the one on screen,
      // which a swipe brings), not the one-pixel boxes only screen readers read.
      const shown = (e: Element): boolean => {
        if (e.closest('[inert]')) return false
        if (e.getClientRects().length === 0) return false
        const style = getComputedStyle(e)
        if (style.visibility === 'hidden' || Number(style.opacity) === 0) return false
        for (let at: Element | null = e; at; at = at.parentElement) {
          const box = at.getBoundingClientRect()
          if (box.width <= 1 || box.height <= 1) return false
          if (Number(getComputedStyle(at).opacity) === 0) return false
        }
        return true
      }

      // The top layer: the last dialog in the page if one is open, else the page. What is
      // under a dialog is covered by it, and has its own screen in this matrix.
      const dialogs = [
        ...document.querySelectorAll('[role="dialog"], [role="alertdialog"], [role="menu"]'),
      ].filter(shown)
      const onTop = dialogs.filter((d) => {
        const r = d.getBoundingClientRect()
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
        return hit !== null && d.contains(hit)
      })
      const layer = onTop.at(-1) ?? dialogs.at(-1) ?? document.body
      const all = [...layer.querySelectorAll('*')].filter(shown)

      const insideAScroller = (e: Element) => {
        for (let at = e.parentElement; at && at !== document.body; at = at.parentElement) {
          const x = getComputedStyle(at).overflowX
          if ((x === 'auto' || x === 'scroll') && at.scrollWidth > at.clientWidth) return true
        }
        return false
      }

      // Past the edge of the screen, partly: one wholly off it is somewhere else on purpose.
      const reported = new Set<Element>()
      for (const e of all) {
        const box = e.getBoundingClientRect()
        const partly = box.right > 0 && box.left < width
        if (!partly || (box.left >= -1 && box.right <= width + 1)) continue
        if (insideAScroller(e)) continue
        // Hidden on purpose by a box that clips it, as the drawn month's waiting column.
        if (e.closest(meantToCut.join(','))) continue
        if (e.parentElement && reported.has(e.parentElement)) {
          reported.add(e)
          continue
        }
        reported.add(e)
        problems.push(
          `${name(e)} reaches past the edge: ${px(box.left)} to ${px(box.right)} in ${width}px`
        )
      }

      // Text cut by a box that hides what overflows it: each run of text against every box
      // around it that clips, on the side it clips. Measured on the text itself and not by
      // the box's scroll size, which counts what is hidden on purpose, as the view beside.
      const clips = (v: string) => v === 'hidden' || v === 'clip'
      const scrolls = (v: string) => v === 'auto' || v === 'scroll'
      for (const e of all) {
        if (e.closest(meantToCut.join(','))) continue
        for (const node of e.childNodes) {
          if (node.nodeType !== Node.TEXT_NODE || !(node.textContent ?? '').trim()) continue
          const range = document.createRange()
          range.selectNodeContents(node)
          const text = range.getBoundingClientRect()
          for (let at: Element | null = e; at && at !== document.body; at = at.parentElement) {
            const style = getComputedStyle(at)
            // Beyond a box that scrolls, text is a scroll away and not cut. A box that
            // scrolls sideways has a check of its own.
            if (scrolls(style.overflowX) || scrolls(style.overflowY)) break
            const sideways = clips(style.overflowX)
            const below = clips(style.overflowY)
            if (!sideways && !below) continue
            const box = at.getBoundingClientRect()
            const left = box.left + at.clientLeft
            const top = box.top + at.clientTop
            const cutSideways =
              sideways && (text.left < left - 1 || text.right > left + at.clientWidth + 1)
            const cutBelow =
              below && (text.top < top - 1 || text.bottom > top + at.clientHeight + 1)
            if (cutSideways || cutBelow) {
              problems.push(
                `${name(e)}: its text is cut ${cutSideways ? 'at the side' : 'below'} by ${at === e ? 'its own box' : name(at)}`
              )
              break
            }
          }
        }
      }

      // A box that scrolls sideways when nothing in it is meant to: a dialog's body whose
      // words no longer fit across it.
      for (const e of all) {
        if (scrolls(getComputedStyle(e).overflowX) && e.scrollWidth > e.clientWidth + 1) {
          problems.push(`${name(e)} scrolls sideways: ${e.scrollWidth}px in ${e.clientWidth}px`)
        }
      }

      // Text out of its own box, sideways: a word wider than the button or the circle it is
      // written in.
      for (const e of all) {
        if (e.closest(meantToCut.join(','))) continue
        // A day's number has its own check, below.
        if (e.matches(DAY_NUMBER)) continue
        const box = e.getBoundingClientRect()
        for (const node of e.childNodes) {
          if (node.nodeType !== Node.TEXT_NODE || !(node.textContent ?? '').trim()) continue
          const range = document.createRange()
          range.selectNodeContents(node)
          const text = range.getBoundingClientRect()
          if (text.left < box.left - 1 || text.right > box.right + 1) {
            problems.push(
              `${name(e)}: its text is ${px(text.width)}px wide in a box of ${px(box.width)}px`
            )
          }
        }
      }

      // A day's number in the month: inside its circle, and the circle inside its day.
      // Inside the circle means inside the round line, not the square box around it: the
      // digits are taken as wide as their text and as tall as a digit is (0.75 of the font
      // size, which is more than Roboto's or Arial's), and each corner of that has to be
      // within the ring's inner edge. A circle that has grown into a pill is measured as a
      // pill.
      const outOfCircle: string[] = []
      const outOfDay: string[] = []
      for (const circle of document.querySelectorAll<HTMLElement>(DAY_NUMBER)) {
        if (!all.includes(circle)) continue
        const day = circle.parentElement!
        const range = document.createRange()
        range.selectNodeContents(circle)
        const text = range.getBoundingClientRect()
        const ring = circle.getBoundingClientRect()
        const cell = day.getBoundingClientRect()
        const label = day.getAttribute('aria-label')!.slice(0, 10)
        const style = getComputedStyle(circle)
        const edge = parseFloat(style.borderTopWidth) || 0
        const radius = Math.min(ring.width, ring.height) / 2 - edge
        const straight = Math.max(0, ring.width - ring.height) / 2
        const dx = Math.max(
          0,
          Math.max(
            ring.left + ring.width / 2 - text.left,
            text.right - ring.left - ring.width / 2
          ) - straight
        )
        const dy = (parseFloat(style.fontSize) * 0.75) / 2
        if (Math.hypot(dx, dy) > radius + 0.5) {
          outOfCircle.push(
            `${label} (${px(text.width)}px of digits in ${px(ring.width)}x${px(ring.height)})`
          )
        }
        if (ring.left < cell.left - 0.5 || ring.right > cell.right + 0.5) outOfDay.push(label)
      }
      if (outOfCircle.length > 0) {
        problems.push(`days whose number is out of its circle: ${outOfCircle.join(', ')}`)
      }
      if (outOfDay.length > 0) {
        problems.push(`days whose circle is wider than the day: ${outOfDay.join(', ')}`)
      }

      // Two items of one row whose words touch, as one: "Jun" and "each block is one
      // week" under a week strip read "Juneach" at 320px with text at 200%. Each item's
      // text is taken line by line, and a line of one that ends less than 2px before a line
      // of the next on the same height is reported.
      // Only text that is shown: the header's run and its pills keep invisible copies of
      // themselves to measure by.
      const textLines = (e: Element) => {
        const rects: DOMRect[] = []
        const walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT)
        for (let node = walk.nextNode(); node; node = walk.nextNode()) {
          if (!(node.textContent ?? '').trim() || !all.includes(node.parentElement!)) continue
          const range = document.createRange()
          range.selectNodeContents(node)
          rects.push(...[...range.getClientRects()].filter((r) => r.width > 0))
        }
        return rects
      }
      for (const row of all) {
        if (!getComputedStyle(row).display.includes('flex')) continue
        const items = [...row.children].filter(
          (c) => all.includes(c) && (c.textContent ?? '').trim()
        )
        for (let i = 0; i + 1 < items.length; i++) {
          const touch = textLines(items[i]).some((a) =>
            textLines(items[i + 1]).some(
              (b) =>
                Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1 &&
                b.left - a.right < 2 &&
                b.right > a.right
            )
          )
          if (touch) problems.push(`${name(items[i])} and ${name(items[i + 1])}: their words touch`)
        }
      }

      // A label broken into lines, each centered, under or beside text that starts at the
      // left: the lines start at different places and read as two things. The month's
      // title did this.
      const lines = (node: Node) => {
        const range = document.createRange()
        range.selectNodeContents(node)
        return new Set([...range.getClientRects()].map((r) => Math.round(r.bottom))).size
      }
      for (const e of all) {
        if (!e.matches('button, a[href], h1, h2, h3')) continue
        if (!getComputedStyle(e).textAlign.includes('center')) continue
        const parent = e.parentElement
        if (parent === null) continue
        const around = getComputedStyle(parent)
        // A button in a row of buttons is centered among them, and so are its lines.
        const flex = around.display.includes('flex') || around.display.includes('grid')
        const startsLeft = flex
          ? around.flexDirection.startsWith('column') &&
            ['start', 'flex-start', 'self-start'].includes(around.alignItems)
          : ['left', 'start'].includes(around.textAlign)
        if (!startsLeft) continue
        for (const node of e.childNodes) {
          if (node.nodeType !== Node.TEXT_NODE || !(node.textContent ?? '').trim()) continue
          const count = lines(node)
          if (count > 1) problems.push(`${name(e)} breaks into ${count} centered lines`)
        }
      }

      // The month's title on one line wherever one line fits beside the arrows.
      const title = document.querySelector<HTMLElement>('[data-testid="month-title-button"]')
      if (title !== null && all.includes(title) && lines(title) > 1) {
        const nav = title.closest('[data-testid="month-nav"]')!
        const arrows = nav.lastElementChild!.getBoundingClientRect().width
        const room =
          nav.getBoundingClientRect().width -
          arrows -
          (parseFloat(getComputedStyle(nav).columnGap) || 0)
        const was = title.style.whiteSpace
        title.style.whiteSpace = 'nowrap'
        const oneLine = title.getBoundingClientRect().width
        title.style.whiteSpace = was
        if (oneLine <= room) {
          problems.push(
            `the month's title breaks into lines, though one line of ${px(oneLine)}px fits in ${px(room)}px`
          )
        }
      }

      // Where a box can be seen: its own box less what every box around it that hides or
      // scrolls its overflow leaves out. A row scrolled under a dialog's buttons is not on
      // top of them.
      const seen = (e: Element, own: DOMRect = e.getBoundingClientRect()) => {
        let { left, top, right, bottom } = own
        for (let at = e.parentElement; at && at !== document.body; at = at.parentElement) {
          const style = getComputedStyle(at)
          const box = at.getBoundingClientRect()
          if (style.overflowX !== 'visible') {
            left = Math.max(left, box.left + at.clientLeft)
            right = Math.min(right, box.left + at.clientLeft + at.clientWidth)
          }
          if (style.overflowY !== 'visible') {
            top = Math.max(top, box.top + at.clientTop)
            bottom = Math.min(bottom, box.top + at.clientTop + at.clientHeight)
          }
        }
        return { left, top, right, bottom }
      }
      type Box = { left: number; top: number; right: number; bottom: number }
      const overlap = (p: Box, q: Box) =>
        Math.min(p.right, q.right) - Math.max(p.left, q.left) > 1 &&
        Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 1

      // Two controls on top of each other. One inside another is one control.
      const controls = all.filter((e) =>
        e.matches(
          'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"], [role="switch"], [role="radio"], [role="tab"], [role="menuitem"], [role="slider"]'
        )
      )
      for (let i = 0; i < controls.length; i++) {
        for (let j = i + 1; j < controls.length; j++) {
          const a = controls[i]
          const b = controls[j]
          if (a.contains(b) || b.contains(a)) continue
          if (overlap(seen(a), seen(b))) problems.push(`${name(a)} and ${name(b)} overlap`)
        }
      }

      // Text under a control it is not part of: words that ran into a button beside them.
      for (const e of all) {
        for (const node of e.childNodes) {
          if (node.nodeType !== Node.TEXT_NODE || !(node.textContent ?? '').trim()) continue
          const range = document.createRange()
          range.selectNodeContents(node)
          for (const line of range.getClientRects()) {
            const words = seen(e, line)
            const over = controls.find((c) => !c.contains(e) && overlap(words, seen(c)))
            if (over !== undefined) {
              problems.push(`${name(e)}: its text runs under ${name(over)}`)
              break
            }
          }
        }
      }

      return problems
    },
    [MEANT_TO_CUT, DAY_NUMBER] as const
  )

/** The phone: Android's WebView, with a finger. */
export const PHONE = {
  isMobile: true,
  hasTouch: true,
  userAgent:
    'Mozilla/5.0 (Linux; Android 14; SM-S926B; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36',
}

/** Daylo opened on today, with text at `scale`, and taken to `screen`. */
/** The phone's text size changed to `scale`, on the page as it is, and everything settled. */
export async function zoomText(page: Page, scale: number) {
  await page.evaluate(
    (to) => (window as unknown as { __systemTextSize(to: number): void }).__systemTextSize(to),
    scale
  )
  await settle(page)
  // The text is at that size, whoever applies it: the WebView, or the page once it has
  // taken over. A page that took over and did not multiply its sizes would draw text at
  // 100% and pass every check below without having been tested at all.
  expect(
    await page.evaluate(() => parseFloat(getComputedStyle(document.body).fontSize)),
    `the body's text at ${scale * 100}%`
  ).toBeCloseTo(16 * scale, 1)
}

export async function openAt(page: Page, screen: Screen, scale: number) {
  await page.clock.install({ time: new Date(TODAY) })
  await page.addInitScript(emulateTextZoom, scale)
  await asTheAndroidApp(page, screen.seed ?? {})
  await page.goto('/')
  await page.addStyleTag({ content: FONT })
  // A font that is not there falls back without a word, and every width changes with it.
  expect(
    await page.evaluate(() => {
      const ctx = document.createElement('canvas').getContext('2d')!
      const wide = (font: string) => {
        ctx.font = font
        return ctx.measureText('September 2026').width
      }
      return wide('16px "Liberation Sans", monospace') !== wide('16px monospace')
    }),
    'Liberation Sans is installed'
  ).toBe(true)
  await expect(page.getByTestId('calendar-card')).toBeVisible()
  await settle(page)
  if (screen.open) {
    await screen.open(page)
    await settle(page)
  }
}
