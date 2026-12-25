from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path


VIDEO_EXTENSIONS = {'.mp4', '.mov', '.m4v', '.mkv', '.webm'}
AUDIO_EXTENSIONS = {'.mp3', '.m4a', '.aac', '.wav', '.flac', '.ogg'}


class MediaError(ValueError):
    pass


def require_tool(name: str) -> str:
    path = shutil.which(name)
    if not path:
        raise MediaError(f'{name} was not found. Install FFmpeg and add its bin folder to PATH.')
    return path


def probe_media(path: str | Path) -> dict:
    media_path = Path(path)
    if not media_path.is_file():
        raise MediaError('The selected media file does not exist.')
    extension = media_path.suffix.lower()
    if extension not in VIDEO_EXTENSIONS | AUDIO_EXTENSIONS:
        raise MediaError(f'Unsupported media type: {extension or "no file extension"}.')
    executable = require_tool('ffprobe')
    try:
        result = subprocess.run(
            [executable, '-v', 'error', '-show_entries', 'format=duration,size:stream=codec_type,width,height', '-of', 'json', str(media_path)],
            check=True, capture_output=True, text=True, timeout=30,
        )
        info = json.loads(result.stdout)
    except (subprocess.SubprocessError, json.JSONDecodeError) as error:
        raise MediaError('FFprobe could not read this media file.') from error
    streams = info.get('streams', [])
    video = next((stream for stream in streams if stream.get('codec_type') == 'video'), None)
    audio = next((stream for stream in streams if stream.get('codec_type') == 'audio'), None)
    if extension in VIDEO_EXTENSIONS and not video:
        raise MediaError('This file has a video extension but no readable video stream.')
    if extension in AUDIO_EXTENSIONS and not audio:
        raise MediaError('This file has an audio extension but no readable audio stream.')
    try:
        duration = float(info.get('format', {}).get('duration', 0))
    except (TypeError, ValueError) as error:
        raise MediaError('Media duration is missing or invalid.') from error
    if duration <= 0:
        raise MediaError('Media duration must be greater than zero.')
    return {
        'media_type': 'video' if video else 'audio',
        'duration_seconds': duration,
        'size_bytes': media_path.stat().st_size,
        'width': int(video['width']) if video and video.get('width') else None,
        'height': int(video['height']) if video and video.get('height') else None,
        'has_audio': audio is not None,
    }
