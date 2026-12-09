use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{path::PathBuf, process::Stdio, time::Duration};
use tauri::{AppHandle, Manager, State};
use tokio::{
    io::{AsyncBufReadExt, AsyncWriteExt, BufReader, Lines},
    process::{Child, ChildStdin, ChildStdout, Command},
    sync::Mutex,
    time::timeout,
};

#[derive(Deserialize, Serialize)]
#[serde(tag = "action", rename_all = "lowercase")]
pub enum HostRequest {
    Networks,
    Status,
    Start {
        address: String,
        consent: bool,
    },
    Create {
        address: String,
        consent: bool,
        room: String,
        title: String,
        markdown: String,
    },
    Open {
        room: String,
    },
    Stop,
}

#[derive(Default)]
pub struct DesktopHost(Mutex<Option<Helper>>);

struct Helper {
    child: Child,
    input: ChildStdin,
    output: Lines<BufReader<ChildStdout>>,
}

fn command(app: &AppHandle) -> Result<Command, String> {
    let root = app
        .path()
        .resource_dir()
        .map_err(|_| "host-package")?
        .join("collaboration-host");
    let (platform, executable) = match (std::env::consts::OS, std::env::consts::ARCH) {
        ("macos", "aarch64") => ("darwin-arm64", "node"),
        ("macos", "x86_64") => ("darwin-x64", "node"),
        ("windows", "x86_64") => ("windows-x64", "node.exe"),
        ("linux", "x86_64") => ("linux-x64", "node"),
        _ => return Err("host-package".into()),
    };
    let node = root.join("runtime").join(platform).join(executable);
    let entry = root.join("app/server.mjs");
    if !node.is_file() || !entry.is_file() {
        return Err("host-package".into());
    }
    // Tauri resolves bundle resources to verbatim Windows paths. Pass the ESM
    // entry point relative to its package so Node can construct a file URL.
    let mut cmd = Command::new(node);
    cmd.current_dir(dunce::simplified(&root));
    cmd.env_clear();
    for key in [
        "HOME",
        "TMPDIR",
        "TEMP",
        "TMP",
        "USERPROFILE",
        "SystemRoot",
        "WINDIR",
        "LOCALAPPDATA",
    ] {
        if let Some(value) = std::env::var_os(key) {
            cmd.env(key, value);
        }
    }
    #[cfg(windows)]
    {
        // Windows PowerShell establishes the private NTFS ACL for the room store.
        // Supply its OS/profile environment without inheriting arbitrary launch options.
        for key in [
            "SystemDrive",
            "ComSpec",
            "ProgramData",
            "ProgramFiles",
            "ProgramFiles(x86)",
            "ProgramW6432",
            "APPDATA",
            "USERNAME",
            "USERDOMAIN",
            "COMPUTERNAME",
        ] {
            if let Some(value) = std::env::var_os(key) {
                cmd.env(key, value);
            }
        }
        if let Some(root) = std::env::var_os("SystemRoot") {
            let root = PathBuf::from(root);
            let path =
                std::env::join_paths([root.join("System32"), root]).map_err(|_| "host-package")?;
            cmd.env("PATH", path);
        }
    }
    cmd.arg("--no-warnings")
        .arg("app/server.mjs")
        .stderr(Stdio::null())
        .kill_on_drop(true);
    #[cfg(windows)]
    cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW
    Ok(cmd)
}

impl Helper {
    fn spawn(mut command: Command, directory: PathBuf) -> Result<Self, String> {
        let mut child = command
            .arg(dunce::simplified(&directory))
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .map_err(|_| "host-package")?;
        let input = child.stdin.take().ok_or("start-failed")?;
        let output = BufReader::new(child.stdout.take().ok_or("start-failed")?).lines();
        Ok(Self {
            child,
            input,
            output,
        })
    }
    async fn request(&mut self, request: &HostRequest) -> Result<Value, String> {
        let mut line = serde_json::to_vec(request).map_err(|_| "request")?;
        line.push(b'\n');
        self.input
            .write_all(&line)
            .await
            .map_err(|_| "host-closed")?;
        let reply = self
            .output
            .next_line()
            .await
            .map_err(|_| "host-closed")?
            .ok_or("host-closed")?;
        let result: Value = serde_json::from_str(&reply).map_err(|_| "host-closed")?;
        if let Some(error) = result["error"].as_str() {
            return Err(error.into());
        }
        result
            .get("value")
            .cloned()
            .ok_or_else(|| "host-closed".into())
    }
    async fn finish(mut self) {
        let _ = self.input.shutdown().await;
        drop(self.input);
        if timeout(Duration::from_secs(4), self.child.wait())
            .await
            .is_err()
        {
            let _ = self.child.kill().await;
        }
    }
}

impl DesktopHost {
    pub async fn shutdown(&self) {
        if let Some(helper) = self.0.lock().await.take() {
            helper.finish().await;
        }
    }
}

#[tauri::command]
pub async fn desktop_host(
    app: AppHandle,
    state: State<'_, DesktopHost>,
    request: HostRequest,
) -> Result<Value, String> {
    if matches!(request, HostRequest::Networks) {
        let output = timeout(
            Duration::from_secs(12),
            command(&app)?.arg("--networks").output(),
        )
        .await
        .map_err(|_| "network")?
        .map_err(|_| "host-package")?;
        if !output.status.success() {
            return Err("network".into());
        }
        return serde_json::from_slice(&output.stdout).map_err(|_| "network".into());
    }
    if let HostRequest::Create { markdown, .. } = &request {
        if markdown.len() > 10 * 1024 * 1024 {
            return Err("text-limit".into());
        }
    }
    let mut current = state.0.lock().await;
    if let Some(helper) = current.as_mut() {
        if helper
            .child
            .try_wait()
            .map_err(|_| "host-closed")?
            .is_some()
        {
            current.take();
        }
    }
    if current.is_none() {
        match &request {
            HostRequest::Start { consent: true, .. }
            | HostRequest::Create { consent: true, .. } => {
                let parent = app.path().app_local_data_dir().map_err(|_| "storage")?;
                std::fs::create_dir_all(&parent).map_err(|_| "storage")?;
                let directory = parent.join("collaboration-host");
                *current = Some(Helper::spawn(command(&app)?, directory)?);
            }
            HostRequest::Status | HostRequest::Stop => {
                return Ok(json!({"running": false,"rooms":[],"origin":""}))
            }
            _ => return Err("network".into()),
        }
    }
    let helper = current.as_mut().ok_or("host-closed")?;
    // A cold Windows helper also verifies the room store's NTFS permissions.
    let deadline = if cfg!(windows)
        && matches!(
            request,
            HostRequest::Start { .. } | HostRequest::Create { .. }
        ) {
        Duration::from_secs(90)
    } else {
        Duration::from_secs(30)
    };
    let result = timeout(deadline, helper.request(&request))
        .await
        .unwrap_or_else(|_| Err("host-timeout".into()));
    if matches!(request, HostRequest::Stop)
        || matches!(
            result.as_ref().err().map(String::as_str),
            Some("host-closed" | "host-timeout")
        )
    {
        if let Some(helper) = current.take() {
            helper.finish().await;
        }
    }
    result
}
