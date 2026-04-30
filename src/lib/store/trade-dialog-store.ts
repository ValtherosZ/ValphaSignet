let _isOpen = false
const _listeners = new Set<() => void>()

function emit() {
  for (const l of Array.from(_listeners)) l()
}

export function openTradeDialog() {
  _isOpen = true
  emit()
}

export function closeTradeDialog() {
  _isOpen = false
  emit()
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
