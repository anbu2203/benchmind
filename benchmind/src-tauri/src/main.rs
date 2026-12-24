#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use std::{io::Read, process::Command, sync::{Arc, Mutex, atomic::{AtomicBool, Ordering}}, thread, time::Duration};
use tauri::{AppHandle, Emitter, Manager, State};

#[derive(Default)]
struct Monitor(Mutex<Option<(Arc<AtomicBool>, thread::JoinHandle<()>)>>);

fn ino(path: &str) -> Result<(), String> {
    if path.to_lowercase().ends_with(".ino") { Ok(()) } else { Err("Only .ino files are supported.".into()) }
}
#[tauri::command]
fn read_sketch(path: String) -> Result<String, String> { ino(&path)?; std::fs::read_to_string(path).map_err(|e| e.to_string()) }
#[tauri::command]
fn write_sketch(path: String, text: String) -> Result<(), String> { ino(&path)?; std::fs::write(path, text).map_err(|e| e.to_string()) }
#[tauri::command]
fn write_probe(code: String) -> Result<String, String> {
    let dir = std::env::temp_dir().join("benchmind_probe");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    std::fs::write(dir.join("benchmind_probe.ino"), code).map_err(|e| e.to_string())?;
    Ok(dir.to_string_lossy().into_owned())
}
fn find(dir: &std::path::Path, name: &str) -> Option<std::path::PathBuf> {
    std::fs::read_dir(dir).ok()?.flatten().find_map(|e| {
        let p = e.path();
        if p.is_dir() { find(&p, name) } else if p.file_name()? == name { Some(p) } else { None }
    })
}
#[tauri::command]
async fn symbolize(elf: String, chip: String, addrs: Vec<String>) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let base = std::env::var("LOCALAPPDATA").map_err(|e| e.to_string())?;
        let tools = std::path::Path::new(&base).join("Arduino15/packages/esp32/tools");
        let exe = find(&tools, &format!("xtensa-{chip}-elf-addr2line.exe")).ok_or("Crash decoder tool not found. Install board support.")?;
        let mut c = Command::new(exe);
        c.args(["-pfiaC", "-e", &elf]).args(addrs);
        #[cfg(windows)]
        { use std::os::windows::process::CommandExt; c.creation_flags(0x08000000); }
        let o = c.output().map_err(|e| e.to_string())?;
        if o.status.success() { Ok(String::from_utf8_lossy(&o.stdout).into_owned()) } else { Err(String::from_utf8_lossy(&o.stderr).into_owned()) }
    }).await.map_err(|e| e.to_string())?
}
#[tauri::command]
fn ports() -> Result<Vec<String>, String> {
    Ok(serialport::available_ports().map_err(|e| e.to_string())?.into_iter().map(|p| p.port_name).collect())
}
#[tauri::command]
async fn cli(app: AppHandle, args: Vec<String>) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let bundled = app.path().resource_dir().ok().map(|d| d.join("bin").join("arduino-cli.exe")).filter(|p| p.exists());
        let mut c = Command::new(bundled.unwrap_or_else(|| "arduino-cli".into()));
        c.args(args);
        #[cfg(windows)]
        { use std::os::windows::process::CommandExt; c.creation_flags(0x08000000); }
        let o = c.output().map_err(|e| format!("Could not run arduino-cli. Reinstall BenchMind or add arduino-cli to PATH. ({e})"))?;
        let text = format!("{}{}", String::from_utf8_lossy(&o.stdout), String::from_utf8_lossy(&o.stderr));
        if o.status.success() { Ok(text) } else { Err(text) }
    }).await.map_err(|e| e.to_string())?
}
#[tauri::command]
fn monitor_stop(m: State<Monitor>) {
    if let Some((stop, t)) = m.0.lock().unwrap().take() { stop.store(true, Ordering::Relaxed); let _ = t.join(); }
}
#[tauri::command]
fn monitor_start(app: AppHandle, m: State<Monitor>, port: String, baud: u32) -> Result<(), String> {
    monitor_stop(m.clone());
    let mut s = serialport::new(port, baud).timeout(Duration::from_millis(100)).open().map_err(|e| e.to_string())?;
    let _ = s.write_data_terminal_ready(true);
    let stop = Arc::new(AtomicBool::new(false));
    let flag = stop.clone();
    let t = thread::spawn(move || {
        let mut buf = [0u8; 4096];
        while !flag.load(Ordering::Relaxed) {
            match s.read(&mut buf) {
                Ok(n) if n > 0 => { let _ = app.emit("serial", String::from_utf8_lossy(&buf[..n]).to_string()); }
                Err(e) if e.kind() != std::io::ErrorKind::TimedOut => { let _ = app.emit("serial", format!("\nPort closed: {e}\n")); break; }
                _ => {}
            }
        }
    });
    *m.0.lock().unwrap() = Some((stop, t));
    Ok(())
}
fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(Monitor::default())
        .invoke_handler(tauri::generate_handler![symbolize, write_probe, read_sketch, write_sketch, ports, cli, monitor_start, monitor_stop])
        .run(tauri::generate_context!())
        .expect("failed to start BenchMind");
}
