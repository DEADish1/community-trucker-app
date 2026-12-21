import * as Speech from 'expo-speech';

let lastSpokenText = '';
let lastSpokenAt = 0;

/**
 * Speaks an in-cab navigation or safety alert with deduplication cooldown.
 */
export function speakAlert(message: string, enabled: boolean): void {
  if (!enabled || !message.trim()) return;
  const now = Date.now();
  if (message === lastSpokenText && now - lastSpokenAt < 30_000) {
    return;
  }
  lastSpokenText = message;
  lastSpokenAt = now;
  try {
    Speech.stop();
    Speech.speak(message, {
      language: 'en-US',
      rate: 0.95,
      pitch: 1.0,
    });
  } catch {
    // Ignore speech errors in headless/test environments
  }
}
