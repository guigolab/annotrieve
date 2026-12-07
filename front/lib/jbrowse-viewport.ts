import { reaction } from 'mobx'
/** Chrome above track rows in the embedded LGV (ViewTitle + Paper padding/margin). */
const EMBEDDED_VIEW_CHROME_PX = 56

const MIN_TRACK_HEIGHT_PX = 48

type JBrowseViewLike = {
  tracks: Array<{
    displays: Array<{
      setHeight?: (height: number) => number
    }>
  }>
  headerHeight: number
  scaleBarHeight: number
}

/**
 * Distribute available vertical space across tracks so the embedded view
 * fills the measured container (see TrackHeightMixin.setHeight in JBrowse).
 */
export function distributeEmbeddedTrackHeights(
  view: JBrowseViewLike,
  containerHeightPx: number,
): void {
  const trackCount = view.tracks.length
  if (trackCount === 0 || containerHeightPx <= 0) return

  const chrome =
    view.headerHeight + view.scaleBarHeight + EMBEDDED_VIEW_CHROME_PX
  const available = Math.max(MIN_TRACK_HEIGHT_PX * trackCount, containerHeightPx - chrome)
  const perTrack = Math.max(
    MIN_TRACK_HEIGHT_PX,
    Math.floor(available / trackCount),
  )

  for (const track of view.tracks) {
    const display = track.displays[0]
    display?.setHeight?.(perTrack)
  }
}

/**
 * JBrowse places the opening location for the view's width when it is created; the page then
 * settles (sidebar, scrollbars, data loading) and the view narrows, cutting the end of that
 * location off. Until the user touches the view (or `maxMs` passes), put the location back in
 * view whenever the width changes.
 */
export function keepLocInView(
  view: { initialized?: boolean; width: number; navToLocString: (loc: string, assemblyName?: string) => unknown },
  loc: string,
  opts: { assemblyName?: string; until?: HTMLElement | null; maxMs?: number } = {},
): () => void {
  // width throws until the view has measured itself
  const widthOf = () => {
    try {
      return view.initialized === false ? 0 : view.width
    } catch {
      return 0
    }
  }
  let last = widthOf()
  const disposeReaction = reaction(widthOf, (width) => {
    if (width > 0 && width !== last) {
      last = width
      // before init has placed the view, JBrowse does it with the new width itself
      if (view.initialized === false) return
      try {
        Promise.resolve(view.navToLocString(loc, opts.assemblyName)).catch(() => {
          // the location is no longer valid: leave the view where it is
        })
      } catch {
        // the view is gone: nothing to do
      }
    }
  })
  const events = ['pointerdown', 'wheel', 'keydown'] as const
  let done = false
  const stop = () => {
    if (done) return
    done = true
    clearTimeout(timer)
    disposeReaction()
    for (const name of events) opts.until?.removeEventListener(name, stop, true)
  }
  const timer = setTimeout(stop, opts.maxMs ?? 60_000)
  for (const name of events) opts.until?.addEventListener(name, stop, true)
  return stop
}
