#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod aumid;
mod config;
mod guard;
mod handshake;
mod logging;
mod navigation;
mod server;

use config::{load_or_create_config, resolve_data_dir, resolve_runtime_dir};
use guard::bootstrap_guard_script;
use logging::append_log;
use navigation::{classify_navigation, is_same_local_origin, NavigationDecision};
use server::{start_server, DesktopServer};
use std::{
    fs,
    sync::atomic::{AtomicBool, Ordering},
    sync::Arc,
};
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Manager, RunEvent, WebviewUrl, WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_dialog::{DialogExt, MessageDialogKind};
use tauri_plugin_opener::OpenerExt;

struct DesktopState {
    server: Arc<DesktopServer>,
}

static QUITTING: AtomicBool = AtomicBool::new(false);
static TRAY_READY: AtomicBool = AtomicBool::new(false);

fn show_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

fn quit_app(app: &AppHandle) {
    QUITTING.store(true, Ordering::SeqCst);
    if let Some(state) = app.try_state::<Arc<DesktopState>>() {
        state.server.stop();
    }
    app.exit(0);
}

fn build_tray(app: &tauri::App) -> Result<(), String> {
    let icon = app
        .default_window_icon()
        .cloned()
        .ok_or_else(|| "缺少托盘图标".to_string())?;
    let open = MenuItem::with_id(app, "tray-open", "打开主窗口", true, None::<&str>)
        .map_err(|error| error.to_string())?;
    let separator = PredefinedMenuItem::separator(app).map_err(|error| error.to_string())?;
    let quit = MenuItem::with_id(app, "tray-quit", "退出", true, None::<&str>)
        .map_err(|error| error.to_string())?;
    let menu = Menu::with_items(app, &[&open, &separator, &quit]).map_err(|error| error.to_string())?;
    TrayIconBuilder::with_id("main-tray")
        .icon(icon)
        .tooltip("PDCA 工作台")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "tray-open" => show_main_window(app),
            "tray-quit" => quit_app(app),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main_window(tray.app_handle());
            }
        })
        .build(app)
        .map_err(|error| error.to_string())?;
    TRAY_READY.store(true, Ordering::SeqCst);
    Ok(())
}

fn setup(app: &mut tauri::App) -> Result<(), String> {
    let handle = app.handle().clone();
    let data_dir = resolve_data_dir()?;
    let log_dir = data_dir.join("logs");
    fs::create_dir_all(&log_dir).map_err(|error| format!("无法创建日志目录：{error}"))?;
    if let Err(error) = aumid::register(&handle.config().identifier, &data_dir) {
        append_log(
            &log_dir,
            "desktop.log",
            &format!("notification identity registration skipped: {error}"),
        );
    }
    let runtime_dir = resolve_runtime_dir(&handle)?;
    let config = load_or_create_config(&data_dir.join("desktop-config.json"))?;
    let server = start_server(
        &runtime_dir,
        &data_dir,
        &log_dir,
        &config,
    )?;

    append_log(&log_dir, "desktop.log", "starting local server from Tauri shell");

    let state = Arc::new(DesktopState {
        server: Arc::clone(&server),
    });
    app.manage(Arc::clone(&state));

    let base_url = server.base_url();
    let token = server.token.clone();
    let window_url = base_url
        .parse()
        .map_err(|error| format!("无法解析本地服务地址：{error}"))?;
    let navigation_base = base_url.clone();
    let opener = handle.clone();
    let guard_base = base_url.clone();
    let guard_token = token.clone();
    let guard_log_dir = log_dir.display().to_string();
    let window = WebviewWindowBuilder::new(
        &handle,
        "main",
        WebviewUrl::External(window_url),
    )
    .title("PDCA 工作台")
    .inner_size(1440.0, 920.0)
    .min_inner_size(1024.0, 700.0)
    .visible(false)
    .on_navigation(move |url| {
        match classify_navigation(url.as_str(), &navigation_base) {
            NavigationDecision::Allow => true,
            NavigationDecision::OpenExternal => {
                let _ = opener.opener().open_url(url.as_str(), None::<&str>);
                false
            }
            NavigationDecision::Deny => false,
        }
    })
    .on_page_load(move |webview, payload| {
        if let tauri::webview::PageLoadEvent::Finished = payload.event() {
            // Only pages that are actually on this launch's loopback origin may receive
            // the guard script containing the bootstrap token.
            if is_same_local_origin(payload.url(), &guard_base) {
                let _ = webview.eval(bootstrap_guard_script(&guard_token, &guard_log_dir));
            }
            let _ = webview.show();
        }
    })
    .build()
    .map_err(|error| format!("无法创建应用窗口：{error}"))?;
    let _ = window;
    if let Err(error) = build_tray(app) {
        append_log(&log_dir, "desktop.log", &format!("system tray unavailable: {error}"));
    }

    server.monitor(handle.clone());
    Ok(())
}

fn main() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            if let Err(error) = setup(app) {
                let data_dir = resolve_data_dir().unwrap_or_else(|_| std::path::PathBuf::from("."));
                append_log(&data_dir.join("logs"), "desktop.log", &format!("startup failed: {error}"));
                app.dialog()
                    .message(format!("{error}\n\n日志目录：{}", data_dir.join("logs").display()))
                    .title("PDCA 启动失败")
                    .kind(MessageDialogKind::Error)
                    .blocking_show();
                std::process::exit(1);
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    if !QUITTING.load(Ordering::SeqCst) && TRAY_READY.load(Ordering::SeqCst) {
                        api.prevent_close();
                        let _ = window.hide();
                    }
                }
            }
        })
        .build(tauri::generate_context!())
        .expect("failed to build PDCA desktop application");

    app.run(|app_handle, event| {
        if let RunEvent::ExitRequested { .. } = event {
            if let Some(state) = app_handle.try_state::<Arc<DesktopState>>() {
                state.server.stop();
            }
        }
    });
}
