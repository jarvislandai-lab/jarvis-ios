# JARVIS iOS upgrade and verification

Branch **phase5-native-verify** · base **db7a2d7** · local working tree, including the resumed work. No push, commit, Supabase deployment or change to real accounts. The pre-existing supabase/.temp/ directory was left alone. This is a development build pending Apple-platform testing.

## How to read this inventory

**Fully implemented** means the listed behavior has a connected code path in this workspace. It does not certify a release. **Partially implemented** identifies narrower coverage. **Requires native iOS integration** includes implemented bridges that still need an Apple build and device verification. **Requires backend infrastructure** and **Requires an external provider** mean the client alone cannot supply a result. **Missing** identifies capabilities without a working path. The audit covers the reachable feature groups and selected end-to-end flows. It does not establish that every control and permutation has been exercised.

## Settings, dashboard and sign-in inventory

| Capability | Status | Implementation and limits |
|---|---|---|
| Email login, AutoFill hints, visibility, form errors and retry | Fully implemented | Supabase email and password, guarded submissions, bounded wait, no password persistence by the UI. |
| Registration, full name, confirmation and strength meter | Fully implemented | Local validation, Supabase signup, verification and resend actions. Delivery depends on Supabase email settings. |
| Reset request, new password, change password and email change | Partially implemented | Supabase recovery event and updateUser. Test redirects, PKCE and both inboxes on the configured project. Email verification requirements are server settings. |
| Session restore, expiry, refresh and logout | Partially implemented | Supabase persistence and auto-refresh, native Keychain and browser sessionStorage, logout here or revoke other refresh sessions. Live expiry, cold deep links and network races need testing. No biometrics. |
| Social sign-in | Requires an external provider | Only allowlisted Apple or Google buttons via VITE_AUTH_PROVIDERS. Do not configure until the matching provider and redirect work. No invented legal links. |
| First-use tour | Fully implemented | Optional for a newly registered account on this device. Theme, language and style choices, continue or skip. No forced tour on an existing account. |
| Profile header, greeting, verification, name editing | Fully implemented | Reads current user, handles malformed names, updates display name through Supabase. |
| Change or remove device avatar | Fully implemented | Sized JPEG from PNG, JPEG or WebP up to 8 MB, stored for this account locally. |
| Transfer private account picture | Requires backend infrastructure | Optional owner-only table and explicit upload, restore and remove controls. No public URL, picture or private instructions in token metadata. |
| Permanent account deletion | Requires backend infrastructure | Optional Edge Function and UI gated off. Typed confirmation and second prompt. Server checks current user, verified claims and recent sign-in. No live deletion test. See rollout below. |
| Dashboard activity and navigation | Partially implemented | Counts loaded chats, saved images, tasks, Dots and SD installation. Opens chats, recent image sources and task list. Completed-task links open the list, not a specific task editor. No fabricated account analytics. |
| Image credits | Requires backend infrastructure | Existing quota RPCs supply remaining credits and control reservations. Account service must be online even for local inference. |
| Plans, purchases, subscriptions, text usage and upgrade | Requires backend infrastructure | No authoritative billing or text-usage service in this project. Unavailable state, no simulated entitlements. |
| Memory enable, add, view, remove, clear | Fully implemented | Explicit memories scoped by user. Off blocks writes through the memory form and automatic use and learning in chat. Existing records remain until cleared. Deliberate feedback is separate. |
| Custom instructions and preferences | Fully implemented | Instructions stay on device and are included in regular provider prompts. Clear memories and instructions requires confirmation. Independent tasks, notes, documents and Learning records are not erased. |
| Reply language, tone and detail | Fully implemented | Applied to general chat. Explicit save and restore of just these three fields via Supabase user metadata. Device-specific settings stay local. |
| UI languages and typography | Partially implemented | English, Armenian and Russian core labels and recognition. Remaining settings, secondary workflows, help, errors and specialist labels include English. |
| Light, dark, system and legacy themes | Fully implemented | System media listener and stored preference. Common surfaces use contrast-aware tokens. Test all legacy palettes and system changes on iPhone. |
| Text scale, contrast, reduced motion | Partially implemented | iOS body font and adjustable scale of 100–160%, motion handling in CSS and canvas, larger focus and touch targets. Some legacy fixed-size controls remain. VoiceOver and maximum accessibility categories unverified. |
| Haptics | Requires native iOS integration | Optional light button feedback through Capacitor Haptics. |
| Voice selection, preview, language, speed, automatic playback, interruption, microphone | Requires native iOS integration | Real voice inventory and speech plugin, automatic or explicit recognition locale. Voice conversation and Settings now share speed. Permission on use. Locale support depends on installed voices and on-device recognition. |
| Automatic model selection and default provider | Partially implemented | Automatic selects Apple Foundation Models. Manual providers persist per account. No silent cloud fallback, cost-based routing or universal model compatibility claims. |
| Provider status, key management, model list and inference test | Requires an external provider | OpenAI, Gemini, Claude, DeepSeek, Grok and optional Ollama server. Native Keychain entry per provider and user. Actual model test separate from presence of key. |
| Reasoning effort, GGUF runtime | Missing | No supported cross-provider reasoning parameter or bundled llama.cpp runtime. |
| Image model, default quality and model storage | Requires native iOS integration | Default local SD 1.5, explicit Gemini selection per operation. Model status, available disk, review license, install, progress, cancel and remove. Presets use 12, 20 or 30 native steps. |
| Notification permission and scheduled tasks | Requires native iOS integration | iOS authorization, dated one-time reminders, disable and cancel existing reminders, re-enable future reminders. Re-enabling does not recreate cancelled alarms. |
| Task completion and download alerts | Requires native iOS integration | Opt-in completion alerts without task title. Device-wide verified download notification is distinct from installation. Foreground notification presentation depends on iOS. |
| History, temporary mode, export and deletion | Partially implemented | Loaded history only, up to 100 rows. JSON export includes messages and image references, excludes binary content. Clear loaded history and individual delete need the account service. |
| Diagnostics, version, storage, cache | Partially implemented | App build, connectivity hint, web storage estimate, available disk where reported, copy redacted diagnostic summary, clear stale temporary chat exports. No general cache purge or support endpoint. |

## Chat, intelligence and tool inventory

| Capability | Status | Implementation and limits |
|---|---|---|
| New, rename, search messages and titles, pin, unpin, delete | Fully implemented | Search operates on loaded history. Delete is confirmed and scoped. |
| Archive, restore, notebook assignment and filtering | Fully implemented | Per-account device organization only. Enter a notebook name to create or move, clear the name to remove. |
| Conversation sync, draft and interrupted-turn recovery | Partially implemented | Per-account local history merged with server by timestamp. Changed rows only, serialized saves and deletes. Multiple text drafts, last active draft restoration, interrupted empty assistant placeholders excluded. No distributed tombstone protocol, full history pagination or resumption of an interrupted provider stream. |
| Copy, select, share, edit, branch, feedback | Fully implemented | Selectable text, clipboard with fallback, platform share when available, edit in a new text branch, explicit feedback stored in Learning. Branches omit generated images and file payloads. |
| Stop, retry, regenerate | Partially implemented | Abort signal, native cancellation, retained partial text, reuse last user message, guarded side effects and image review. A provider already completing work may still bill it. |
| Markdown, code, equations, tables, links | Fully implemented | Lazy Markdown, GFM, KaTeX, syntax highlighting for recognized languages, copy code, horizontal table scrolling, HTTP(S) links. Remote Markdown images do not auto-load. |
| Stream rendering | Partially implemented | Coalesced animation-frame updates and plain text while streaming. Rich render after completion. Provider bridges returning one final response do not simulate tokens. |
| Composer, model and Dot menus, follow-ups | Fully implemented | Multiline textarea, voice and image actions, manual Dot or Auto, temporary toggle, send and stop, contextual follow-up prompts. Physical iPhone keyboard pending. |
| AI routing and context | Partially implemented | Explicit tool intents, localized rules, specialist prompts, recent 10 messages, relevant memories and document excerpts. No claim of autonomous execution. |
| Task creation, lists and reminders | Partially implemented | Explicit add/create task with confirmation, list open tasks, dated reminders, editing, priorities, subtasks and completion. Repeating reminders and unattended workflow scheduling are unavailable. |
| Attachments, validation, preview and removal | Partially implemented | Photos, camera, Files, images, document text and video clips. Limits include four images, four documents, 8 MB per image, 20 MB per document, 40 MB per video, 48 MB per conversation and 96 MB aggregate attachment storage. Local progress by file, cooperative cancellation, reselect to retry. No separate resumable upload or invented network percentage. |
| Text and document analysis | Partially implemented | TXT, Markdown, PDF, DOCX, CSV, JSON, XLSX, XLS and PPTX extraction. Native Vision for scans, page-aware library chunks. Chat text is capped at 30,000 characters per file. Legacy DOC/PPT rejected. |
| Vision, live speech and video editing | Requires native iOS integration | Explicit provider vision support checks. Native microphone conversation and approved AVFoundation edit plans, separate MP4 output. No arbitrary video-understanding claim. |
| Uploaded audio transcription and general video analysis | Requires an external provider | Not wired. Live microphone speech and supported native edits are separate workflows. |
| Image generation and library | Requires native iOS integration | SD 1.5 model, prompts, optional seed and negative prompt, real progress, cancellation, variants, per-account persistence, paged gallery, full viewer, save and share. Native images require device verification. |
| Image editing | Requires an external provider | Explicit Gemini edit with references. No local image-to-image path. No upload for a request selecting local inference. Ordinary chat history sync may include the text prompt. |
| Web research | Requires an external provider | No live in-app search results service. User can provide source text. Opening an external search is not evidence of completed research. |
| Notes, personal assistant, briefings, knowledge and workflows | Partially implemented | Account-local data, manual workflow execution and explicit task/notes operations. Scheduled workflow definitions do not imply background execution. |
| Learning and response feedback | Partially implemented | Account-owned outcomes and approval/rollback of strategy versions. Optional sync needs the Learning RPCs. |
| Skydive team | Partially implemented | Sequential Dot handoffs through selected provider. No human multi-user collaboration backend. |
| Device commands and Phone Control | Requires native iOS integration | Supported iPhone actions only. Phone Control opens a validated private-network companion address. The browser page handles pairing, not an authenticated in-app remote session. |
| Windows Computer Control | Requires backend infrastructure | No authenticated Windows session. No PC execution success reported. |
| Connections | Partially implemented | Verified AI provider status, optional read-only GitHub profile connection, workspace tools. Catalog-only entries identify missing connectors. |

## Defects found and repairs

- Repaired damaged strings and language handling, replaced inconsistent surface typography and spacing, improved themes, focus and motion preferences. Removed a stretched Dot decoration, tiny captions and low-contrast text. Fixed an attachment removal target that looked available but failed real pointer input.
- Reworked sign-in, signup, recovery, optional introduction, account menu, profile/activity dashboard, settings, chat, drawer, message tools and images. Updated shared layout and controls across Dots, assistant, notes, scheduled tasks, library, learning, team, model management, connections, phone, video and voice. The Computer Control experience is a Dot and limitation response, not a separate connected desktop.
- Separated previously shared device records, API keys, selected providers, attachment keys, drafts, learning and assistant data by account. Prior device-wide cloud keys remain untouched and must be re-entered for each account. Unowned legacy assistant data stays preserved without automatic reassignment. Legacy attachment migration only claims records matching unique local history.
- Fixed stale account callbacks, duplicate submissions, racing attachment loads, listener cleanup, session loading timeouts, malformed settings and history, stale model verification, duplicated provider model lookups and unbounded resume requests. React error recovery offers reload. Voice output and registration failures require further native testing.
- Removed whole-history uploads after every change. Skipped temporary and empty responses, serialized changes with deletion, added visibility and online flush, and preserved text branches without duplicating media IDs. Server pagination, different-device deletion reconciliation and storage exhaustion remain risks.
- Prevented temporary documents, generated images, memories and instructions from entering normal persistence paths. Video import and task access require regular chat. Temporary mode is not an anonymous network session. Providers, credit reservations, manually shared files, OS caches and user-initiated device actions have separate privacy boundaries.
- Fixed image library state overwriting the current conversation, unnecessary full-picture reads for dashboard counts, secondary native PNG copies, eagerly decoded hidden viewer images, and sharing that left extra permanent exports. Existing unowned native files were not purged. New share files use cache and cleanup. Selected Gemini edits now receive pending image references.
- Corrected task completion bypassing reminder cancellation and stale status on edit/reopen, reminder time validation, voice speed divergence, and a missing Phone Control route. Improved file cancellation, PDF worker teardown, bounded OCR canvas dimensions and eliminated a redundant DOCX parse.
- Hardened private LAN host validation and scoped Keychain lookups. Supabase PKCE and session storage remain in place. Local chat and assistant data use web storage and IndexedDB, not a separate encrypted database. The app does not provide end-to-end encryption. Network providers receive the content selected for their request. Use only trusted networks for HTTP companion/Ollama endpoints.

## Model evaluation

The installed pipeline uses Apple's Swift StableDiffusionPipeline, CPU and Neural Engine compute units, memory reduction, resource unload, seed and negative prompt, pinned assets and integrity checks. Local generation requires more than 2.75 billion bytes of available memory at the current guard. That guard is not proof against iOS memory termination. The existing model package does not include the optional SafetyChecker. This remains a release concern. No model weights, licenses or presets were switched without validation.

| Option | Evidence and decision |
|---|---|
| SD 1.5 split_einsum | Keep the existing approximately 2.14 GB download and CreativeML Open RAIL-M license review. No new speed, quality or memory measurement on hardware. |
| SDXL base | [Apple's Swift and conversion guidance](https://github.com/apple-aiml-research/ml-stable-diffusion) recommends memory management and gives mobile conversion guidance including split attention and 768px output. The [Core ML XL model card](https://huggingface.co/apple/coreml-stable-diffusion-xl-base) lists Open RAIL++ and the [file listing](https://huggingface.co/apple/coreml-stable-diffusion-xl-base/tree/main) includes a roughly 7 GB archive. Needs an XL pipeline, new verified asset manifest, encoder and decoder integration, license review and per-device testing. No switch. |
| SDXL Turbo | [Stability AI's card](https://huggingface.co/stabilityai/sdxl-turbo) describes one to four inference steps with different guidance and a commercial licensing review. That is not a phone latency or memory benchmark. No verified mobile artifact or tested compatible pipeline here. |
| LCM-LoRA for SD 1.5 | [Adapter card](https://huggingface.co/latent-consistency/lcm-lora-sdv1-5) lists Open RAIL++ and two to eight steps with a dedicated scheduler. Needs a licensed fused conversion, appropriate guidance and new verification. Reducing the current scheduler's step count alone would not implement it. |

For a fair evaluation, compare fixed prompts and seeds for faces, typography, composition, low light, multilingual subjects and fine detail. Record model artifact bytes, peak resident memory, cold and warm latency, cancellation latency, energy and thermal state per device. Compare image adherence and artifacts blind. Do not infer speed from the number of diffusion steps.

## Optional backend rollout

1. Verify the existing project migrations for conversations, quota and Learning in a disposable environment. This run used no live project operations. Configure permitted verification and recovery redirects, including the registered app callback. Validate delivery with disposable users.
2. For private avatar sync, review and apply **202612260002_private_profile_pictures.sql** in staging. Test two owners, anonymous denial, update and deletion before enabling **VITE_JARVIS_PRIVATE_PICTURES=true** in a client build. This follows [Supabase row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security).
3. Review **supabase/functions/delete-jarvis-account** separately and deploy only after checking data retention, cascades, third-party storage and all other applications sharing the Auth project. This deletes the Supabase Auth user for the entire project. It must remain disabled in shared environments unless that scope is intended. [Supabase admin deletion](https://supabase.com/docs/reference/javascript/auth-admin-deleteuser) uses a server-only credential. The function checks [authentication method timestamps](https://supabase.com/docs/guides/auth/jwt-fields), subject, authenticated role and typed confirmation. Verify JWT enforcement, failures and actual deletion with disposable users. The server opt-in is **JARVIS_ALLOW_ACCOUNT_DELETION=true** and the separate client opt-in is **VITE_JARVIS_ACCOUNT_DELETION=true**. Never put admin credentials in a Vite variable. No live account was deleted.
4. Check local cleanup on sign-out and deletion separately. Logout preserves account-scoped offline data and existing scheduled notifications may remain on the device. Deletion cleanup is best effort. Old exports, backups, copies on other devices, legacy unowned records and third-party provider data may remain. Do not describe the workflow as a complete remote wipe.

## Apple build and device gates

The project targets iOS 16.2 with Swift 5 language mode, Capacitor SPM and a pinned Apple ml-stable-diffusion 1.1.1 dependency. Reviewed Swift source, bridge names, model call signatures, target membership and package wiring. Windows has no Xcode, Apple SDKs or Swift compiler here. Capacitor synchronization does not type-check Swift. Use the existing .github/workflows/ios-unsigned.yml after explicit authorization to push, or resolve the App scheme in ios/App/App.xcodeproj on macOS and build unsigned Release for generic iOS. Verify deployment constraints of all plugins and the SDK conditional Apple Intelligence paths. A signed build is needed for the following device checks.

- [ ] Clean install and upgrade over a copy of prior data. Cold and warm launch, no network, expired and revoked session, foreground refresh, wrong password, interrupted signup, resend, verification, recovery link, password and email update, logout and account switch.
- [ ] Two accounts with distinct provider keys, private avatars, local memories, tasks and clips. Test stale network callbacks, offline edits, restore and delete, quota failure, full disk, unavailable Keychain, cancellation and reconnect. Test deletion only in an isolated project with expendable accounts.
- [ ] Smallest supported phone, standard and Max, portrait and landscape. Open and dismiss the software keyboard repeatedly. Try dictation, hardware keyboard, AutoFill, multiline Armenian/Russian text, emoji, long URLs, model and Dot menus, image dialog, multiple attachments and generated images. Check status bar, home indicator, scrolling and focus return.
- [ ] VoiceOver traversal, modal trapping, focus order, large Dynamic Type categories, Bold Text, contrast, reduced motion, haptics off, system light/dark changes and largest custom text size. Check secondary and untranslated screens.
- [ ] Long streaming chat with scroll-back, stop then retry, rapid submit, switching Dots and providers, failed and slow network, background, lock screen, incoming calls, headphones, speech barge-in and language/voice availability.
- [ ] Camera, Photos limited access, denial and revocation. Text and scanned PDFs, corrupt files, DOCX and large workbooks. Import and cancel video, approve and play a real export. Verify original clips remain unchanged.
- [ ] Reminder permissions, completion and reopen, disable and cancel, crossing time zones, background download alerts. Test Wi-Fi loss, low storage, relaunch during model install, checksum failure, removal, memory pressure, generations for all presets, share sheet, credits and cancellation.
- [ ] Temporary mode with attachments, OCR, generated images and account switch. Inspect app containers, IndexedDB and the test backend. Confirm no silent cloud inference. Test disconnected Windows companion behavior and rejected public hosts.
- [ ] Instruments on supported phones for startup, scrolling and streaming frame times, memory, energy and temperature. No physical FPS or crash-free claim.

## Verification results

| Check | Observed result |
|---|---|
| npm test | 152 passed, 0 failed, 0 skipped. Includes service tests, mocked providers, fake IndexedDB and static contracts. Static bridge assertions do not execute Swift. |
| npm run typecheck | Passed with no TypeScript errors. |
| npm run test:account | Passed in Chrome with isolated Supabase HTTP fixtures. Failed and successful login, reset email request, signup with duplicate submission, resend, skip and reload, profile, dashboard, history and Markdown, branching, preference save/restore, local task creation, draft reload, attachment removal, temporary document isolation, logout and account switching. No real email or network-provider assertions. |
| Route layout checks | At 375 × 740, horizontal scroll-width excess was 0 px on Library, Scheduled, Videos, Images, Dots, Notes, Connections, Phone Control and Team workflow. Settings width was also checked at 160% text scale. A zero width difference does not prove absence of clipped descendants. |
| npm run test:mobile | Passed at 320 × 568, 375 × 312, 390 × 470, 844 × 178 and 430 × 932. Chromium fixture simulated reduced viewport heights and safe insets. Focus, multilingual multiline content, draft continuity, send bounds, menu placement, model dismissal and local image parameters checked. |
| Long history | For 1,000 fixture messages, Home mounted 40 messages initially and 80 after one expansion. The secondary specialist view is not fully virtualized. |
| npm run build | Passed, including bundle isolation checks and npx cap sync ios. Six Capacitor plugins discovered. Last Vite build took 19.72 s. |
| Bundle measurements | Two production builds during this pass measured 1,153.78 → 770.85 kB minified and 361.15 → 237.18 kB gzip for the entry JS, about 34.3% smaller gzip after moving jsPDF behind export and other fixes. This is not a baseline against the original commit. The editor/Markdown bundle (621.28 kB), PDF parser (508.44 kB) and entry still triggered Vite's size warning. No device launch, FPS, memory or battery timing was inferred from bundle sizes. |
| git diff --check | Passed. Also scanned changed and new text files for trailing whitespace, Unicode replacement characters and common encoding damage. No matching signals found. |
| Supabase | Authorization predicate tested with simulated owner, wrong owner, role, confirmation and stale authentication. Edge TypeScript checked against local Supabase types with simulated Deno globals. No Deno execution, SQL deployment, database policy test, real OAuth session, billing or account deletion. |
| Swift and hardware | Static inspection only. No Xcode, macOS runner, physical iPhone, model installation, real image generation, push or production certification. |

The source changes and tests below include work already present when the interrupted session was resumed. Generated ignored assets under dist and the Capacitor copy are omitted. Existing Supabase temporary files are excluded.

## Changed and new files (60)

- [UPGRADE_REPORT.md](./UPGRADE_REPORT.md)
- [ios/App/App/CloudAIPlugin.swift](./ios/App/App/CloudAIPlugin.swift)
- [ios/App/App/JarvisNotificationsPlugin.swift](./ios/App/App/JarvisNotificationsPlugin.swift)
- [ios/App/App/LocalImageGenerationPlugin.swift](./ios/App/App/LocalImageGenerationPlugin.swift)
- [ios/App/App/OllamaAIPlugin.swift](./ios/App/App/OllamaAIPlugin.swift)
- [ios/App/CapApp-SPM/Package.swift](./ios/App/CapApp-SPM/Package.swift)
- [package-lock.json](./package-lock.json)
- [package.json](./package.json)
- [scripts/check-account.mjs](./scripts/check-account.mjs)
- [scripts/check-mobile.mjs](./scripts/check-mobile.mjs)
- [src/IOSApp.tsx](./src/IOSApp.tsx)
- [src/design.css](./src/design.css)
- [src/main.tsx](./src/main.tsx)
- [src/screens/AssistantScreen.tsx](./src/screens/AssistantScreen.tsx)
- [src/screens/AuthExperience.tsx](./src/screens/AuthExperience.tsx)
- [src/screens/ChatTools.tsx](./src/screens/ChatTools.tsx)
- [src/screens/Dashboard.tsx](./src/screens/Dashboard.tsx)
- [src/screens/GeneratedImageCard.tsx](./src/screens/GeneratedImageCard.tsx)
- [src/screens/HomeScreen.tsx](./src/screens/HomeScreen.tsx)
- [src/screens/ImageLibrary.tsx](./src/screens/ImageLibrary.tsx)
- [src/screens/IntegrationsScreen.tsx](./src/screens/IntegrationsScreen.tsx)
- [src/screens/LearningScreen.tsx](./src/screens/LearningScreen.tsx)
- [src/screens/MessageContent.tsx](./src/screens/MessageContent.tsx)
- [src/screens/NavigationDrawer.tsx](./src/screens/NavigationDrawer.tsx)
- [src/screens/PhoneControlScreen.tsx](./src/screens/PhoneControlScreen.tsx)
- [src/screens/Preferences.tsx](./src/screens/Preferences.tsx)
- [src/screens/Recovery.tsx](./src/screens/Recovery.tsx)
- [src/screens/RichText.tsx](./src/screens/RichText.tsx)
- [src/screens/VoiceConversation.tsx](./src/screens/VoiceConversation.tsx)
- [src/screens/VoiceOrb.tsx](./src/screens/VoiceOrb.tsx)
- [src/services/assistant-data.ts](./src/services/assistant-data.ts)
- [src/services/auth.ts](./src/services/auth.ts)
- [src/services/conversation-attachments.ts](./src/services/conversation-attachments.ts)
- [src/services/conversation-sync.ts](./src/services/conversation-sync.ts)
- [src/services/generated-images.ts](./src/services/generated-images.ts)
- [src/services/history-queue.ts](./src/services/history-queue.ts)
- [src/services/image-generation.ts](./src/services/image-generation.ts)
- [src/services/image-intents.ts](./src/services/image-intents.ts)
- [src/services/image-provider-errors.ts](./src/services/image-provider-errors.ts)
- [src/services/image-quota.ts](./src/services/image-quota.ts)
- [src/services/intent-router.ts](./src/services/intent-router.ts)
- [src/services/knowledge-import.ts](./src/services/knowledge-import.ts)
- [src/services/language-intents.ts](./src/services/language-intents.ts)
- [src/services/learning.ts](./src/services/learning.ts)
- [src/services/local-image-prompt.ts](./src/services/local-image-prompt.ts)
- [src/services/preferences.ts](./src/services/preferences.ts)
- [src/services/provider.ts](./src/services/provider.ts)
- [src/services/reminders.ts](./src/services/reminders.ts)
- [src/services/resume.ts](./src/services/resume.ts)
- [src/services/storage.ts](./src/services/storage.ts)
- [supabase/functions/delete-jarvis-account/authorization.ts](./supabase/functions/delete-jarvis-account/authorization.ts)
- [supabase/functions/delete-jarvis-account/index.ts](./supabase/functions/delete-jarvis-account/index.ts)
- [supabase/migrations/202612260002_private_profile_pictures.sql](./supabase/migrations/202612260002_private_profile_pictures.sql)
- [tests/account-security-and-history.test.mjs](./tests/account-security-and-history.test.mjs)
- [tests/home-command.test.mjs](./tests/home-command.test.mjs)
- [tests/image-generation.test.mjs](./tests/image-generation.test.mjs)
- [tests/intent-router.test.mjs](./tests/intent-router.test.mjs)
- [tests/local-image-engine.test.mjs](./tests/local-image-engine.test.mjs)
- [tests/phase3-video-learning.test.mjs](./tests/phase3-video-learning.test.mjs)
- [tests/workspace-upgrade.test.mjs](./tests/workspace-upgrade.test.mjs)
