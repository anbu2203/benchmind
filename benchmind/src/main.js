import './style.css'
import { cause, addresses, sketchLine } from './decode.js'
import { tempDir, join } from '@tauri-apps/api/path'
import uPlot from 'uplot'
import 'uplot/dist/uPlot.min.css'
import * as monaco from 'monaco-editor'
import Worker from 'monaco-editor/esm/vs/editor/editor.worker?worker'
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { open, ask } from '@tauri-apps/plugin-dialog'
import { sketch, hex, declared, patch } from './probe.js'
self.MonacoEnvironment = { getWorker: () => new Worker() }
const $ = id => document.getElementById(id)
monaco.editor.defineTheme('bench', { base: 'vs-dark', inherit: true, rules: [], colors: { 'editor.background': '#050505' } })
const editor = monaco.editor.create($('editor'), { language: 'cpp', theme: 'bench', automaticLayout: true })
let elf = null, rest = '', file = null, monitoring = false, dirty = false
editor.onDidChangeModelContent(() => dirty = true)
const log = t => { const l = $('log'); l.textContent = (l.textContent + t).slice(-50000); l.scrollTop = l.scrollHeight }
const run = async fn => { try { await fn() } catch (e) { log(`\n${e}\n`) } }
const ports = async () => { $('port').replaceChildren(...(await invoke('ports')).map(p => new Option(p))) }
const save = async () => { if (!file) throw 'Open a sketch first.'; await invoke('write_sketch', { path: file, text: editor.getValue() }); dirty = false }
const stop = async () => { await invoke('monitor_stop'); monitoring = false; $('monitor').textContent = 'Start monitor' }
async function cli(args) {
  const all = document.querySelectorAll('header button'); all.forEach(b => b.disabled = true); document.body.classList.add('busy')
  log(`\n> arduino-cli ${args[0]}\n`)
  try { log(await invoke('cli', { args })); log('\nDone.\n') } finally { all.forEach(b => b.disabled = false); document.body.classList.remove('busy') }
}
$('open').onclick = () => run(async () => {
  if (dirty && file) await save()
  const p = await open({ filters: [{ name: 'Arduino sketch', extensions: ['ino'] }] })
  if (!p) return
  editor.setValue(await invoke('read_sketch', { path: p })); file = p; dirty = false; document.title = 'BenchMind: ' + p
})
$('save').onclick = () => run(save)
$('refresh').onclick = () => run(ports)
const dir = () => file.replace(/[\\/][^\\/]+$/, '')
$('compile').onclick = () => run(async () => { await save(); await cli(['compile', '--fqbn', $('board').value, dir()]) })
$('upload').onclick = () => run(async () => {
  await save(); if (!$('port').value) throw 'Select a port.'
  await stop(); elf = null
  const fqbn = $('board').value, out = await join(await tempDir(), 'benchmind_build', fqbn.replaceAll(':', '_'))
  await cli(['compile', '--upload', '--build-path', out, '--fqbn', fqbn, '-p', $('port').value, dir()])
  if (fqbn.startsWith('esp32')) elf = { path: await join(out, dir().split(/[\\/]/).pop() + '.ino.elf'), chip: fqbn.split(':')[2], name: file.split(/[\\/]/).pop() }
})
$('core').onclick = () => run(async () => {
  const esp = $('board').value.startsWith('esp32')
  const extra = esp ? ['--additional-urls', 'https://espressif.github.io/arduino-esp32/package_esp32_index.json'] : []
  await cli(['core', 'update-index', ...extra])
  await cli(['core', 'install', esp ? 'esp32:esp32' : 'arduino:avr', ...extra])
})
$('monitor').onclick = () => run(async () => {
  if (monitoring) return stop()
  await invoke('monitor_start', { port: $('port').value, baud: +$('baud').value })
  monitoring = true; $('monitor').textContent = 'Stop monitor'
})
$('probe').onclick = () => run(async () => {
  const port = $('port').value, fqbn = $('board').value
  if (!port) throw 'Select a port.'
  if (!await ask('Probe Mode replaces the program on the board with an I2C scanner. The board program cannot be read back. Continue?', { title: 'Probe Mode', kind: 'warning' })) return
  let off
  try {
    await stop()
    const path = await invoke('write_probe', { code: sketch })
    await cli(['compile', '--upload', '--fqbn', fqbn, '-p', port, path])
    let text = '', done
    const found = new Promise((ok, fail) => { done = ok; setTimeout(() => fail('No probe reply. Check the port and board.'), 15000) })
    off = await listen('serial', e => {
      text += e.payload
      const hit = text.match(/\{"t":"i2c"[^\n]*\]\}/)
      if (hit) done(JSON.parse(hit[0]))
    })
    await invoke('monitor_start', { port, baud: 115200 })
    const r = await found
    await stop()
    const code = editor.getValue(), want = declared(code)
    const missing = want.filter(a => !r.addrs.includes(a)), extra = r.addrs.filter(a => !want.includes(a))
    log(`\nHardware report (SDA ${r.sda}, SCL ${r.scl})\nDetected: ${r.addrs.map(hex).join(', ') || 'none. Check wiring, power and pull-ups.'}\nIn your code: ${want.map(hex).join(', ') || 'none found'}\n`)
    if (file && missing.length === 1 && extra.length === 1 &&
        await ask(`Change ${hex(missing[0])} to ${hex(extra[0])} in your sketch?`, { title: 'Apply fix' })) {
      editor.setValue(patch(code, missing[0], extra[0])); await save()
    }
    if (file) log('Press Upload to put your sketch back on the board.\n')
  } finally { off?.(); await stop() }
})
$('clear').onclick = () => { $('log').textContent = ''; xs.length = ys.length = 0; plot.setData([xs, ys]) }
let partial = '', n = 0
const xs = [], ys = []
const plot = new uPlot({ width: 600, height: 120, legend: { show: false }, scales: { x: { time: false } },
  axes: [{ stroke: '#e6f2ef' }, { stroke: '#e6f2ef' }], series: [{}, { stroke: '#ffffff' }] }, [xs, ys], $('plot'))
listen('serial', e => {
  log(e.payload)
  const lines = (partial + e.payload).split('\n'); partial = lines.pop().slice(-200)
  for (const line of lines) {
    const m = line.match(/-?\d+(\.\d+)?/); if (!m) continue
    xs.push(n++); ys.push(+m[0]); if (xs.length > 500) { xs.shift(); ys.shift() }
  }
  plot.setData([xs, ys])
})
run(ports)
listen('serial', e => {
  const lines = (rest + e.payload).split('\n'); rest = lines.pop().slice(-2000)
  for (const line of lines) {
    const why = cause(line); if (why) log(`\n[BenchMind] ${why}\n`)
    const addrs = addresses(line), build = elf
    if (addrs.length && build) run(async () => {
      const out = await invoke('symbolize', { elf: build.path, chip: build.chip, addrs })
      log(`\n[BenchMind] Crash trace:\n${out}`)
      const n = sketchLine(out, build.name)
      if (n && file?.endsWith(build.name)) { editor.revealLineInCenter(n); editor.setPosition({ lineNumber: n, column: 1 }); editor.focus() }
    })
  }
})

