# JARVIS iOS

This directory is the independent Capacitor iOS application. It owns the React source, styles, local providers, native Swift plugins, Xcode project, tests, and build configuration. It does not import `frontend/src`.

## Build from this directory

```powershell
npm install
npm run build
npm test
npx cap sync ios
```

Open `ios/App.xcodeproj` on macOS with Xcode to build and sign the native application. The native Swift plugins use Apple Foundation Models when supported by the OS/device and Apple Speech/AVFoundation services. The browser build cannot verify those native capabilities.

## What is available

- Dots: six role-prompted conversations using the selected provider; model availability is reported by the native provider instead of guessed.
- Skydive: sequential local-model work with real handoffs, cancellation, and locally saved results.
- Normal Chat: local conversation storage, streaming events from the native provider, cancel, and native speech recognition/output when permissions and the iOS runtime permit.
- Phone Control: accepts a private-LAN companion origin and opens the existing Windows companion page. Pairing and actual control happen there. The current companion uses local HTTP and a one-time code; this app does not represent that transport as encrypted or as a native paired session.
- Settings: provider status, local data controls, speech language, and six persisted appearance presets.

No Windows server is needed for local iOS conversations. Phone Control necessarily requires the companion PC to be powered on.

## Current limitations

`llama.cpp`/GGUF download and inference, native in-app remote control, encrypted end-to-end PC pairing, iOS camera gesture recognition, online research/connectors, file-aware coding tools, and native Xcode/iPhone verification are not implemented in this build. Do not treat those as available features.
