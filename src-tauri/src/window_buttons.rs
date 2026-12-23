//! Keeps the Mac window buttons level with the app's own controls in the top bar.

use objc2::{MainThreadMarker, MainThreadOnly};
use objc2_app_kit::{NSBackingStoreType, NSWindow, NSWindowButton, NSWindowStyleMask};
use objc2_foundation::{NSPoint, NSRect, NSSize};

/// The middle of the top bar, in points from the top of the window (`.topbar` in app/globals.css).
const BAR_MIDDLE: f64 = 25.0;

/// The `trafficLightPosition` that puts a button's middle at `BAR_MIDDLE`. The window library makes
/// the title bar as tall as the button plus this number, and the button keeps its place from the bottom.
fn inset(height: f64, above_bottom: f64) -> f64 {
    BAR_MIDDLE - height / 2.0 + above_bottom
}

/// macOS 26 draws larger buttons in another place, but only for apps built with its SDK. Instead of
/// guessing, this looks at the buttons of a window that is never shown.
fn measured_inset(mtm: MainThreadMarker) -> Option<f64> {
    let style = NSWindowStyleMask::Titled
        | NSWindowStyleMask::Closable
        | NSWindowStyleMask::Miniaturizable
        | NSWindowStyleMask::Resizable
        | NSWindowStyleMask::FullSizeContentView;
    let frame = NSRect::new(NSPoint::new(0.0, 0.0), NSSize::new(900.0, 600.0));
    let window = unsafe {
        let window = NSWindow::initWithContentRect_styleMask_backing_defer(
            NSWindow::alloc(mtm),
            frame,
            style,
            NSBackingStoreType::Buffered,
            true,
        );
        window.setReleasedWhenClosed(false);
        window
    };
    let button = window
        .standardWindowButton(NSWindowButton::CloseButton)?
        .frame();
    Some(inset(button.size.height, button.origin.y))
}

/// Creates the configured windows with their buttons in the middle of the top bar.
pub fn create_windows(app: &tauri::App) -> tauri::Result<()> {
    let measured = MainThreadMarker::new().and_then(measured_inset);
    for config in &app.config().app.windows {
        let mut config = config.clone();
        if let (Some(position), Some(y)) = (config.traffic_light_position.as_mut(), measured) {
            position.y = y;
        }
        tauri::WebviewWindowBuilder::from_config(app.handle(), &config)?.build()?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Measured on macOS 26 in apps built with the 15.5 and the 26.5 SDK.
    #[test]
    fn both_looks_put_the_buttons_in_the_middle_of_the_bar() {
        for (height, above_bottom) in [(16.0, 6.0), (14.0, 9.0)] {
            let title_bar = height + inset(height, above_bottom);
            assert_eq!(title_bar - above_bottom - height / 2.0, BAR_MIDDLE);
        }
    }
}
