from __future__ import annotations

import os
import re
import subprocess
import threading
import uuid
from pathlib import Path
from typing import Callable

from .media_probe import MediaError, probe_media, require_tool
from .models import MediaAsset, VideoProject
from .project_manager import ProjectManager
from .resource_manager import verify_export_resources


class ExportCancelled(RuntimeError):
    pass


Progress = Callable[[float, str], None]


def _escape_filter_path(path: Path) -> str:
    # The filtergraph parser and drawtext option parser both consume escapes.
    # Escape the drive separator twice so Windows paths survive both passes.
    return path.resolve().as_posix().replace(':', r'\\:').replace("'", r"\'")


def _font_path() -> Path:
    choices = [Path('C:/Windows/Fonts/arial.ttf'), Path('C:/Windows/Fonts/segoeui.ttf'), Path('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf')]
    for path in choices:
        if path.is_file():
            return path
    raise RuntimeError('A supported system font was not found for text overlays.')


def _duration(project: VideoProject) -> float:
    return sum((clip.source_end - clip.source_start) / clip.speed for clip in project.clips)


def _atempo(speed: float) -> str:
    factors: list[float] = []
    remaining = speed
    while remaining > 2:
        factors.append(2); remaining /= 2
    while remaining < 0.5:
        factors.append(0.5); remaining /= 0.5
    factors.append(remaining)
    return ','.join(f'atempo={factor:.6f}' for factor in factors)


def _effect_filter(effect, clip_duration: float) -> str:
    amount = effect.amount
    if effect.type == 'grayscale': return 'hue=s=0'
    if effect.type == 'sepia': return 'colorchannelmixer=.393:.769:.189:.349:.686:.168:.272:.534:.131'
    if effect.type == 'cinematic': return 'eq=contrast=1.15:saturation=0.82:brightness=-0.03,colorbalance=rs=0.06:gs=0.01:bs=-0.06'
    if effect.type == 'brightness': return f'eq=brightness={amount:.4f}'
    if effect.type == 'contrast': return f'eq=contrast={amount:.4f}'
    if effect.type == 'saturation': return f'eq=saturation={amount:.4f}'
    if effect.type == 'blur': return f'gblur=sigma={amount:.4f}'
    if effect.type == 'sharpen': return f'unsharp=5:5:{amount:.4f}:5:5:0'
    if effect.type == 'vignette': return f'vignette=PI/{max(1.0, 4.0 / amount):.4f}'
    if effect.type == 'fade_in': return f'fade=t=in:st=0:d={min(amount, clip_duration):.4f}'
    if effect.type == 'fade_out': return f'fade=t=out:st={max(0.0, clip_duration - amount):.4f}:d={min(amount, clip_duration):.4f}'
    raise ValueError(f'Unsupported video effect: {effect.type}')


def _dimensions(project: VideoProject, first_video: MediaAsset) -> tuple[int, int]:
    if project.export.resolution == 'original':
        width, height = first_video.width or 1280, first_video.height or 720
    elif project.export.resolution == '1080p':
        width, height = 1920, 1080
    else:
        width, height = 1280, 720
    if width % 2:
        width += 1
    if height % 2:
        height += 1
    return width, height


def build_ffmpeg_command(project: VideoProject, manager: ProjectManager, output_path: str | Path, text_files: list[Path]) -> tuple[list[str], float]:
    if not project.clips:
        raise ValueError('Add at least one video clip before exporting.')
    assets = {asset.id: asset for asset in project.media}
    duration = _duration(project)
    first_asset = assets[project.clips[0].asset_id]
    width, height = _dimensions(project, first_asset)
    inputs: list[str] = []
    clip_input_indices: list[int] = []
    audio_input_indices: list[tuple[int, float, float, float, float, int]] = []
    input_index = 0
    for clip in project.clips:
        asset = assets[clip.asset_id]
        path = manager.media_path(project, asset)
        inputs += ['-ss', f'{clip.source_start:.6f}', '-t', f'{clip.source_end - clip.source_start:.6f}', '-i', str(path)]
        clip_input_indices.append(input_index)
        if asset.has_audio:
            offset = sum((item.source_end - item.source_start) / item.speed for item in project.clips[:len(clip_input_indices) - 1])
            audio_input_indices.append((input_index, clip.volume, offset, (clip.source_end - clip.source_start) / clip.speed, 0, clip.speed))
        input_index += 1
    for track in project.audio_tracks:
        asset = assets[track.asset_id]
        path = manager.media_path(project, asset)
        available = max(0.0, asset.duration_seconds - track.source_start)
        track_duration = min(track.duration_seconds or available, available)
        if track_duration <= 0:
            raise ValueError(f'Audio track {asset.name} has no readable source duration.')
        inputs += ['-ss', f'{track.source_start:.6f}', '-t', f'{track_duration:.6f}', '-i', str(path)]
        audio_input_indices.append((input_index, track.volume, track.timeline_start, track_duration, 1, 0))
        input_index += 1

    graph: list[str] = []
    video_labels: list[str] = []
    scale = (f'scale={width}:{height}:force_original_aspect_ratio=decrease,pad={width}:{height}:(ow-iw)/2:(oh-ih)/2'
             if project.export.scale_mode == 'fit' else f'scale={width}:{height}:force_original_aspect_ratio=increase,crop={width}:{height}')
    for index, source_index in enumerate(clip_input_indices):
        clip = project.clips[index]
        label = f'v{index}'
        duration_for_clip = (clip.source_end - clip.source_start) / clip.speed
        filters = [f'setpts=(PTS-STARTPTS)/{clip.speed:.6f}', scale, 'setsar=1', f'fps={project.export.fps}', 'format=yuv420p']
        filters.extend(_effect_filter(effect, duration_for_clip) for effect in clip.effects)
        graph.append(f'[{source_index}:v:0]{",".join(filters)}[{label}]')
        video_labels.append(f'[{label}]')
    graph.append(f'{"".join(video_labels)}concat=n={len(video_labels)}:v=1:a=0[vbase]')
    current_video = 'vbase'
    font = _escape_filter_path(_font_path()) if project.titles else ''
    for index, title in enumerate(project.titles):
        text_file = text_files[index]
        text_file.write_text(title.text, encoding='utf-8')
        label = f'vt{index}'
        alpha = f":alpha='if(lt(t\\,{title.start_seconds + 0.5:.4f})\\,max(0\\,(t-{title.start_seconds:.4f})/0.5)\\,1)'" if title.animation == 'fade_in' else ''
        graph.append(f'[{current_video}]drawtext=fontfile={font}:textfile={_escape_filter_path(text_file)}:x={title.x}:y={title.y}:fontsize={title.font_size}:fontcolor={title.color}:box=1:boxcolor=black@0.35:boxborderw=12{alpha}:enable=\'between(t,{title.start_seconds:.4f},{title.end_seconds:.4f})\'[{label}]')
        current_video = label

    audio_labels: list[str] = []
    for index, (source_index, volume, offset, track_duration, is_music, speed) in enumerate(audio_input_indices):
        label = f'a{index}'
        delay = max(0, round(offset * 1000))
        speed_filter = f',{_atempo(speed)}' if speed else ''
        graph.append(f'[{source_index}:a:0]atrim=duration={track_duration * (speed if speed else 1):.6f},asetpts=PTS-STARTPTS{speed_filter},volume={volume:.4f},adelay={delay}:all=1[{label}]')
        audio_labels.append(f'[{label}]')
    if audio_labels:
        graph.append(f'{"".join(audio_labels)}amix=inputs={len(audio_labels)}:duration=longest:dropout_transition=0:normalize=0[aout]')

    command = [require_tool('ffmpeg'), '-hide_banner', '-loglevel', 'error', '-nostdin', *inputs]
    command += ['-filter_complex', ';'.join(graph), '-map', f'[{current_video}]']
    if audio_labels:
        command += ['-map', '[aout]', '-c:a', 'aac', '-b:a', project.export.audio_bitrate]
    else:
        command += ['-an']
    command += ['-c:v', 'libx264', '-preset', 'ultrafast', '-b:v', project.export.video_bitrate, '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-progress', 'pipe:1', '-nostats', '-n', str(Path(output_path).resolve())]
    return command, duration


def _progress_seconds(value: str) -> float | None:
    if value.startswith('out_time_us='):
        try:
            return int(value.partition('=')[2]) / 1_000_000
        except ValueError:
            return None
    if value.startswith('out_time='):
        match = re.search(r'(\d+):(\d+):(\d+(?:\.\d+)?)', value.partition('=')[2])
        if match:
            hours, minutes, seconds = match.groups()
            return int(hours) * 3600 + int(minutes) * 60 + float(seconds)
    return None


def export_project(project: VideoProject, manager: ProjectManager, output_path: str | Path, cancel: threading.Event | None = None, on_progress: Progress | None = None) -> Path:
    target = Path(output_path).expanduser().resolve()
    if target.exists():
        raise FileExistsError('Export destination already exists. Choose a new filename; originals are never overwritten.')
    target.parent.mkdir(parents=True, exist_ok=True)
    duration = _duration(project)
    if duration <= 0:
        raise ValueError('The project timeline has no duration.')
    estimated = int(duration * (4_000_000 + 128_000) / 8 * 1.5)
    verify_export_resources(target.parent, estimated)
    partial = target.with_name(f'.{target.stem}.{uuid.uuid4().hex}.partial.mp4')
    text_files: list[Path] = []
    try:
        for index, _ in enumerate(project.titles):
            text_files.append(target.parent / f'.jarvis-title-{uuid.uuid4().hex}-{index}.txt')
        command, duration = build_ffmpeg_command(project, manager, partial, text_files)
        if cancel and cancel.is_set():
            raise ExportCancelled('Export cancelled before FFmpeg started.')
        process = subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding='utf-8', errors='replace', bufsize=1)
        assert process.stdout is not None
        last_percent = 0.0
        for line in process.stdout:
            if cancel and cancel.is_set():
                process.terminate()
                try:
                    process.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait()
                raise ExportCancelled('Export cancelled. The partial output was removed.')
            seconds = _progress_seconds(line.strip())
            if seconds is not None:
                last_percent = max(last_percent, min(99.0, seconds / duration * 100))
                if on_progress:
                    on_progress(last_percent, 'Rendering video with FFmpeg')
        diagnostic = process.stderr.read() if process.stderr else ''
        return_code = process.wait()
        if return_code != 0:
            clean_detail = ' '.join(diagnostic.split())[:400]
            raise RuntimeError(f'FFmpeg export failed with exit code {return_code}. {clean_detail or "Check clip codecs and disk space."}')
        if cancel and cancel.is_set():
            raise ExportCancelled('Export cancelled before output verification.')
        if not partial.is_file() or partial.stat().st_size <= 0:
            raise RuntimeError('FFmpeg returned without producing an output file.')
        details = probe_media(partial)
        if details['media_type'] != 'video' or details['duration_seconds'] <= 0:
            raise RuntimeError('The rendered file did not pass FFprobe verification.')
        if on_progress:
            on_progress(100.0, 'Output verified')
        os.replace(partial, target)
        return target
    finally:
        if 'process' in locals() and process is not None:
            if process.stdout and not process.stdout.closed: process.stdout.close()
            if process.stderr and not process.stderr.closed: process.stderr.close()
        partial.unlink(missing_ok=True)
        for text_file in text_files:
            text_file.unlink(missing_ok=True)


def extract_audio(source: str | Path, output: str | Path, on_progress: Progress | None = None, cancel: threading.Event | None = None) -> Path:
    input_path = Path(source).expanduser().resolve()
    target = Path(output).expanduser().resolve()
    if target.exists():
        raise FileExistsError('Extraction destination already exists. Choose a new filename.')
    details = probe_media(input_path)
    if not details['has_audio']:
        raise MediaError('The selected video has no audio stream to extract.')
    target.parent.mkdir(parents=True, exist_ok=True)
    verify_export_resources(target.parent, int(details['duration_seconds'] * 192_000))
    partial = target.with_name(f'.{target.stem}.{uuid.uuid4().hex}.partial.m4a')
    command = [require_tool('ffmpeg'), '-hide_banner', '-loglevel', 'error', '-nostdin', '-i', str(input_path), '-vn', '-c:a', 'aac', '-b:a', '192k', '-progress', 'pipe:1', '-nostats', '-n', str(partial)]
    try:
        if cancel and cancel.is_set():
            raise ExportCancelled('Audio extraction cancelled before FFmpeg started.')
        process = subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding='utf-8', errors='replace', bufsize=1)
        assert process.stdout is not None
        for line in process.stdout:
            if cancel and cancel.is_set():
                process.terminate()
                try:
                    process.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    process.kill(); process.wait()
                raise ExportCancelled('Audio extraction cancelled.')
            seconds = _progress_seconds(line.strip())
            if seconds is not None and on_progress:
                on_progress(min(99, seconds / details['duration_seconds'] * 100), 'Extracting audio with FFmpeg')
        diagnostic = process.stderr.read() if process.stderr else ''
        return_code = process.wait()
        if return_code != 0 or not partial.is_file() or partial.stat().st_size <= 0:
            clean_detail = ' '.join(diagnostic.split())[:400]
            if clean_detail: raise RuntimeError(f'FFmpeg audio extraction failed: {clean_detail}')
            raise RuntimeError('FFmpeg did not produce a valid audio file.')
        audio_details = probe_media(partial)
        if audio_details['media_type'] != 'audio':
            raise RuntimeError('Extracted output did not pass FFprobe verification.')
        os.replace(partial, target)
        if on_progress:
            on_progress(100, 'Audio output verified')
        return target
    finally:
        if 'process' in locals() and process is not None:
            if process.stdout and not process.stdout.closed: process.stdout.close()
            if process.stderr and not process.stderr.closed: process.stderr.close()
        partial.unlink(missing_ok=True)
