<div align="center">

# LUMA (`ma2-panel`)

**Stage-first web lighting console for grandMA2 onPC**  
Control your venue in 2D & 3D, aim moving heads with calibrated focus markers, build native MA2 chasers, and run live shows from any PC or tablet.

[![Latest Stable](https://img.shields.io/github/v/release/coldmoth/ma2-panel?label=stable&color=7c3aed)](https://github.com/coldmoth/ma2-panel/releases/latest)
[![Pre-release](https://img.shields.io/github/v/release/coldmoth/ma2-panel?include_prereleases&label=beta&color=0ea5e9)](https://github.com/coldmoth/ma2-panel/releases)
[![Platform](https://img.shields.io/badge/Windows-10%2F11%20x64-1f2937)](https://github.com/coldmoth/ma2-panel/releases/latest/download/ma2-panel-win.zip)
[![License: GPL v3](https://img.shields.io/badge/License-GPLv3-emerald.svg)](LICENSE)

[**Download for Windows (Stable)**](https://github.com/coldmoth/ma2-panel/releases/latest/download/ma2-panel-win.zip) · [**All Releases & Betas**](https://github.com/coldmoth/ma2-panel/releases) · [**Documentation**](docs/README.md) · [**Русский Changelog**](docs/CHANGELOG.md)

</div>

---

## Interface Overview

### 3D Hall View, Trusses & Calibrated Focus Markers
Inspect your rig from any angle (`Ctrl`/`Cmd` + drag orbit), see volumetric 3D beams intersected against the stage and walls, and aim calibrated moving heads at stage targets in one click.

![LUMA 3D Hall View with trusses, volumetric beams, focus markers, and Moving Heads inspector](docs/images/luma-3d-hall.png)

### 2D Stage Console, Quick Scenes, Flash & Live BPM
Operate the venue from a top-down stage map with live dimmer/color readback, Tap Tempo / SpeedMaster controls, Grand Master feedback, reversible Blackout, and dedicated Flash / Blinder pads.

![LUMA 2D Stage Console with active scene readback, Quick Scenes, Chasers, and Blinder flash pad](docs/images/luma-stage-console.png)

### Chaser Studio (`v3.5.0-beta.1`)
Build native grandMA2 chasers right on the stage map with visual `1 → 2 → 3` route arrows, automatic or click-to-pick fixture ordering, live hall check (`Highlight`), BPM wave preview, pattern presets, and step-by-step live recording.

![LUMA Chaser Studio showing numbered fixture route arrows and dimmer pattern generator](docs/images/luma-chaser-studio.png)

---

## What's New in `v3.5.0-beta.1`

- **Chaser Studio** — non-blocking dock in the Hall view with **Pattern** (Dimmer waves, Color palettes, Groups), **Step-by-step live recording** on a verified empty Executor draft, and **From scenes** modes.
- **Visual `1 → 2 → 3` Fixture Ordering** — numbered badges and dashed route arrows on the map, auto-sort along trusses / L→R / front→back / clockwise, click-to-pick ordering, live Highlight check, and BPM wave preview.
- **2.5D / 3D Hall & Truss Editor** — configurable hall dimensions and stage podiums, trusses with fixture Z-height binding, `Ctrl`/`Cmd`-drag 3D orbit, and real 3D beam geometry.
- **Focus Markers & 16-bit Followspot** — calibrate stage points per moving head, aim at markers in one click, or track live cursor/touch targets with pan-wrap awareness.
- **Live Show Controls** — Tap Tempo / SpeedMaster (`÷2` / `×2`), non-sticking Flash / Blinder pads, and live Grand Master readback.

> Want to test `v3.5.0-beta.1`? See [In-app updates](#in-app-updates) below — **no manual USB download is required** when updating from `v3.4.0`.

---

## Key Features

| Area | Capabilities |
| :--- | :--- |
| **Stage & Fixtures** | 2D / 3D interactive venue map, trusses, live DMX readback, Dimmer, RGB/HEX color wheel, Pan/Tilt XY pad, Zoom, Focus, Strobe, custom fixture icons & groups |
| **Scenes & Chasers** | Manual scenes with shared fade, native MA2 Chasers, Chaser Studio, Flash / Blinder pads, BPM / Tap Tempo, Undo, and reversible Global Blackout |
| **Focus & Layout** | 16-bit Focus Markers, live Followspot tracking, snap-to-truss Layout editor, and grandMA2 Layout XML import / export |
| **Safety & Reliability** | Explicit fixture/executor allowlists, confirmed readback indicators, safe empty-slot search, strict draft-only chaser overwrite guards, and automatic rollback on failed updates |
| **Multi-device & Bilingual** | Desktop + tablet-friendly responsive UI in **English** and **Russian** (`EN` / `RU`), plus a simplified scene panel |

---

## Getting Started (New Installation)

The Windows release bundle includes embedded Python 3.12 and all runtime dependencies — **no separate Python installation or terminal setup is required**.

1. Download [**ma2-panel-win.zip**](https://github.com/coldmoth/ma2-panel/releases/latest/download/ma2-panel-win.zip) (stable) or pick a prerelease from [Releases](https://github.com/coldmoth/ma2-panel/releases).
2. Extract the entire `ma2-panel` folder to a writable directory (outside `Program Files` or OneDrive).
3. Double-click the outer **`start.bat`** next to the `program` folder and keep its window open.
4. Complete the first-run setup wizard (create a dedicated grandMA2 user and enable Telnet Remote in grandMA2 onPC).
5. Open LUMA in Chrome or Edge at [http://127.0.0.1:8080](http://127.0.0.1:8080).

> To explore LUMA offline without grandMA2 onPC, run `program/start-mock.bat`.

---

## In-app Updates

Starting with `v3.3.2` and `v3.4.0`, updates install **directly inside LUMA** on the bridge computer while preserving all settings, shows, layouts, passwords, and backups:

1. Open LUMA locally on the bridge PC (`http://127.0.0.1:8080`) → **Settings → Program update**.
2. *(Optional, for betas like `v3.5.0-beta.1`)* Enable **Receive test updates** (*«Получать тестовые обновления»*) — off by default, saved immediately.
3. Click **Check for updates** (*«Проверить обновления»*), review the changelog, and click **Update** (*«Обновить»*).

| Current Version | How to Update |
| :--- | :--- |
| **`v3.4.0`** | **In-app** via Settings → Program update (enable **Receive test updates** for `v3.5.0-beta.1`). No USB kit needed. |
| **`v3.4.0-beta.2`** | **In-app** via `http://127.0.0.1:8080/settings.html` (close other LUMA tabs first; see [online-updates.md](docs/online-updates.md)). |
| **`v3.3.0` – `v3.3.2`** | **In-app** to `v3.4.0` first, then enable **Receive test updates** for `v3.5.0-beta.1`. |
| **`v3.2.0` – `v3.2.4`** or offline PC | Use the external [**USB updater**](https://github.com/coldmoth/ma2-panel/releases/latest/download/ma2-panel-update-usb.zip) (`update-usb.bat`). See [update-usb.txt](docs/update-usb.txt). |

Every in-app update verifies HTTPS origin, SHA-256 checksums, complete file manifests, runtime compatibility, and CI quality evidence, and automatically rolls back if startup verification fails. Details: [Update channels & verification](docs/online-updates.md).

---

## Requirements

- **OS:** Windows 10 / 11 x64
- **Console:** grandMA2 onPC 3.9 (tested through 3.9.63.11) with Telnet Remote enabled
- **Browser:** Modern Chrome, Edge, or Safari (desktop or tablet on a trusted local network)

---

## Documentation

- [Documentation Home](docs/README.md)
- [Installation & Rollback](docs/SETUP.md)
- [First Connection to grandMA2](docs/FIRST-CONNECTION.md)
- [Tablet Setup](docs/TABLET.md)
- [User Guide](docs/USAGE.md)
- [In-app Updates & Test Channel](docs/online-updates.md)
- [Troubleshooting](docs/TROUBLESHOOTING.md)
- [Repository Structure & Update Compatibility](docs/repository-structure.md)
- **Русская документация:** [История изменений (CHANGELOG)](docs/CHANGELOG.md) · [Инструкция USB-обновления и отката](docs/update-usb.txt)

---

## License

Released under the [GNU GPL v3](LICENSE) (`GPL-3.0-only`).

An independent open-source project, not affiliated with MA Lighting. grandMA2 and MA Lighting are trademarks of their respective owners.
