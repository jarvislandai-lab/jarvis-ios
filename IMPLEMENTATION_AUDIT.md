# JARVIS iOS implementation audit

Status is based on source inspection and tests available on this Windows host. “Tested” never means a real iPhone, native model, external connector, or paired PC was exercised unless stated below.

## Structure and build isolation

| Area | Status | Evidence / limitation |
|---|---|---|
| Independent project at `D:\Jarvis-Voice-Assistant\iOS` | Implemented | Own package lock, TypeScript/Vite config, `src`, native Xcode project, tests, and README. No source import points to `frontend`. |
| Five-tab navigation | Implemented | Dots, Skydive, Conversation, Phone Control, Settings; production assertion checks all five labels. Dots specialist sessions route separately from the general Conversation tab. |
| iOS web production build | Tested | `npm run build:ios`; separate bundle assertion passed. |
| Windows production build | Tested | `frontend\npm run build`; desktop-only assertion passed. |
| Native Xcode/iPhone launch | Not tested | Xcode and iOS Simulator are unavailable on this Windows host. |

## AI Dots

All six Dots share the native on-device provider and role-specific prompts. They are conversational specialists, not six independent tool runtimes.

| Dot | Current capability | Not implemented / not verified |
|---|---|---|
| Code | Local-model programming conversation | Project file access, multi-file edits, test execution, code tools, iterative test repair. |
| Research | Local analysis and synthesis | Online search, source collection, and citation verification. |
| Business | Local planning and analysis | External market data or independently verified financial research. |
| Security | Defensive security guidance | Local repository scanning, dependency audit execution, and machine security checks. |
| Computer Control | Explains iOS-supported action limits | Arbitrary iPhone app control and native paired-PC action execution. |
| Personal Assistant Dot | Chat-based planning; it now shares user-approved memory retrieval when a saved item matches | iOS reminder/calendar integrations and structured productivity tools are provided by the separate Personal Assistant module below, not by the Dot itself. |

All six Dots still share one provider and their role-specific prompts; their actual inference is not verified on this Windows host. Startup now calls the native capability and initialization bridge and requires a non-empty Foundation Models smoke-test response before showing the model as ready. The automatic recommendation is based on native capability data and does not invent GGUF downloads or model sizes. The requested 12-case real-model test matrix for each agent still requires a supported physical iPhone. No real model response is claimed by browser tests.

## Skydive and chat

The Conversation tab is a general JARVIS assistant and does not require selecting a Dot. It uses the shared configured provider, maintains recent turn context, stores multiple general conversations locally, and has conversation history, copy, regenerate, retry, and stop-generation controls. Dot chats remain distinct and use their role-specific prompts.

| Check | Result |
|---|---|
| Select specialists and run sequentially | Tested with a test provider; execution order and single-worker constraint asserted. |
| Pass earlier output to later specialist | Tested. |
| Report provider failure and stop later work | Tested. |
| Cancel without starting later work | Tested. |
| Save conversations and task history locally | Tested using an in-memory storage test double. |
| General Conversation route and separation from Dot routing | Tested with conversation route helper; Dot and general conversation map to distinct experiences. |
| Conversation context composition and history persistence | Context composition tested; persistence tested using an in-memory storage test double. |
| Speech transcript remains editable before sending | Implemented in the native transcription event flow; not exercised on iPhone. |
| Native speech recognition, voice output, pause/resume/stop | Implemented in Swift/Capacitor integration, not exercised on iPhone. |
| Response copy, retry, regeneration, stop generation controls | Implemented; full UI interaction not exercised on an iPhone. |
| Chat Liquid Glass and blue/violet ambient blobs | Implemented in iOS CSS with a 3:4 ambient shape and reduced-motion handling; visual screenshot comparison on an iPhone remains pending. |
| Real transcription / AI latency measurements | Not available in this host test; no invented figures are shown. |
| Long context, model switching, native cancellation under load | Not fully tested. |

## Phone Control and website automation

| Check | Status |
|---|---|
| Validate local companion origin and reject public/credential-bearing URLs | Tested. |
| Open existing Windows companion page | Implemented; requires PC service running and same private Wi-Fi. |
| Native in-app PIN pairing / authenticated session | Not implemented. |
| Encrypted transport | Not provided by existing companion; it serves local HTTP. Current UI explicitly warns about this. |
| PC action status, live preview, stop, voice/text command execution inside native tab | Not implemented. Use the existing companion page for supported interactions. |
| General website automation from native app | Not implemented. Existing desktop allowlisted actions remain in the Windows companion. |

The desktop pairing server has a single-use PIN, attempt caps, private-peer and host restrictions, and session authorization. This audit does not establish encryption: HTTP traffic on a shared LAN is not end-to-end protected. Do not expose its port publicly.

## Settings, connectors, and gestures

| Feature | Status |
|---|---|
| Persisted theme presets | Implemented: Deep Midnight, Blue Future, Violet Atmosphere, Cyan Glass, Liquid Glass, Minimal Dark. |
| Safe areas and reduced motion | Responsive CSS and reduced-motion rule present; device-specific visual verification remains pending. |
| Apple on-device model capability detection and initialization smoke test | Implemented in the Swift plugin; requires native iPhone validation. Ready state requires a non-empty Foundation Models response. |
| Automatic/manual model selection preference | Implemented and persisted. Current recommendation has one honest candidate: Apple Foundation Models when compatible; no alternate engine is bundled. |
| OpenAI, Google Gemini, DeepSeek, and Grok provider selection | Implemented in the iOS Settings model manager. Each provider requires the user's own key; cloud prompts are sent online and may incur provider charges. |
| Cloud key storage and model discovery | Implemented via native iOS Keychain storage and authenticated provider model-list calls. The model selector is populated from provider responses; selecting a model invalidates the prior verification until a real request succeeds. Native execution still needs iPhone/API-account verification. |
| Cloud provider inference for Chat, Dots, and Skydive | Implemented through one shared provider interface. Cloud requests are non-streaming in this implementation; no online model is marked verified until its test inference request succeeds. Physical iPhone and real API-key testing remain outstanding. |
| Ollama provider | Implemented as an optional native iOS client for a user-configured Ollama server: secure endpoint validation, installed model discovery, smallest-installed model suggestion, chat inference, cancellation. The Ollama host runs inference; this is not an iPhone-local Ollama runtime. Requires a running/reachable Ollama host and native iPhone testing. |
| Automatic recommendation for phone-local inference | Apple Foundation Models remains the automatic on-device recommendation when the native device reports compatibility. Ollama's installed-model suggestion is based on model size for that server connection, not iPhone RAM; it is labelled separately to avoid misleading device-fit claims. |
| Local model downloads / GGUF manager | Not implemented. Apple model storage is system-managed; llama.cpp provider reports unavailable and no model download is claimed. |
| OAuth connectors (Gmail/Calendar/GitHub/Drive) | Not implemented in the iOS project. |
| iPhone camera gestures / calibration / measured FPS | Not implemented; no fake recognition or FPS is displayed. |
| Remote mouse-speed slider | Not implemented; no authenticated native PC input channel exists to apply it. |

## Tests run

- `npm run build:ios` — passed; five-tab bundle, dedicated stylesheet, relative assets, and exclusion of desktop bundle/endpoints verified.
- `npm test` — 28 tests passed, 0 failed after the Assistant additions. Tests cover Skydive execution/handoff/failure/cancel, providers, conversation routing/context, voice state/text cleanup, recommendation honesty, companion URL validation, saved-memory retrieval, reminder parsing, document keyword/source retrieval, chunking, and local workflow approval/output. These tests do not prove native permissions or hardware behavior.
- `npm run typecheck` — passed after the latest changes.
- `npm run build:ios` — passed; production iOS bundle assertion confirmed five tabs, dedicated mobile styling, and no Windows app bundle/endpoints.
- `npx cap sync ios` — passed after the final production build.
- `npm audit` — 0 vulnerabilities after pinning the transitive `plist` override to 5.0.1.
- `frontend\npm run build` — passed before migration; Windows desktop bundle assertion passed.
- Real Apple Foundation Models inference, speech recognition/TTS, Ollama server connection, cloud API inference, camera, companion network pairing, connectors, Xcode/Bitrise archive, and iPhone runtime remain untested. Native Swift code cannot be compiled or exercised with Xcode on this Windows host.
- Personal Assistant local storage and pure data helpers are covered by Node tests. PDF/DOCX extraction, file-provider selection on iOS, library quota behavior, live AI document answers, native notification scheduling, EventKit access, and any scheduled automation remain untested or not implemented as labeled above.

## Multilingual voice update

| Feature | Status |
|---|---|
| Conversation language instruction | Implemented for general chat and Dot prompts: ask the configured AI to follow the latest user language (Armenian, Russian, or English), retain context, and handle switches. This is prompt guidance; language quality depends on the selected AI model and is not verified as fluent. |
| Speech locale and offline availability | The native plugin now reports the iOS Speech locale list and each requested language's availability and `supportsOnDeviceRecognition` value. Recognition remains offline-only; locales that require Apple network recognition are reported but not silently used. `Automatic` selects a supported offline locale from iPhone language preferences, not from speech before transcription. |
| Language-matched speech output | Uses `NLLanguageRecognizer` on the generated response and selects the highest-quality installed `AVSpeechSynthesisVoice` for Armenian, Russian, or English when present. The installed voice list and quality are discovered from iOS; voice name, rate, and preview are configurable. No neural streaming TTS is added; this uses iOS speech synthesis. |
| Armenian/Russian support verification | Runtime capability detection is implemented, but this Windows host cannot report the user's iPhone locale list or listen to real conversations. Armenian/Russian STT and TTS quality and language switching remain unverified on a physical iPhone. |
| Regression tests | `npm test` has 28 passing tests, including multilingual prompt guidance, voice-setting persistence, memory retrieval, reminder parsing, knowledge retrieval, and existing voice state and output cleanup checks. Native locale detection and voice selection require iPhone runtime validation; these tests do not prove real speech quality. |


## Free hybrid voice engine assessment

This section reflects the current source tree and the available Windows host. No audio-language benchmark or native iPhone run has been performed. Package and model documentation is not treated as a test result.

| Engine | Documented capability | JARVIS status |
|---|---|---|
| Apple Speech | Installed iOS exposes supported locales and `supportsOnDeviceRecognition`. The app currently requests offline recognition and refuses a locale that iOS cannot process on-device. “Automatic” follows preferred iPhone languages; it does not identify the voice language. | Existing native fallback implemented; device locale list and real audio accuracy unverified. |
| WhisperKit | Argmax's MIT-licensed Swift SDK supports on-device Core ML Whisper, incremental audio, multilingual models, and model download. Its model list distinguishes multilingual variants (`tiny`, `base`, `small`) from English-only variants (`tiny.en`, `base.en`, `small.en`). Docs recommend `large-v3-v20240930_626MB` for maximum multilingual accuracy. Model-specific tokenizer/configuration remains the compatibility source of truth. | Evaluated, not integrated in the app. The app has no WhisperKit package reference, model manager, or Whisper transcription path. Integration was not safe to claim without Xcode package resolution and native compilation; those tools are unavailable on this host. |
| Argmax TTSKit | Open-source Swift SDK provides on-device Core ML Qwen3-TTS. Documented languages include English and Russian, not Armenian; documentation requires iOS 18 for TTSKit. | Evaluated, not integrated or auditioned. Keep the existing AVSpeechSynthesizer path until an iOS 18+ native build and physical-device voice test can validate an optional neural engine. |
| Piper | Open-source neural TTS runtime; individual voice model licenses vary and must be checked per model. This repository does not bundle Piper or its models. | Not integrated; no iOS build/runtime or Armenian model was verified. |
| RHVoice | Open-source speech synthesizer with Russian and English voices; its documented platform support does not establish a supported native iOS integration, and the project is GPL-2.0. | Not integrated. No iOS packaging or actual voice preview was verified. |

Primary sources: [Argmax Open-Source SDK README](https://github.com/argmaxinc/argmax-oss-swift) (SwiftPM setup, WhisperKit model variants, TTSKit language list and platform notes), [Piper](https://github.com/OHF-Voice/piper1-gpl), and [RHVoice](https://github.com/RHVoice/RHVoice). The Windows host has no `xcodebuild` or `swiftc`, so native Swift and SwiftPM dependency resolution cannot be validated here.

### Current processing and capability boundary

- Current iOS recognition is Apple Speech with `requiresOnDeviceRecognition = true`; it is device-local when that locale is available. There is no WhisperKit path and no cloud speech path in the app.
- Current speech output is `AVSpeechSynthesizer` with installed iOS voices. Voice inventory/quality is read from the device at runtime; there is no bundled neural voice model and Armenian output is not claimed without an installed voice.
- Text AI provider selection remains separate from STT/TTS. No audio is sent to the selected text provider by the current recognition flow.
- The app cannot currently auto-detect the spoken language before recognition. It selects a locale from the explicit override or iPhone preferred-language settings; generated text language selection uses NaturalLanguage framework detection.
- No speech performance, WER, battery, memory, or pronunciation figures are available. They require a physical iPhone and a licensed, representative test set.

### Physical iPhone validation checklist

1. Install the iOS app from a Mac Xcode build on the target iPhone and grant microphone/speech permissions.
2. Open Settings > Voice and record the reported Apple Speech availability and on-device capability for `hy-AM`, `ru-RU`, and `en-US`.
3. Test short and long spoken prompts, follow-ups, language switches, mixed-language phrases, noise, and interruption separately for each locale. Save corrected reference transcripts and calculate WER; do not infer support from the locale list alone.
4. Preview each exposed Armenian, Russian, and English system voice and record actual availability, voice identifier, quality tier, intelligibility, and pronunciation judgments.
5. Repeat offline with airplane mode enabled; document which exact locale and voice continue to work.
6. If WhisperKit is added in a later Mac/Xcode change, verify model download progress, storage, cancellation/removal, initialization, detected language, real inference, memory, thermal behavior, and multilingual fixtures on the device before advertising it as ready.

## Personal Assistant modules added after the voice audit

The four provided references were mapped as follows: screenshot 1 informs the assistant greeting/orb/tool hub; screenshot 2 informs task priority, due-time, completion, and briefing cards; screenshot 3 informs the connected automation-node surface; screenshot 4 informs the document repository, search, and source-answer flow. The new hub uses the existing dark JARVIS shell with olive accent on its welcome surface, purple/blue glass task cards, and green workflow nodes. It is not a pixel-level recreation of the references.

| Area | Implemented now | Limits |
|---|---|---|
| Navigation | Added a Personal Assistant hub reachable from Home and Actions. Existing Home, Dots, Chat, Actions/Phone Control, and Settings navigation remains. | Hub is a nested surface, not an additional bottom tab. |
| Persistent memory | Explicitly save/edit/delete preferences, facts, and instructions; search locally; retrieve matching saved memory into chat context. | Uses versioned `localStorage`, not encrypted database storage. No automatic summarization or memory extraction. Cloud/Ollama context is sent only after a confirmation prompt when matching memory is included. |
| Tasks and reminders | Create/editable structured task fields (title, details, category, priority, due time, subtasks), toggle subtasks/completion, delete, and parse the English `Remind me tomorrow at 9 AM to ...` pattern. | Data persists locally. No iOS notification scheduling, repeating reminders, or notification-permission bridge. Natural-language parsing is intentionally narrow. |
| Daily briefing | Shows device-local date/time zone, open tasks, and saved notes; can ask the existing native TTS path to read a summary. | Calendar, weather, and news omitted. TTS capability depends on iPhone runtime. |
| Notes | Create, search, edit, and delete local notes. | Voice-to-note intent is not automatically parsed; users can dictate through existing voice input only where their iOS recognition locale is available. |
| Automation | Save and delete workflow definitions; review/approve creation; manually execute the implemented read-only actions against actual saved tasks or notes; show result and run timestamp. | Daily/weekly/monthly/once schedules are saved as descriptions only and remain disabled. No BackgroundTasks or notification scheduler. No write, email, file, or external command actions. |
| Knowledge Center | Import selectable PDF, DOCX, TXT, Markdown files; extract text locally, chunk it, keyword-search actual chunks, and pass matching excerpts into the existing provider request with filename/page references. Scanned PDFs fail with an explicit OCR-unavailable error. | Search is keyword overlap, not semantic vector search. No local embeddings or OCR. Data is in `localStorage` with WebView quota limits; large libraries can fail storage. Cloud/Ollama excerpt use requires a per-request confirmation. |

The `assistant-data.ts` module holds typed persistence/retrieval helpers. `knowledge-import.ts` uses PDF.js text extraction and Mammoth DOCX text extraction. The interface uses the existing provider service for document questions, existing native voice output for briefing playback, and the existing Actions route. No native Swift API was added, so Xcode signing/permission behavior was not changed.

### Added dependencies

- `pdfjs-dist` — local selectable-text PDF extraction. Scanned page OCR is not included.
- `mammoth` — local DOCX raw-text extraction.

Both dependencies are loaded dynamically from the document-import path so ordinary chat does not pay their startup cost. The PDF parser chunk is about 508 KB minified (about 156 KB gzip) in the current web build. Imported data and extracted text remain local until the user confirms sending retrieved excerpts to a remote provider.

### New regression tests

Four tests cover explicitly saved memory persistence/retrieval, reminder date/time parsing, document search source/page references, chunk sizing, and read-only workflow output/approval checks. They use local test data and do not imply native permissions, scheduled notifications, semantic search, or physical-device validation.

## Experimental local owner-authentication foundation

| Area | Implemented | Not implemented / limitation |
|---|---|---|
| Native launch gate | SwiftUI creates `CapacitorView` only when native state is `authenticated`. Locked, in-progress, and error states show a native screen. Backgrounding locks and removes the WebView from the SwiftUI hierarchy. | No identity model or liveness/PAD model is installed. The service cannot produce verified evidence, so the WebView remains unavailable. This deliberately fail-closed build cannot currently be used past the lock screen. |
| Camera and Vision | Native AVFoundation front-camera permission/session/capture; Vision face landmarks; one-face, in-frame, size, pose, and sampled luminance checks. Camera work is throttled and late frames are discarded. | These are framing/quality checks only. They do not identify a person, prove liveness, or resist print, display, or replay attacks. Physical iPhone behavior is not tested. |
| Enrollment | Native live-camera quality-check flow. A still photo is never accepted as enrollment. Captured frames are not written; absent verified models cause the flow to end in error. | No owner template is created. Identity matching, PAD, and protected re-enrollment are not implemented. |
| Keychain preparation | Added AES-GCM sealing and Keychain helpers using `WhenUnlockedThisDeviceOnly`, with a separate Keychain-held 256-bit key and deletion helper. | The vault is not used by enrollment/authentication. No biometric data was written. Keychain protection does not encrypt all app storage. |
| React boundary | No Capacitor auth plugin or React authentication setter exists. SwiftUI owns the WebView mount condition; URL/activity routing is ignored while locked. | Native gate behavior has not been runtime-tested on iOS. |
| Native tests | Added an XCTest target with six native state/gate tests. Four Node source-contract checks cover the WebView gate, fail-closed model state, absence of a React bypass, and native camera/Keychain wiring. | XCTest did not run because this Windows host lacks Xcode and `swiftc`. Node source checks do not compile Swift or prove native runtime behavior. |
| Models and licenses | No model files or external biometric dependencies were added. | Recognition/PAD models, verified weight provenance and licenses, checksums, calibrated thresholds, attack testing, and real-device security measurements are missing. The feature remains experimental. |

### Owner-authentication validation

- `npm test` — 32 tests passed, 0 failed after adding four source-contract tests. This is Node validation only.
- `npm run typecheck` — passed.
- `npm run build:ios` — passed; web bundle generated. Vite reported its existing large-chunk advisory.
- `npx cap sync ios` — passed.
- `git diff --check` — passed with no whitespace errors.
- Native Xcode compilation and XCTest execution — unavailable on this Windows host; no native compile success is claimed.
- Owner, impostor, print, phone-display, replay-video, lighting, occlusion, camera-denial, background/reopen, storage-failure, and repeated-attempt tests — **NOT VERIFIED** on a physical iPhone.

The supplied HEIC photos were not copied into the repository or app bundle, converted into templates, uploaded, or used as enrollment data. A future model-backed implementation must perform live enrollment on the iPhone.
