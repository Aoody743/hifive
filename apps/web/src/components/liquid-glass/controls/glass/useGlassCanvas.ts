'use client'

import { useCallback, useEffect, useRef } from 'react'

import { usePreferences } from '@/lib/preferences'
import type { GlassViewHandle, GlassViewSpec, GlassViewStats } from './runtime'

/**
 * Registers a canvas with the shared glass renderer. The spec is read fresh every
 * frame, so callers keep animation state in refs and simply return a new spec.
 */
export function useGlassCanvas(spec: GlassViewSpec) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const specRef = useRef(spec)
  const { liquidGlass } = usePreferences()
  // Switches/sliders render their moving thumb into a canvas, not the masked
  // DOM layers. Keep the same springs and drag response, changing optics only.
  specRef.current = liquidGlass ? spec : {
    ...spec,
    cursorLight: false,
    draw(...args) {
      const lens = spec.draw(...args)
      // A checkbox paints both fill and checkmark below its transparent lens.
      // The switch and range controls instead need a visible, opaque thumb.
      if (!lens.frostCenter) return { ...lens, visible: false }
      return {
        ...lens, frost: 1, refract: 0, mag: 0, disp: 0,
        rim: 0, caustic: 0, inner: 0, topRefl: 0, shadowOpacity: 0,
      }
    },
  }
  const handle = useRef<GlassViewHandle | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    let disposed = false
    // The renderer loads lazily: it is the control's own chunk, fetched when one is on the page.
    import('./runtime')
      .then(({ getGlassRuntime }) => getGlassRuntime())
      .then((runtime) => runtime.createView(canvas, () => specRef.current))
      .then((view) => {
        if (disposed) view.dispose()
        else handle.current = view
      })
      .catch((error) => console.warn('Liquid glass renderer unavailable', error))
    return () => {
      disposed = true
      handle.current?.dispose()
      handle.current = null
    }
  }, [])

  // Any React render (new props, theme, size) repaints once.
  useEffect(() => {
    handle.current?.invalidate()
  })

  const invalidate = useCallback(() => handle.current?.invalidate(), [])
  /** Running totals of GPU passes for this canvas (zero until the renderer is up). */
  const stats = useCallback((): GlassViewStats => handle.current?.stats() ?? { renders: 0, ms: 0 }, [])
  return { canvasRef, invalidate, stats }
}
