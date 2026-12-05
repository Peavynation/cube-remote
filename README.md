# Cube Remote

A single-page Web Bluetooth controller for a 384-pixel LED cube.

The cube is six 8×8 WS2812B panels — 384 pixels on one data line — driven by a
Seeed XIAO ESP32C6. It renders a rainbow wash computed in 3D, so the pattern flows
continuously across every edge rather than being drawn per face. This page is its remote:
palette, brightness, transition style, auto-cycle length, two diagnostics, and live
telemetry from the cube's 1 Hz status notification.

**It is only useful standing next to that particular cube.** It is published here because
installing a web app on Android requires a public HTTPS URL — Chrome sends the manifest and
icon URLs to a Google build service, which cannot reach a machine on a home network.

## Using it

Chrome or Edge, on Android, Windows, macOS or Linux. Safari and Firefox have no Web
Bluetooth and never will on iOS, where every browser is Safari underneath.

Open the page, tap **Connect**, pick the cube. On Android, **Install app** adds it to the
home screen as a standalone app. A service worker caches the page, so once installed it
runs with Wi-Fi and mobile data switched off — Bluetooth doesn't need the internet.

## How it's built

One HTML file. No framework, no build step, no dependencies, no BLE library.

Android's `BluetoothGatt` permits exactly one outstanding operation, so every GATT call
goes through a serialized queue — without it a dragged slider fires dozens of writes that
silently do nothing. The brightness slider is rate-limited to 130 ms and ignores incoming
status for 600 ms after a drag, so a notification can't yank the thumb from under your
finger. Every control displays what the cube *reported*, never what was tapped, so a write
that gets clamped or ignored shows the truth.

## The BLE contract

Service `4e8f1a00-7c3b-4d5e-9f21-a1b2c3d4e5f6`, advertised as `RainbowCube`. The 128-bit
UUID costs 18 of the advertisement's 31 bytes, so the name travels in the scan response.

| Characteristic | UUID tail | Type | Values |
|---|---|---|---|
| mode | `…1a01` | u8 R/W/N | 0 rainbow · 1 greens/blues · 2 aqua/teal |
| brightness | `…1a02` | u8 R/W/N | 4–120, clamped by the firmware |
| wipe | `…1a03` | u8 R/W/N | 0 instant · 1 smooth wipe |
| autoCycle | `…1a04` | u8 R/W/N | 0 / 1 |
| status | `…1a05` | 8 B R/N | see below |
| command | `…1a06` | u8 W | 01 force change · 02 identify · 03 self-test · A5 reboot |
| fwVersion | `…1a07` | str R | |
| cycleLen | `…1a08` | u8 R/W/N | 2 or 3 palettes in the auto-cycle |

Status payload: `[0]` mode, `[1]` brightness, `[2]` wipe, `[3]` autoCycle, `[4]` flags
(bit0 transitioning, bit1 external antenna, bit2 three-palette cycle), `[5..6]` uptime
seconds little-endian, `[7]` frames per second.

Brightness floors at 4 rather than 0: if the cube goes black it could appear broken.
