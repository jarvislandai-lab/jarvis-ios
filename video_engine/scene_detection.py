from __future__ import annotations

import re
import subprocess
import uuid
from dataclasses import dataclass
from pathlib import Path

from .media_probe import probe_media, require_tool


@dataclass(frozen=True)
class DetectedScene:
    start_seconds: float
    end_seconds: float
    thumbnail: str | None = None

    @property
    def duration_seconds(self) -> float:
        return self.end_seconds - self.start_seconds


def detect_scenes(video: str | Path, threshold: float = 0.35, thumbnails_dir: str | Path | None = None) -> list[DetectedScene]:
    source = Path(video).expanduser().resolve()
    if not source.is_file(): raise FileNotFoundError('Video for scene detection was not found.')
    if not 0.1 <= threshold <= 0.9: raise ValueError('Scene threshold must be between 0.1 and 0.9.')
    info = probe_media(source)
    if info['media_type'] != 'video': raise ValueError('Scene detection requires a video file.')
    result = subprocess.run([require_tool('ffmpeg'), '-hide_banner', '-nostdin', '-i', str(source), '-vf', f"select='gt(scene,{threshold:.3f})',showinfo", '-an', '-f', 'null', '-'], capture_output=True, text=True, timeout=max(60, int(info['duration_seconds'] * 3)), check=False)
    if result.returncode not in (0, 1): raise RuntimeError('FFmpeg scene detection failed: ' + (result.stderr[-1200:] or 'unknown FFmpeg error'))
    timestamps = []
    for match in re.finditer(r'pts_time:([0-9]+(?:\.[0-9]+)?)', result.stderr):
        value = float(match.group(1))
        if 0.08 < value < info['duration_seconds'] - 0.08 and (not timestamps or value - timestamps[-1] >= 0.4): timestamps.append(value)
    boundaries = [0.0, *timestamps, float(info['duration_seconds'])]
    folder = Path(thumbnails_dir).expanduser().resolve() if thumbnails_dir else None
    if folder: folder.mkdir(parents=True, exist_ok=True)
    scenes = []
    for index, (start, end) in enumerate(zip(boundaries, boundaries[1:])):
        thumbnail = None
        if folder:
            path = folder / f'scene-{index + 1:03d}-{uuid.uuid4().hex[:6]}.jpg'
            shot = subprocess.run([require_tool('ffmpeg'), '-hide_banner', '-loglevel', 'error', '-nostdin', '-ss', f'{start + min(0.2, (end-start)/4):.3f}', '-i', str(source), '-frames:v', '1', '-vf', 'scale=320:-2', '-q:v', '4', '-y', str(path)], capture_output=True, text=True, timeout=30, check=False)
            if shot.returncode != 0 or not path.is_file(): raise RuntimeError('Could not create an actual scene thumbnail: ' + (shot.stderr[-500:] or 'FFmpeg failed.'))
            thumbnail = str(path)
        scenes.append(DetectedScene(start, end, thumbnail))
    return scenes


def choose_montage_segments(scenes: list[DetectedScene], target_seconds: float) -> list[tuple[float, float]]:
    if not scenes: raise ValueError('No detected scenes are available for a montage.')
    if not 1 <= target_seconds <= 600: raise ValueError('Montage duration must be between 1 and 600 seconds.')
    selected: list[tuple[float, float]] = []
    remaining = target_seconds
    for scene in scenes:
        if remaining <= 0: break
        length = min(scene.duration_seconds, remaining)
        if length >= 0.25: selected.append((scene.start_seconds, scene.start_seconds + length)); remaining -= length
    if not selected: raise ValueError('Detected scenes are too short to create this montage.')
    return selected
