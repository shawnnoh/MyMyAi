# MyMyAI

**Free AI in my pocket**

[![Buy me a coffee](https://img.shields.io/badge/Buy%20me%20a%20coffee-PayPal-00457C?logo=paypal&logoColor=white)](https://paypal.me/shawnnoh)

We already carry more than enough hardware in our pockets. MyMyAI started from one question: can Gemma 4, running on that hardware alone, be a safe personal AI? And while we were at it, we wanted to put every one of those expensive sensors to work.

The other idea is that it is yours to shape. Almost everything about how it works can be customized: the prompts, the tool names and descriptions, which tools are on, the assistant's name and tone, what it remembers, and the rules for each chat.

MyMyAI is a personal assistant chatbot that downloads a Gemma 4 model sized for your device and runs it **entirely on the phone**. You talk to it, and it uses the phone's hardware (motion sensors, GPS, camera, flashlight, Bluetooth, NFC, Wi-Fi and more). Anything that leaves the device is shown to you first.

<p align="center">
  <img src="docs/screenshots/chat.png" width="23%" alt="Chat with a battery card and a remembered rule">
  <img src="docs/screenshots/compass.png" width="23%" alt="Compass panel guiding toward north">
  <img src="docs/screenshots/tools.png" width="23%" alt="Tools settings with on/off switches">
  <img src="docs/screenshots/api-confirm.png" width="23%" alt="Approval sheet shown before an API tool sends anything">
</p>
<p align="center"><sub>Illustrations drawn from the app's layout and English UI text, with sample content. They are not captures from a device.</sub></p>

- **No server.** After install, the only download is the model file.
- **No generated code.** The model can only call commands that are registered in the app, by name and arguments.
- **Customizable.** The defaults are plain Markdown files that you can export, edit and import from inside the app, without rebuilding it.
- **Local by default, external by choice.** General knowledge comes from the model. Phone facts come from real measurements through tools. The internet is used only through API tools that are off by default, need your own key where one is required, ask for approval on every call, and are logged.

Design decisions and principles are in [CLAUDE.md](CLAUDE.md) (in Korean).

## Download

Prebuilt files are on the [Releases page](https://github.com/shawnnoh/MyMyAi/releases/latest).

| Platform | File | Notes |
|---|---|---|
| Android (arm64) | `MyMyAI-0.9.0-android-arm64.apk` | Install it directly (allow installs from your browser or file manager). Not on Google Play. |
| Windows (x64) | `MyMyAI-Setup-0.9.0.exe` | The installer is not code-signed, so Windows shows an "unknown publisher" warning. |
| iOS | not available | Never built. It needs a Mac and an Apple developer account, and iOS apps cannot be installed from a downloaded file. |

The model is not included. On first run the app downloads Gemma 4 E2B (about 2.8GB) from Hugging Face. Each release lists the SHA-256 of its files.

## What is in it

**Chat**
- Multiple chats. The menu at the top left has the chat list and settings. The + at the top right opens a new chat, and End deletes the current chat and opens a new one.
- A new chat is saved only when you send the first message.
- Each chat has its own history and its own instructions (role, tone, topic). Memory (names, tone, saved notes) is shared across chats.
- Long chats are summarized so the history stays within the context window.
- The thinking process is shown as one line, and tool results are shown as cards.
- Small talk and knowledge questions take a light path with a short prompt and no tool list.
- Photo and file attachments. The model can see photos only after you download the vision file (mmproj).
- Memory: "remember that ..." and "from now on ..." are saved, and you can edit or delete them in Settings > Memory.
- Korean requests are translated to English by the same model before the main prompt. The answer comes back in the language you wrote in.

**Tools the model can call**

| Area | Commands |
|---|---|
| Direction and tilt | `compass_open`, `compass_read`, `level_open`, `level_read` |
| Sensors | `sensor_read` (accelerometer, gyroscope, magnetometer, barometer, light, proximity, sound level and more), `sensor_info` |
| Location | `location_read` (coordinates, speed, distance to saved places), `place_save` |
| Device | `battery_get`, `flashlight` (on, off, blink, SOS, Morse code), `camera_open` |
| Wireless | `ble_scan`, `nfc_read` (read only) |
| Calendar | `calendar_events` (read only) |
| Alerts | `alert_set` (timer, sensor condition, arriving at a place), `alert_cancel` (hidden from the model) |
| Other | `memory_save`, `sketch_draw` (vector and pixel drawings) |
| API tools (off by default, approval on every call) | `api_location_search` (OpenStreetMap addresses), `api_web_search` (Brave Search, then reads up to 3 top pages), `api_gpt_image` (OpenAI image generation and editing) |

Only the tools that match the request are put into the prompt, because small models choose worse when the tool list is long.

**Settings**
- **General:** model download and selection, language (Korean or English), units, and export or import of the default configuration files.
- **Tools:** turn each tool on or off and edit its name and description.
- **API tools:** turn on external tools and enter your own keys.
- **Sensors and permissions:** every sensor has a live value or a read screen. A tuner (note, Hz, cents) and a Wi-Fi signal screen are here too.
- **Memory:** view, edit and delete what the app has learned.

**Configuration as Markdown.** Prompts, tool descriptions, the default profile and settings live in four files under `src/config/`. To change a prompt, edit the Markdown, not the code. In the app, Settings > General exports each file and imports your edited copy; an imported file overrides the defaults section by section, and you can reset it at any time.

| What you can change | Where |
|---|---|
| System prompt rules, light-path prompt, translation rules and examples, summary prompt | `prompts.md` |
| Tool and argument descriptions | `tools.md`, or Settings > Tools |
| Tool on or off, the name the model sees | Settings > Tools |
| Assistant name, your name, tone | `profile.md`, or Settings > Memory |
| Translation, tool hints, direct run, tool rounds, history length, default language and units | `settings.md` |
| Saved rules and facts | Settings > Memory |
| Role, tone and topic for one chat | Chat settings |

Two things are fixed on purpose: you cannot add a new command without code, and you cannot remove the confirmation step from a command that needs one.

## Verification status

The test device is a Galaxy S26+ with Gemma 4 E2B.

- **Confirmed on the device:** install and model loading, chat, tool calls, location, the light chat path (faster answers), knowledge answers.
- **Not yet confirmed on the device:** multiple chats and draft chats, API tools and the approval sheet, translation speed, Wi-Fi signal screen, flashlight blink timing, tuner accuracy, drawing quality, the calendar module, configuration export and import.

Tool-call accuracy was measured on a PC by running the app's own TypeScript against the same model (about 95% for tool and arguments on a 225-sentence set). Tool results in that harness are simulated, so it is not a substitute for testing on the device.

The detailed log is in CLAUDE.md.

## PC version

`desktop/` holds a standalone PC version. It is an Electron window plus a bundled llama.cpp `llama-server`, which the app starts itself and talks to only on 127.0.0.1. It does not need Ollama. It reuses the phone app's `src/` (agent loop, prompts, tool selection, memory, chats, API tools, egress gateway) and replaces only the React Native and Expo modules.

- Tools on PC: memory, drawing, timer alerts and the API tools. Phone sensor commands are not registered.
- Measured on an i5-14450HX with 32GB RAM and no GPU: about 2 seconds to load E2B and about 21 tokens per second.
- Windows x64 only so far. The installer is unsigned and does not include the model.
- Not yet confirmed: photo attachments, the in-app model download, E4B, a GPU build, other operating systems.

How to run and build it is in [desktop/README.md](desktop/README.md) (in Korean).

## Android and iOS

Android is the main platform. **iOS support exists only as code and has never been built or run.** The iOS column is an expectation based on library support and OS limits.

| Feature | Android | iOS | Notes |
|---|---|---|---|
| Model runtime (llama.rn) | ✅ confirmed | ⚠️ expected | iOS uses Metal. Needs the `increased-memory-limit` entitlement, and 6GB devices are tight |
| Photo understanding (mmproj) | ✅ | ⚠️ expected | |
| Chat, multiple chats, memory | ✅ | ⚠️ expected | |
| Model download | ✅ | ⚠️ expected | iOS may pause it in the background |
| Accelerometer, gyroscope, magnetometer, attitude | ✅ | ⚠️ expected | iOS has the opposite accelerometer sign (handled in code) |
| Compass and level | ✅ | ⚠️ expected | |
| Barometer | ✅ | ⚠️ expected | |
| Step count | ✅ | ⚠️ expected | iOS needs the Motion & Fitness permission |
| Light sensor | ✅ | ❌ | Apps cannot read it on iOS. Brightness alerts are refused |
| Proximity sensor | ✅ local module | ❌ | On iOS it turns the screen off, so it is left out |
| GPS, distance to saved places, declination | ✅ confirmed | ⚠️ expected | |
| Microphone sound level | ✅ | ⚠️ expected | |
| Tuner | ✅ local module (Kotlin) | ⚠️ Swift written, never compiled | AVAudioEngine + YIN |
| Flashlight, blink, SOS, Morse | ✅ local module (Kotlin) | ⚠️ Swift written, never compiled | AVCaptureDevice torch |
| Camera, photo and file attachments | ✅ | ⚠️ expected | Recovering a photo after the picker is Android only |
| BLE scan | ✅ | ⚠️ expected | |
| NFC read | ✅ | ❌ (turned off) | iOS needs the NFC entitlement and a paid developer account |
| Wi-Fi signal and nearby list | ✅ local module | ❌ | iOS does not give apps scan results or signal strength |
| Calendar read | ✅ local module (Instances) | ⚠️ expected | iOS reads through expo-calendar |
| Battery | ✅ | ⚠️ expected | |
| Drawing | ✅ | ⚠️ expected | |
| Vibration alerts | ✅ patterns | ⚠️ simple vibration | iOS cannot control length or pattern |
| Alerts ("tell me when") | ✅ while the app is open | ⚠️ expected, while the app is open | |
| Full exit button | ✅ local module | ❌ hidden | Apple does not allow apps to quit themselves |
| Guessing my name from the device name | ✅ | ❌ | Since iOS 16 the device name is just "iPhone" |
| Build | Windows local or EAS | Mac or EAS iOS build | iOS needs an Apple developer account |

✅ implemented (only items marked "confirmed" were checked on the device; see the list above for the rest) · ⚠️ expected to work, not confirmed · ❌ not available

## Build

### Setup
```powershell
git clone https://github.com/shawnnoh/MyMyAi
cd MyMyAi
npm install
```

### EAS Build (cloud)
```powershell
npm install -g eas-cli
eas login
$env:EAS_NO_VCS = "1"
eas build -p android --profile preview
```
The free plan has a monthly build limit.

### Local release build (Windows)
You need the Android SDK, a JDK and CMake 3.31.6 (install it with the SDK Manager).

```powershell
npx expo prebuild -p android --no-install
```
Add these two lines to `android/local.properties`. Prebuild recreates the android folder, so add them again each time.
```
sdk.dir=C\:\\Users\\<you>\\Android\\Sdk
cmake.dir=C\:\\Users\\<you>\\Android\\Sdk\\cmake\\3.31.6
```
```powershell
cd android
.\gradlew.bat assembleRelease -PreactNativeArchitectures=arm64-v8a
```
- The SDK's default CMake 3.22.1 fails on the Windows 260-character path limit, so 3.31.6 is used.
- If only JS changed, run gradle again without prebuild.
- **Signing:** if `credentials.json` is in the project root (the key from `eas credentials`), the build is signed with the same key as EAS builds (`plugins/withLocalSigning.js`), so it installs over an existing install. Without it, the debug key is used. Key files (`credentials.json`, `credentials/`, `*.jks`) are in `.gitignore`. **Never commit them.**

## Layout

```
App.tsx                    startup: check the model, then setup or chat
modules/                   local native modules (Kotlin, some Swift)
  appexit  calendar  pitch  proximity  torch  wifi
plugins/                   Expo config plugins (local signing, camera without ML Kit)
desktop/                   PC version (Electron + bundled llama.cpp)
src/
  agent/      loop.ts (model and tool rounds), route.ts (light path), shortcuts.ts (direct run),
              toolSelect.ts (tools per request), capabilities.ts, memoryIntent.ts
  commands/   commands the model can call, registered with register()
  config/     default prompts, tool descriptions, profile and settings as Markdown
  registry/   command registry, tool list, dispatcher (validation, permission, time limit, log)
  engine/     LLMEngine interface and the llama.rn adapter
  models/     model catalog and download
  sensors/    sensor reading, flashlight blink, tuner, Wi-Fi, NFC
  geo/        magnetic declination (wmm.ts)
  draw/       drawing shape checks, default drawings
  memory/     profile and saved notes
  watch/      pending alerts
  attach/     photo and file attachments
  store/      SQLite (messages, chats, egress log, command log)
  privacy/    egress gateway (the only way out), permissions
  settings/   language, units
  ui/         chat, menu, chat settings, settings, sensor screens, live panels
```

## Adding a command

Create a file in `src/commands/`, call `register({...})`, and add one import line to `src/commands/index.ts`. Put its description in `src/config/tools.md`.
- A command returns a computed result, not raw values: "1.8° left-right, left side lower" instead of 500 samples.
- If the card alone is the answer, add a one-line `reply` to the result. The model is then not run again.
- Register irreversible commands (calls, sending, deleting) with `permission: 'confirm'`.

## Not there yet

- Database encryption (SQLCipher) and encrypted key storage
- Model file hash check on the phone (the PC version checks it)
- Voice input, contacts, calls, text messages and email
- A transparency center (the egress log is recorded, but the phone has no screen for it yet)
- Background alerts and skills (declarative recipes)

## Support

MyMyAI is free and open source. If it is useful to you, you can [buy me a coffee on PayPal](https://paypal.me/shawnnoh).

## License and credits

- App code: [Apache License 2.0](LICENSE). If you reuse or redistribute it, include LICENSE and [NOTICE](NOTICE) (for an app, in an about or licenses screen). NOTICE names the original author and the repository.
- Dependencies: React Native, Expo, llama.rn (llama.cpp), react-native-svg, react-native-ble-plx, react-native-nfc-manager. All MIT (react-native-ble-plx is MIT in package.json and Apache 2.0 in its LICENSE file). The list is in the app under Settings > General > About and open-source licenses. The PC version also uses Electron and llama.cpp (both MIT).
- Model: Gemma 4, Apache 2.0. It is not bundled; the app downloads it. Gemma is a trademark of Google.
- Address lookup results: © OpenStreetMap contributors (ODbL), only when the API tool is on.
- Magnetic declination: NOAA/NCEI World Magnetic Model 2025.
