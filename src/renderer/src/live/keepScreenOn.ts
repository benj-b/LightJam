/** Keeps the screen from turning off until the returned function is called. */
export function keepScreenOn(): () => void {
  let over = false
  let lock: WakeLockSentinel | null = null
  const ask = (): void => {
    if (over || document.visibilityState !== 'visible') return
    // Refused or unavailable: the computer's own settings apply.
    navigator.wakeLock?.request('screen').then(
      (l) => {
        if (over) void l.release()
        else lock = l
      },
      () => undefined
    )
  }
  ask()
  // The lock is lost each time the window is hidden.
  document.addEventListener('visibilitychange', ask)
  return () => {
    over = true
    document.removeEventListener('visibilitychange', ask)
    void lock?.release()
  }
}
