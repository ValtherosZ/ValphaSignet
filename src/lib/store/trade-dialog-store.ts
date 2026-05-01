let _isOpen = false
let _prefillSymbol: string | null = null
const _listeners = new Set<() => void>()

function emit() {
  for (const l of Array.from(_listeners)) l()
}

export function openTradeDialog(symbol?: string) {
  _isOpen = true
  _prefillSymbol = symbol || null
  emit()
}

export function closeTradeDialog() {
  _isOpen = false
  _prefillSymbol = null
  emit()
}

export function getPrefillSymbol() {
  return _prefillSymbol
}

export function consumePrefillSymbol() {
  const s = _prefillSymbol
  _prefillSymbol = null
  return s
}

export function subscribe(cb: () => void) {
  _listeners.add(cb)
  return () => { _listeners.delete(cb) }
}

export function getSnapshot() {
  return _isOpen
}

export function getServerSnapshot() {
  return false
}
