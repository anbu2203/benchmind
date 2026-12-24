const causes = [
  [/Brownout detector was triggered/, 'Brownout: the supply voltage dropped. Try a better USB cable or port, and power servos and motors separately.'],
  [/Task watchdog got triggered/, 'Task watchdog: code ran too long without yielding. Add delay() or yield() inside long loops.'],
  [/Interrupt wdt timeout/, 'Interrupt watchdog: an interrupt handler or critical section took too long. Keep interrupt code short.'],
  [/Guru Meditation Error/, 'Crash (panic): often a bad pointer, an out-of-range array index or a stack overflow.']]
export const cause = line => causes.find(([r]) => r.test(line))?.[1]
export const addresses = line => /Backtrace:/.test(line) ? [...line.matchAll(/(0x[0-9a-fA-F]{8}):0x[0-9a-fA-F]{8}/g)].map(m => m[1]) : []
export const sketchLine = (out, name) => {
  for (const l of out.split('\n')) {
    const i = l.indexOf(name + ':'); if (i >= 0) { const n = parseInt(l.slice(i + name.length + 1)); if (n) return n }
  }
}
