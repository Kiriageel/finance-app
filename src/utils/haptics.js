// Feedback aptico (vibrazione tattile nativa per dispositivi mobile)
export function triggerHaptic(type = 'light') {
  if (typeof navigator === 'undefined' || !navigator.vibrate) return;
  try {
    if (type === 'light') {
      navigator.vibrate(12);
    } else if (type === 'medium') {
      navigator.vibrate(25);
    } else if (type === 'success') {
      navigator.vibrate([15, 60, 20]);
    } else if (type === 'error') {
      navigator.vibrate([40, 50, 40]);
    }
  } catch {
    // Non supportato o silenziato dall'utente
  }
}
