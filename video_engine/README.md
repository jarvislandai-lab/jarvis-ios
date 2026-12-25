# JARVIS Video Engine (Windows)

The Python engine is independent of the React/iOS runtime. It imports copies of source media into a private project folder, stores a versioned JSON timeline, and uses FFprobe/FFmpeg for real local processing. It does not expose a network service and does not run on iOS.

## Windows setup

Run these commands from `D:\Jarvis-Voice-Assistant\iOS` in PowerShell:

```powershell
py -3.11 -m venv .venv-video
.\.venv-video\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r video_engine\requirements.txt
ffmpeg -version
ffprobe -version
python -m video_engine --help
```

FFmpeg and FFprobe must already be installed and available on `PATH`. The engine does not download media tools or AI models. Python project data defaults to `%LOCALAPPDATA%\JARVIS\VideoStudio`; set `JARVIS_VIDEO_HOME` to choose another local folder.

## Quick local project

```powershell
$project = python -m video_engine create "Weekend montage"
$projectId = ($project | Select-String -Pattern '\[([0-9a-f-]{36})\]').Matches.Groups[1].Value
python -m video_engine import $projectId "C:\Media\clip-one.mp4"
python -m video_engine import $projectId "C:\Media\music.m4a"
python -m video_engine show $projectId
python -m video_engine split $projectId 0 4.5
python -m video_engine move $projectId 1 0
python -m video_engine volume $projectId 0 0.35
python -m video_engine resize $projectId 1080p --mode fit
python -m video_engine title $projectId 0 3 "Weekend highlights" --size 48
python -m video_engine effect $projectId 0 cinematic
python -m video_engine speed $projectId 0 1.25
python -m video_engine plan $projectId "Make a black and white version with a title at the beginning" --model qwen3.5:0.8b
python -m video_engine export $projectId
python -m video_engine scenes "C:\Media\clip-one.mp4" --thumbnails "$env:LOCALAPPDATA\JARVIS\SceneThumbnails"
python -m video_engine montage "C:\Media\clip-one.mp4" --duration 30 --threshold 0.35
python -m video_engine subtitles "C:\Media\clip-one.mp4" --model tiny --burn
```

Projects reopen by ID with `show`, `list`, and the edit commands. Imported source files are copied; originals are never modified. Output uses a new filename, H.264 video, AAC audio, and is checked with FFprobe before success is reported.

## Tests

```powershell
python -m unittest discover -s video_engine\tests -v
```

Tests generate small color-bar and sine-wave videos with the installed FFmpeg. No external media download is required.

## Current engine boundary

The CLI implements import/probe, persistent projects, trim/split/reorder/delete, clip speed, clip/audio volume, grayscale, sepia, cinematic grading, brightness, contrast, saturation, blur, sharpen, vignette, fades, fit/fill resize, static/fade-in titles, MP4 export, audio extraction, actual FFmpeg scene-change detection, scene thumbnails, scene-aware montage assembly, SRT writing and burned-in SRT export. Montage selection currently takes scenes in source order until the requested duration; it is not semantic highlight ranking. Importing audio creates a real audio track for the mix. The optional Ollama planner is limited to `127.0.0.1` or `::1`, asks the already-installed model for JSON, validates against registered operation types, and only prints a proposal. It does not apply or render a plan automatically. Do not use a local model name unless it already appears in `ollama list`.

Local Whisper transcription is optional and only loads an already cached tiny/base model; it never downloads one. In this environment the Whisper package is present but no model is cached, so actual automatic transcription cannot run yet. SRT rendering/burning is tested independently with a generated SRT. Silence removal, transitions, animated text beyond fade-in, and semantic highlight ranking are not implemented. On iOS, the app has a separate AVFoundation/Core Image path for local metadata inspection, trim, speed, and registered color/effect filters. It does not use the Windows engine. The current iOS Video Studio does not provide a draggable multi-track timeline, subtitle editing, or video merging/transitions.
