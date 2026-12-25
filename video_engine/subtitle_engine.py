from __future__ import annotations

import importlib.util
import subprocess
import tempfile
from pathlib import Path
from typing import Iterable

from .media_probe import probe_media, require_tool
from .resource_manager import available_memory_bytes, verify_export_resources


def _stamp(seconds: float) -> str:
    millis = max(0, round(seconds * 1000))
    hours, millis = divmod(millis, 3_600_000)
    minutes, millis = divmod(millis, 60_000)
    whole, millis = divmod(millis, 1000)
    return f'{hours:02}:{minutes:02}:{whole:02},{millis:03}'


def write_srt(segments: Iterable[dict], output: str | Path) -> Path:
    target = Path(output).expanduser().resolve()
    if target.exists(): raise FileExistsError('Subtitle output already exists; choose a new file.')
    cues = []
    for index, item in enumerate(segments, 1):
        start, end = float(item['start']), float(item['end'])
        text = str(item['text']).strip()
        if not text or start < 0 or end <= start: raise ValueError('Subtitle segments need text and a positive time range.')
        cues.append(f'{index}\n{_stamp(start)} --> {_stamp(end)}\n{text}\n')
    if not cues: raise ValueError('No transcribed speech was returned for subtitle generation.')
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text('\n'.join(cues), encoding='utf-8')
    return target


def transcribe_video_to_srt(video: str | Path, output: str | Path, model_name: str = 'tiny', cache_dir: str | Path | None = None) -> Path:
    source = Path(video).expanduser().resolve()
    if not source.is_file(): raise FileNotFoundError('Video for transcription was not found.')
    if importlib.util.find_spec('whisper') is None: raise RuntimeError('Optional openai-whisper is not installed. Install it separately to enable local transcription.')
    cache = Path(cache_dir).expanduser().resolve() if cache_dir else Path.home() / '.cache' / 'whisper'
    if not (cache / f'{model_name}.pt').is_file(): raise RuntimeError(f'The Whisper {model_name} model is not cached at {cache}. JARVIS will not download models automatically.')
    memory = available_memory_bytes()
    if memory is not None and memory < 1024 * 1024 * 1024: raise RuntimeError('Local transcription needs at least 1 GB of currently available memory.')
    if model_name not in ('tiny', 'tiny.en', 'base', 'base.en'): raise ValueError('Use a CPU-friendly cached Whisper tiny or base model.')
    with tempfile.TemporaryDirectory(prefix='jarvis-whisper-') as directory:
        audio = Path(directory) / 'audio.wav'
        extraction = subprocess.run([require_tool('ffmpeg'), '-hide_banner', '-loglevel', 'error', '-nostdin', '-i', str(source), '-vn', '-ac', '1', '-ar', '16000', '-f', 'wav', str(audio)], capture_output=True, text=True, timeout=180, check=False)
        if extraction.returncode != 0 or not audio.is_file(): raise RuntimeError('Could not extract speech audio: ' + (extraction.stderr[-800:] or 'FFmpeg failed.'))
        import whisper
        model = whisper.load_model(model_name, device='cpu', download_root=str(cache))
        transcript = model.transcribe(str(audio), fp16=False, verbose=False)
        return write_srt(transcript.get('segments', []), output)


def burn_subtitles(video: str | Path, srt_file: str | Path, output: str | Path) -> Path:
    source, subtitles, target = (Path(value).expanduser().resolve() for value in (video, srt_file, output))
    if not source.is_file() or not subtitles.is_file(): raise FileNotFoundError('A source video and SRT subtitle file are required.')
    if target.exists(): raise FileExistsError('Subtitle export already exists; original media is never overwritten.')
    target.parent.mkdir(parents=True, exist_ok=True)
    verify_export_resources(target.parent, max(30 * 1024 * 1024, source.stat().st_size * 3))
    style = 'FontName=Arial,FontSize=20,PrimaryColour=&H00FFFFFF,OutlineColour=&H00101010,BorderStyle=1,Outline=2,Shadow=1,Alignment=2,MarginV=30'
    filter_path = subtitles.as_posix().replace(':', r'\:').replace("'", r"\'")
    command = [require_tool('ffmpeg'), '-hide_banner', '-loglevel', 'error', '-nostdin', '-i', str(source), '-vf', f"subtitles=filename='{filter_path}':force_style='{style}'", '-map', '0:v:0', '-map', '0:a?', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '23', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', '-n', str(target)]
    result = subprocess.run(command, capture_output=True, text=True, timeout=max(120, int(probe_media(source)['duration_seconds'] * 12)), check=False)
    if result.returncode != 0 or not target.is_file():
        target.unlink(missing_ok=True)
        raise RuntimeError('FFmpeg could not burn subtitles: ' + (result.stderr[-1200:] or 'export failed.'))
    info = probe_media(target)
    if info['media_type'] != 'video' or info['duration_seconds'] <= 0:
        target.unlink(missing_ok=True)
        raise RuntimeError('Subtitle export failed playable-video verification.')
    return target
