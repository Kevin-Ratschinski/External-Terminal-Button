# Changelog

All notable changes to the "External Terminal Button" extension will be documented in this file.

## [Unreleased]

## [1.4.0] - 2026-12-17

### Added

- Open the configured external terminal from the Explorer context menu for local folders and files.

### Changed

- Updated the extension icon with a blue arrow to indicate that the terminal opens in a separate window.

### Fixed

- Recognize Windows Terminal regardless of filename casing.
- Use the active file’s workspace folder in multi-root workspaces and indicate folder selection in the tooltip when needed.
- Avoid passing remote workspace paths to custom terminals.
- Limit macOS launcher diagnostics and detach Windows and Linux terminals without keeping output pipes open.
- Exclude compiled tests and build artifacts from the extension package.

## [1.3.1] - 2026-08-11

### Fixed

- Windows Terminal (`wt.exe`) now opens in the target directory: the starting directory is passed explicitly via `-d` instead of relying on the process working directory, which Windows Terminal ignores

## [1.3.0] - 2026-08-11

### Added

- Status bar tooltip shows the directory the terminal will open in and updates when the active file or workspace folders change

### Fixed

- Whitespace-only `terminalApp` setting is now treated as unset instead of failing with ENOENT
- Failures of the spawned terminal process (e.g., unknown application on macOS) now surface an error message instead of failing silently
- Empty `text` setting falls back to the default instead of rendering an invisible status bar button

## [1.2.0] - 2026-03-28

### Added

- New setting `terminalApp` to specify a custom terminal application (e.g., Ghostty, iTerm, Warp, Windows Terminal)

## [1.1.0] - 2026-03-23

### Added

- New setting `openInFileDirectory` to open the terminal in the directory of the currently active file

## [1.0.0] - 2026-03-16

### Added

- Status bar button to open an external terminal
- Configurable button text, alignment, and priority via settings
- Live config update without reload
