# JARVIS iOS release checks

## Build and install

1. After approval, include the new untracked source and test files in the commit on `phase5-native-verify`. Exclude `supabase/.temp/` and local environment files. The unsigned workflow runs on a branch push and also supports manual dispatch.
2. Check the exact revision in **Actions > JARVIS Unsigned iOS IPA**. Verify Swift package resolution, compilation, packaging and artifact upload. The build needs the existing Supabase and GitHub configuration.
3. Download and unzip **JARVIS-unsigned-IPA**. Sign **JARVIS-unsigned.ipa** with the established signing tool, team, entitlements and device profile. Maintain the previous bundle ID and Keychain access group. Install over the existing build to retain the app container. Avoid uninstalling to resolve a signing mismatch.
4. Confirm the existing account, model status, conversation images, attachments and Dots survive launch. Verify sign-out and a second account do not expose the first account's conversation or draft.

## Keyboard and navigation

Run `npm run test:mobile` with local Chrome for the isolated Home screen. Set BROWSER_CHANNEL to msedge for Edge. The test uses a temporary Vite fixture, a synthetic top inset and resized Chromium windows. It does not run SwiftUI or simulate the iOS keyboard animation.

- On a small phone and a notched or Dynamic Island phone, test portrait and both landscape directions. Try Apple's keyboards with predictions, dictation, emoji, an installed third-party keyboard and hardware input.
- Open each selector and tap the composer. Confirm dismissal, retained input focus, caret and multiline draft. Rotate with and without the keyboard. Scroll long chats and code blocks. The header must stay below the clock, the document must stay stationary and send/stop must stay reachable.
- Repeat with an attachment, private chat, voice, an image dialog, a Dot conversation and account sign-in. Verify Settings, Dots, history, integrations, Computer and Phone Control, Video Studio and assistant routes. Check VoiceOver, Reduce Motion, large text and light/dark contrast.
- SwiftUI resizes the bridge for a docked keyboard. Inspect WKWebView bounds and safeAreaInsets in Xcode before changing CSS. A second keyboard-height subtraction would duplicate compensation. Verify the actual accessory bar on the target OS.

## Image checks and benchmark protocol

Use an authorized test account with sufficient credits. A successful generation consumes a credit. Do not assume quota RPCs are deployed. Local requests still require existing account verification and credit reservation. Normal account conversations sync prompts and image IDs. Image bytes stay in local storage unless an explicit cloud edit or export is requested.

1. Check the pinned SD 1.5 install before downloading anything. On a separate test installation verify download pause, background recovery, cancellation, file validation and relaunch.
2. Use seed 42, an empty negative prompt and the same prompt in each preset, for example *A blue ceramic teapot beside a sliced lemon, side view, soft window light, watercolor on ivory paper*. Record prompt adherence, composition, color, edge artifacts and texture at full size.
3. Use the image details for seed, pixels, steps and native seconds from pipeline setup through PNG save. Record end-to-end time separately. Use Instruments for peak memory and thermal state. Separate cold launch and repeated measurements. If credits permit, repeat at least three times per mode and compare medians. The table contains targets, with no device measurements yet.

| Preset | Steps | Guidance | Device / OS | Cold / warm seconds | Peak memory | Visual notes |
| --- | ---: | ---: | --- | --- | --- | --- |
| Fast | 12 | 6.5 | | | | |
| Balanced | 20 | 7.5 | | | | |
| High Quality | 30 | 7.5 | | | | |

4. Verify cancel during denoising releases the reservation. Retry after a network error, check low-memory handling and confirm regeneration chooses a new seed. Compare saved PNG, in-chat display, full screen, share sheet, library and relaunch.
5. Verify no Gemini request occurs for local mode, including on failure. Only test Gemini with a configured account and approved sample content. Check cloud edits with the intended reference and verify the displayed provider error when credentials or credits are unavailable.
