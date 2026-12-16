import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { formatDate } from '../lib/dates'

/**
 * Durabilidad de createDeferredStorage (src/store/index.ts).
 *
 * La escritura a localStorage esta diferida para que la UI responda al instante, asi que
 * hace falta una red de seguridad que escriba SI O SI cuando la app se oculta o se cierra.
 * Sin ella se pierde el ultimo cambio, que es justo el flujo principal de la app: abrir,
 * marcar el dia, cerrar.
 *
 * Estos tests describen el comportamiento CORRECTO. Si alguno falla, alguien reintrodujo
 * el defecto: o quito el flush de cierre, o volvio a silenciar los fallos de escritura.
 */
/**
 * Mas tiempo del que da vitest por defecto, y solo aqui.
 *
 * La primera prueba de este fichero paga el primer `import('./index')` de su worker, que
 * trae el store entero y lo que el store trae. Medido: **1056 ms la primera, 1 ms las
 * cuatro siguientes** (`vi.resetModules()` no obliga a transformar otra vez, solo vacia el
 * registro). Con la maquina cargada por el resto de la tanda esos 1056 ms se han ido a
 * 5057, que es justo por encima de los 5000 por defecto, y el fichero se cayo en verde en
 * la corrida de al lado.
 *
 * El numero no describe nada que la app haga, asi que no hay nada que arreglar en el
 * codigo: es cuanto tarda esta maquina en cargar un modulo mientras hace otras cosas. Lo
 * que se arregla es el instrumento, que llamaba colgado a lo que solo iba lento.
 */
describe('createDeferredStorage: durabilidad de la escritura', { timeout: 30_000 }, () => {
  let idleCallbacks: Array<() => void>

  const ocultarPagina = () => {
    Object.defineProperty(document, 'visibilityState', {
      value: 'hidden',
      configurable: true,
    })
    document.dispatchEvent(new Event('visibilitychange'))
    window.dispatchEvent(new Event('visibilitychange'))
  }

  beforeEach(() => {
    localStorage.clear()
    idleCallbacks = []
    // requestIdleCallback que REGISTRA pero no ejecuta: simula el hilo ocupado por las
    // animaciones, o el proceso terminado antes de que el navegador quede libre.
    vi.stubGlobal('requestIdleCallback', (cb: () => void) => {
      idleCallbacks.push(cb)
      return idleCallbacks.length
    })
    vi.stubGlobal('cancelIdleCallback', () => {})
    vi.resetModules()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  const leerGuardado = () => {
    const raw = localStorage.getItem('simple-calendar-storage')
    return raw ? JSON.parse(raw).state.activities : []
  }

  it('guarda el cambio en pagehide aunque el idle callback no haya corrido', async () => {
    const { useCalendarStore } = await import('./index')
    useCalendarStore.getState().addActivity('Ejercicio', '#22c55e')

    // Todavia no se escribio: el idle callback esta pendiente a proposito.
    expect(leerGuardado()).toHaveLength(0)

    window.dispatchEvent(new Event('pagehide'))

    // La red de seguridad tuvo que escribirlo de forma sincrona.
    expect(leerGuardado()).toHaveLength(1)
    expect(leerGuardado()[0].name).toBe('Ejercicio')
  })

  it('guarda el cambio cuando la app pasa a segundo plano (visibilitychange -> hidden)', async () => {
    const { useCalendarStore } = await import('./index')
    useCalendarStore.getState().addActivity('Leer', '#3b82f6')
    expect(leerGuardado()).toHaveLength(0)

    ocultarPagina()

    expect(leerGuardado()).toHaveLength(1)
    expect(leerGuardado()[0].name).toBe('Leer')
  })

  it('registra los listeners de cierre al crear el storage', async () => {
    const eventos: string[] = []
    vi.spyOn(window, 'addEventListener').mockImplementation(((ev: string) => {
      eventos.push(ev)
    }) as typeof window.addEventListener)

    await import('./index')

    // createJSONStorage llama a getStorage() al evaluar el modulo, no en la primera
    // escritura, asi que los listeners quedan registrados con solo importar el store.
    expect(eventos).toContain('pagehide')
    expect(eventos).toContain('visibilitychange')
  })

  it('avisa por consola si localStorage falla, en vez de tragarselo', async () => {
    const { useCalendarStore } = await import('./index')
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('cuota excedida', 'QuotaExceededError')
    })

    useCalendarStore.getState().addActivity('Correr', '#ef4444')
    idleCallbacks.forEach((cb) => cb())

    expect(setItem).toHaveBeenCalled()
    expect(errorSpy).toHaveBeenCalled()
    expect(String(errorSpy.mock.calls[0][0])).toContain('localStorage')
  })

  it('conserva el cambio pendiente para reintentarlo si la escritura falla', async () => {
    const { useCalendarStore } = await import('./index')
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('cuota excedida', 'QuotaExceededError')
    })

    useCalendarStore.getState().addActivity('Estirar', '#f59e0b')
    idleCallbacks.forEach((cb) => cb())

    // Se recupera el almacenamiento (el usuario libero espacio) y se vuelve a intentar.
    setItem.mockRestore()
    window.dispatchEvent(new Event('pagehide'))

    // El dato no se habia descartado: el reintento lo salva.
    expect(leerGuardado()).toHaveLength(1)
    expect(leerGuardado()[0].name).toBe('Estirar')
  })

  /**
   * A tick is written at once (#203). It is often the only thing done in a visit: open
   * from the reminder, tick, swipe Daylo out of recents. The flush on pagehide and on
   * hide is there for that, but the WebView may be gone before either arrives, and a
   * single tap has nothing to coalesce with. Everything else still waits.
   */
  const savedLogs = () => {
    const raw = localStorage.getItem('simple-calendar-storage')
    return raw ? JSON.parse(raw).state.logs : []
  }

  it('writes a tick to the disk at once, without waiting for idle time', async () => {
    const { useCalendarStore } = await import('./index')
    useCalendarStore.getState().addActivity('Walk', '#22c55e')
    const id = useCalendarStore.getState().activities[0].id
    const today = formatDate(new Date())

    useCalendarStore.getState().toggleLog(id, today)

    // No idle callback has run and the page was not hidden.
    expect(savedLogs()).toHaveLength(1)
    expect(savedLogs()[0]).toMatchObject({ activityId: id, date: today, completed: true })
    // The habit added just before goes in the same write: it is the whole state.
    expect(leerGuardado()).toHaveLength(1)
  })

  it('writes an untick to the disk at once too', async () => {
    const { useCalendarStore } = await import('./index')
    useCalendarStore.getState().addActivity('Walk', '#22c55e')
    const id = useCalendarStore.getState().activities[0].id
    const today = formatDate(new Date())
    useCalendarStore.getState().toggleLog(id, today)
    expect(savedLogs()).toHaveLength(1)

    useCalendarStore.getState().toggleLog(id, today)

    expect(savedLogs()).toHaveLength(0)
  })

  // A day with a note is kept unticked, not removed; ticking it again is the third way
  // through toggleLog.
  it('writes a tick at once on a day kept for its note', async () => {
    const { useCalendarStore } = await import('./index')
    useCalendarStore.getState().addActivity('Walk', '#22c55e')
    const id = useCalendarStore.getState().activities[0].id
    const today = formatDate(new Date())
    useCalendarStore.getState().toggleLog(id, today)
    useCalendarStore.getState().updateLogNotes(useCalendarStore.getState().logs[0].id, 'Rain')
    useCalendarStore.getState().toggleLog(id, today)
    expect(savedLogs()[0]).toMatchObject({ completed: false, notes: 'Rain' })

    useCalendarStore.getState().toggleLog(id, today)

    expect(savedLogs()[0]).toMatchObject({ completed: true, notes: 'Rain' })
  })

  it('still waits for idle time with anything else', async () => {
    const { useCalendarStore } = await import('./index')
    useCalendarStore.getState().addActivity('Walk', '#22c55e')

    expect(leerGuardado()).toHaveLength(0)
    idleCallbacks.forEach((cb) => cb())
    expect(leerGuardado()).toHaveLength(1)
  })
})
