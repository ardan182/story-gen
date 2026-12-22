import { useEffect, useState } from 'react'

export interface CanvasConnection {
  connected: boolean
  extensionVersion: string | null
  since: number | null
  /** Whether the open Canvas app forwards character sheets to Gemini (app v6+). */
  refs: boolean | null
}

/** Live connection state of the "Mesin Video Gen" Chrome extension. */
export function useCanvasStatus(): CanvasConnection {
  const [status, setStatus] = useState<CanvasConnection>({ connected: false, extensionVersion: null, since: null, refs: null })
  useEffect(() => {
    let alive = true
    void window.api.canvas
      .status()
      .then((s) => {
        if (alive) setStatus(s)
      })
      .catch(() => {})
    const off = window.api.on.canvas((s) => setStatus(s))
    return () => {
      alive = false
      off()
    }
  }, [])
  return status
}
