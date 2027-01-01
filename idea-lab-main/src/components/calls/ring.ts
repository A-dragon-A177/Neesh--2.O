/** A soft two-note ring made in the browser, so there is no sound file to load. Answers a function that stops it. */
export function startRing(incoming: boolean): () => void {
  let ctx: AudioContext | null = null;
  const play = () => {
    if (incoming) navigator.vibrate?.([400, 200, 400]);
    try {
      ctx ??= new AudioContext();
      // Browsers stay silent until the person has touched the page. The screen still shows the call.
      const start = ctx.currentTime;
      (incoming ? [660, 880] : [440]).forEach((hz, i) => {
        const tone = ctx!.createOscillator();
        const volume = ctx!.createGain();
        tone.frequency.value = hz;
        const at = start + i * 0.28;
        volume.gain.setValueAtTime(0, at);
        volume.gain.linearRampToValueAtTime(incoming ? 0.18 : 0.06, at + 0.04);
        volume.gain.exponentialRampToValueAtTime(0.001, at + 0.5);
        tone.connect(volume).connect(ctx!.destination);
        tone.start(at);
        tone.stop(at + 0.55);
      });
    } catch {
      // No sound here.
    }
  };
  play();
  const timer = window.setInterval(play, incoming ? 2000 : 3000);
  return () => {
    clearInterval(timer);
    if (incoming) navigator.vibrate?.(0);
    void ctx?.close();
  };
}
