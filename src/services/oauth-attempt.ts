let pending = false
export function beginOAuthAttempt() { pending = true }
export function consumeOAuthAttemptCancellation() {
  if (!pending) return false
  pending = false
  return true
}
export function finishOAuthAttempt() { pending = false }
