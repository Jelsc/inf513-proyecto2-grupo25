let submission: Event | null = null

/* Capture the origin synchronously; api retains it per request, never by field name. */
document.addEventListener('submit', (event) => {
  if (!(event.target instanceof HTMLFormElement)) return
  submission = event
}, true)

export function getSubmittingForm() {
  return submission && submission.eventPhase !== Event.NONE && submission.target instanceof HTMLFormElement
    ? submission.target
    : null
}
