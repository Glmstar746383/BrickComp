#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if args.iter().any(|a| a == "--verify" || a == "--smoke-ui") {
        #[cfg(target_os = "windows")]
        unsafe {
            let _ = windows::Win32::System::Console::AttachConsole(
                windows::Win32::System::Console::ATTACH_PARENT_PROCESS,
            );
        }
    }
    if args.iter().any(|a| a == "--verify") {
        let code = tft_nexus_companion_lib::run_cli_verify();
        std::process::exit(code);
    }

    tft_nexus_companion_lib::run();
}
