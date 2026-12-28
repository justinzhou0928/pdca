#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod config;
mod guard;
mod handshake;
mod logging;
mod navigation;
mod server;

use config::{load_or_create_config, resolve_data_dir, resolve_runtime_dir, DesktopPaths};
use guard::bootstrap_guard_script;
use logging::append_log;
use navigation::{classify_navigation, is_same_local_origin, NavigationDecision};
use server::{start_server, DesktopServer};
use std::{
    fs,
    sync::{Arc, Mutex},
};
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem, Submenu},
    AppHandle, Manager, RunEvent, WebviewUrl, WebviewWindowBuilder,
};
use tauri_plugin_dialog::{DialogExt, MessageDialogKind};
use tauri_plugin_opener::OpenerExt;

struct DesktopState {
    paths: DesktopPaths,
    server: Arc<DesktopServer>,
    zoom: Mutex<f64>,
}

fn show_message(app: &AppHandle, title: &str, message: &str, error: bool) {
    let kind = if error {
        MessageDialogKind::Error
    } else {
        MessageDialogKind::Info
    };
    app.dialog()
        .message(message)
        .title(title)
        .kind(kind)
        .blocking_show();
}

fn build_menu(app: &AppHandle) -> Result<(), String> {
    let about = MenuItem::with_id(app, "about", "关于 PDCA 工作台", true, None::<&str>)
        .map_err(|error| error.to_string())?;
    let quit = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)
        .map_err(|error| error.to_string())?;
    let open_data = MenuItem::with_id(app, "open-data", "打开数据目录", true, None::<&str>)
        .map_err(|error| error.to_string())?;
    let open_logs = MenuItem::with_id(app, "open-logs", "打开日志目录", true, None::<&str>)
        .map_err(|error| error.to_string())?;
    let backup = MenuItem::with_id(app, "backup-help", "备份说明…", true, None::<&str>)
        .map_err(|error| error.to_string())?;

    let separator_one = PredefinedMenuItem::separator(app).map_err(|error| error.to_string())?;
    let separator_two = PredefinedMenuItem::separator(app).map_err(|error| error.to_string())?;
    let reload = MenuItem::with_id(app, "reload", "刷新", true, None::<&str>)
        .map_err(|error| error.to_string())?;
    let fullscreen = MenuItem::with_id(app, "fullscreen", "切换全屏", true, None::<&str>)
        .map_err(|error| error.to_string())?;
    let zoom_in = MenuItem::with_id(app, "zoom-in", "放大", true, None::<&str>)
        .map_err(|error| error.to_string())?;
    let zoom_out = MenuItem::with_id(app, "zoom-out", "缩小", true, None::<&str>)
        .map_err(|error| error.to_string())?;
    let reset_zoom = MenuItem::with_id(app, "zoom-reset", "实际大小", true, None::<&str>)
        .map_err(|error| error.to_string())?;

    let product = Submenu::with_items(app, "PDCA", true, &[&about, &separator_one, &quit])
        .map_err(|error| error.to_string())?;
    let data = Submenu::with_items(app, "数据", true, &[&open_data, &open_logs, &separator_two, &backup])
        .map_err(|error| error.to_string())?;
    let view = Submenu::with_items(app, "视图", true, &[&reload, &fullscreen, &zoom_in, &zoom_out, &reset_zoom])
        .map_err(|error| error.to_string())?;
    let menu = Menu::with_items(app, &[&product, &data, &view]).map_err(|error| error.to_string())?;
    app.set_menu(menu).map_err(|error| error.to_string())?;
    Ok(())
}

fn setup(app: &mut tauri::App) -> Result<(), String> {
    let handle = app.handle().clone();
    let data_dir = resolve_data_dir()?;
    let log_dir = data_dir.join("logs");
    fs::create_dir_all(&log_dir).map_err(|error| format!("无法创建日志目录：{error}"))?;
    let runtime_dir = resolve_runtime_dir(&handle)?;
    let config = load_or_create_config(&data_dir.join("desktop-config.json"))?;
    let server = start_server(
        &runtime_dir,
        &data_dir,
        &log_dir,
        &config,
    )?;

    let paths = DesktopPaths {
        data_dir: data_dir.clone(),
        log_dir: log_dir.clone(),
    };
    append_log(&log_dir, "desktop.log", "starting local server from Tauri shell");

    let state = Arc::new(DesktopState {
        paths,
        server: Arc::clone(&server),
        zoom: Mutex::new(1.0),
    });
    app.manage(Arc::clone(&state));
    build_menu(&handle)?;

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

    server.monitor(handle.clone());
    Ok(())
}

fn handle_menu_event(app: &AppHandle, id: &str) {
    let Some(state) = app.try_state::<Arc<DesktopState>>() else {
        return;
    };
    match id {
        "about" => show_message(
            app,
            "关于 PDCA 工作台",
            &format!(
                "PDCA 工作台 · 离线桌面版\n\n版本 {}\n\n界面、服务端与数据全部在本机运行，不需要联网。\n数据目录：{}",
                app.package_info().version,
                state.paths.data_dir.display()
            ),
            false,
        ),
        "quit" => {
            state.server.stop();
            app.exit(0);
        }
        "open-data" => {
            let _ = app
                .opener()
                .open_path(state.paths.data_dir.display().to_string(), None::<&str>);
        }
        "open-logs" => {
            let _ = app
                .opener()
                .open_path(state.paths.log_dir.display().to_string(), None::<&str>);
        }
        "backup-help" => show_message(
            app,
            "备份本地数据",
            &format!(
                "备份与恢复\n\n退出 PDCA 后，复制下面的完整数据目录即可完成备份：\n\n{}\n\n最小可用备份是 pglite/ 与 desktop-config.json，两者必须成对保存。恢复时先退出应用，再用备份替换该目录后重新打开。",
                state.paths.data_dir.display()
            ),
            false,
        ),
        "reload" => {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.eval("window.location.reload()");
            }
        }
        "fullscreen" => {
            if let Some(window) = app.get_webview_window("main") {
                let fullscreen = window.is_fullscreen().unwrap_or(false);
                let _ = window.set_fullscreen(!fullscreen);
            }
        }
        "zoom-in" | "zoom-out" | "zoom-reset" => {
            let Some(window) = app.get_webview_window("main") else {
                return;
            };
            let Ok(mut zoom) = state.zoom.lock() else {
                return;
            };
            *zoom = match id {
                "zoom-in" => (*zoom * 1.1).min(3.0),
                "zoom-out" => (*zoom / 1.1).max(0.5),
                _ => 1.0,
            };
            let _ = window.set_zoom(*zoom);
        }
        _ => {}
    }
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
        .on_menu_event(|app, event| handle_menu_event(app, event.id().as_ref()))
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
