from __future__ import annotations

import argparse
import json
import re
from datetime import datetime
from pathlib import Path

from .export_engine import export_project, extract_audio
from .edit_planner import plan_edit_request
from .media_probe import probe_media
from .models import ExportSettings, TextOverlay, VideoClip, VideoEffect
from .project_manager import ProjectManager
from .scene_detection import choose_montage_segments, detect_scenes
from .subtitle_engine import burn_subtitles, transcribe_video_to_srt
from .timeline import add_clip_effect, delete_clip, execute_validated_plan, reorder_clip, set_audio_track_volume, set_clip_speed, set_clip_volume, split_clip, trim_clip


def _clip_id(project, value: str) -> str:
    if value.isdigit():
        index = int(value)
        if index < 0 or index >= len(project.clips):
            raise ValueError('Clip index is outside the current timeline.')
        return project.clips[index].id
    if any(clip.id == value for clip in project.clips):
        return value
    raise ValueError('Clip ID was not found. Use `show <project-id>` to list timeline clip IDs.')


def _print_project(project) -> None:
    print(f'{project.name} [{project.id}]')
    print(f'Media: {len(project.media)} · video clips: {len(project.clips)} · audio tracks: {len(project.audio_tracks)} · titles: {len(project.titles)}')
    for index, clip in enumerate(project.clips):
        asset = next(item for item in project.media if item.id == clip.asset_id)
        print(f'  {index}: {clip.id} · {asset.name} · {clip.source_start:.2f}s–{clip.source_end:.2f}s · volume {clip.volume:.2f}')
    for track in project.audio_tracks:
        asset = next(item for item in project.media if item.id == track.asset_id)
        print(f'  audio: {track.id} · {asset.name} · starts {track.timeline_start:.2f}s · volume {track.volume:.2f}')


def parser() -> argparse.ArgumentParser:
    root = argparse.ArgumentParser(prog='jarvis-video', description='Local JARVIS Video Studio project and FFmpeg editor.')
    sub = root.add_subparsers(dest='command', required=True)
    create = sub.add_parser('create', help='Create a saved project.')
    create.add_argument('name')
    sub.add_parser('list', help='List saved projects.')
    show = sub.add_parser('show', help='Reopen and inspect a saved project.')
    show.add_argument('project_id')
    add = sub.add_parser('import', help='Copy a video or audio file into a project and inspect it with FFprobe.')
    add.add_argument('project_id'); add.add_argument('file')
    for name, help_text in [('trim', 'Trim one clip by source-relative seconds.'), ('split', 'Split one clip at a source-relative second.'), ('delete', 'Remove one timeline clip without deleting its source media.')]:
        command = sub.add_parser(name, help=help_text)
        command.add_argument('project_id'); command.add_argument('clip')
        if name == 'trim': command.add_argument('start', type=float); command.add_argument('end', type=float)
        if name == 'split': command.add_argument('at', type=float)
    move = sub.add_parser('move', help='Move a timeline clip to a zero-based timeline position.')
    move.add_argument('project_id'); move.add_argument('clip'); move.add_argument('position', type=int)
    volume = sub.add_parser('volume', help='Set video clip or imported audio-track volume from 0 (mute) to 4.')
    volume.add_argument('project_id'); volume.add_argument('clip'); volume.add_argument('value', type=float)
    speed = sub.add_parser('speed', help='Set timeline clip playback speed from 0.25x to 4x.')
    speed.add_argument('project_id'); speed.add_argument('clip'); speed.add_argument('value', type=float)
    effect = sub.add_parser('effect', help='Apply a validated real FFmpeg effect to a timeline clip.')
    effect.add_argument('project_id'); effect.add_argument('clip'); effect.add_argument('effect', choices=['grayscale', 'sepia', 'cinematic', 'brightness', 'contrast', 'saturation', 'blur', 'sharpen', 'vignette', 'fade_in', 'fade_out']); effect.add_argument('--amount', type=float, default=1)
    resize = sub.add_parser('resize', help='Set export resolution and fit/fill aspect handling.')
    resize.add_argument('project_id'); resize.add_argument('resolution', choices=['original', '720p', '1080p']); resize.add_argument('--mode', choices=['fit', 'fill'], default='fit')
    title = sub.add_parser('title', help='Add a rendered text overlay to the project timeline.')
    title.add_argument('project_id'); title.add_argument('start', type=float); title.add_argument('end', type=float); title.add_argument('text'); title.add_argument('--x', type=int, default=48); title.add_argument('--y', type=int, default=48); title.add_argument('--size', type=int, default=46); title.add_argument('--color', default='white'); title.add_argument('--animation', choices=['none', 'fade_in'], default='none')
    plan = sub.add_parser('apply-plan', help='Apply a strict JSON edit plan; only registered operation types are accepted.')
    plan.add_argument('project_id'); plan.add_argument('json_file')
    natural = sub.add_parser('plan', help='Ask an already-installed local Ollama model for a validated edit plan. This prints a proposal; it does not apply or render it.')
    natural.add_argument('project_id'); natural.add_argument('instruction'); natural.add_argument('--endpoint', default='http://127.0.0.1:11434'); natural.add_argument('--model', default='qwen3.5:0.8b')
    export = sub.add_parser('export', help='Render a real H.264 MP4 and verify it with FFprobe.')
    export.add_argument('project_id'); export.add_argument('--output')
    audio = sub.add_parser('extract-audio', help='Extract audio locally as a verified AAC/M4A file.')
    audio.add_argument('video'); audio.add_argument('--output')
    probe = sub.add_parser('probe', help='Inspect actual file streams and metadata.')
    probe.add_argument('file')
    scenes = sub.add_parser('scenes', help='Detect actual visual scene changes and optionally render thumbnails.')
    scenes.add_argument('video'); scenes.add_argument('--threshold', type=float, default=0.35); scenes.add_argument('--thumbnails')
    montage = sub.add_parser('montage', help='Create a saved scene-aware montage project and render a separate MP4.')
    montage.add_argument('video'); montage.add_argument('--duration', type=float, default=30); montage.add_argument('--threshold', type=float, default=0.35); montage.add_argument('--music'); montage.add_argument('--output')
    subtitle = sub.add_parser('subtitles', help='Transcribe with a cached local Whisper model; optionally burn an SRT file into a separate MP4.')
    subtitle.add_argument('video'); subtitle.add_argument('--output'); subtitle.add_argument('--model', choices=['tiny', 'tiny.en', 'base', 'base.en'], default='tiny'); subtitle.add_argument('--burn', action='store_true')
    return root


def main(argv: list[str] | None = None) -> int:
    args = parser().parse_args(argv)
    manager = ProjectManager()
    try:
        if args.command == 'create':
            project = manager.create(args.name)
            print(f'Created project {project.id}: {project.name}')
        elif args.command == 'list':
            projects = manager.list()
            if not projects: print('No saved video projects.')
            for project in projects: print(f'{project.id} · {project.name} · {len(project.clips)} clips')
        elif args.command == 'probe':
            print(json.dumps(probe_media(args.file), indent=2))
        elif args.command == 'scenes':
            scenes = detect_scenes(args.video, args.threshold, args.thumbnails)
            print(json.dumps([{'startSeconds': scene.start_seconds, 'endSeconds': scene.end_seconds, 'durationSeconds': scene.duration_seconds, 'thumbnail': scene.thumbnail} for scene in scenes], indent=2))
        elif args.command == 'montage':
            source = Path(args.video).expanduser().resolve()
            project = manager.create(f'Scene montage · {source.stem[:70]}')
            project, asset = manager.import_media(project.id, source)
            media_path = manager.media_path(project, asset)
            scenes = detect_scenes(media_path, args.threshold, manager.project_dir(project.id) / 'thumbnails')
            segments = choose_montage_segments(scenes, args.duration)
            clips = [VideoClip(id=__import__('uuid').uuid4().hex, asset_id=asset.id, source_start=start, source_end=end) for start, end in segments]
            project = project.model_copy(update={'clips': clips, 'export': ExportSettings(resolution='720p')})
            if args.music:
                project, _ = manager.import_media(project.id, args.music)
            project = manager.save(project)
            safe_name = re.sub(r'[^A-Za-z0-9_-]+', '-', project.name).strip('-') or 'jarvis-montage'
            target = Path(args.output).expanduser().resolve() if args.output else manager.project_dir(project.id) / 'exports' / f'{safe_name}.mp4'
            result = export_project(project, manager, target, on_progress=lambda percent, status: print(f'\r{percent:5.1f}% · {status}', end='', flush=True))
            print(f'\nCreated scene-aware montage from {len(scenes)} detected scenes; selected {len(segments)} segments. This uses scene boundaries, not semantic highlight ranking.')
            print(f'Project: {project.id}\nVerified video: {result}')
        elif args.command == 'subtitles':
            source = Path(args.video).expanduser().resolve()
            srt = Path(args.output).expanduser().resolve() if args.output else source.with_name(f'{source.stem}-jarvis.srt')
            result = transcribe_video_to_srt(source, srt, args.model)
            print(f'Generated local subtitles: {result}')
            if args.burn:
                rendered = burn_subtitles(source, result, source.with_name(f'{source.stem}-subtitled.mp4'))
                print(f'Verified subtitled video: {rendered}')
        elif args.command == 'extract-audio':
            source = Path(args.video).expanduser().resolve()
            target = Path(args.output).expanduser().resolve() if args.output else source.with_name(f'{source.stem}-audio.m4a')
            result = extract_audio(source, target, lambda percent, status: print(f'\r{percent:5.1f}% · {status}', end='', flush=True))
            print(f'\nVerified audio: {result}')
        else:
            project = manager.load(args.project_id)
            if args.command == 'show':
                _print_project(project)
            elif args.command == 'import':
                project, asset = manager.import_media(project.id, args.file)
                print(f'Imported {asset.name} · {asset.media_type} · {asset.duration_seconds:.2f}s · copied into project storage')
            elif args.command == 'trim':
                project = trim_clip(project, _clip_id(project, args.clip), args.start, args.end)
                manager.save(project); print('Saved trimmed clip range.')
            elif args.command == 'split':
                project = split_clip(project, _clip_id(project, args.clip), args.at)
                manager.save(project); print('Saved split timeline. Both segments reference the preserved source file.')
            elif args.command == 'move':
                project = reorder_clip(project, _clip_id(project, args.clip), args.position)
                manager.save(project); print('Saved clip order.')
            elif args.command == 'delete':
                project = delete_clip(project, _clip_id(project, args.clip))
                manager.save(project); print('Removed the timeline clip. Imported source media remains in the project.')
            elif args.command == 'volume':
                track = next((item for index, item in enumerate(project.audio_tracks) if item.id == args.clip or str(index) == args.clip), None)
                if track: project = set_audio_track_volume(project, track.id, args.value)
                else: project = set_clip_volume(project, _clip_id(project, args.clip), args.value)
                manager.save(project); print('Saved audio-track volume.' if track else 'Saved clip volume.')
            elif args.command == 'speed':
                project = set_clip_speed(project, _clip_id(project, args.clip), args.value)
                manager.save(project); print(f'Saved {args.value:g}x playback speed.')
            elif args.command == 'effect':
                project = add_clip_effect(project, _clip_id(project, args.clip), VideoEffect(type=args.effect, amount=args.amount))
                manager.save(project); print(f'Saved {args.effect} effect. It will be applied during real export.')
            elif args.command == 'resize':
                project = project.model_copy(update={'export': ExportSettings(resolution=args.resolution, scale_mode=args.mode)})
                manager.save(project); print(f'Saved {args.resolution} {args.mode} export settings.')
            elif args.command == 'title':
                title = TextOverlay(id=__import__('uuid').uuid4().hex, text=args.text, start_seconds=args.start, end_seconds=args.end, x=args.x, y=args.y, font_size=args.size, color=args.color, animation=args.animation)
                project = project.model_copy(update={'titles': [*project.titles, title]})
                manager.save(project); print('Saved title overlay. It will be rasterized during actual export.')
            elif args.command == 'apply-plan':
                payload = json.loads(Path(args.json_file).read_text(encoding='utf-8'))
                project = execute_validated_plan(project, payload)
                manager.save(project); print('Validated registered edit operations and saved the project.')
            elif args.command == 'plan':
                proposal = plan_edit_request(args.instruction, project, endpoint=args.endpoint, model=args.model)
                print('Validated proposal only. Review it, save it to a JSON file, then use apply-plan to apply it.')
                print(proposal.model_dump_json(indent=2))
            elif args.command == 'export':
                if args.output:
                    target = Path(args.output).expanduser().resolve()
                else:
                    export_dir = manager.project_dir(project.id) / 'exports'
                    export_dir.mkdir(exist_ok=True)
                    stamp = datetime.now().strftime('%Y%m%d-%H%M%S')
                    safe_name = re.sub(r'[^A-Za-z0-9_-]+', '-', project.name).strip('-') or 'jarvis-video'
                    target = export_dir / f'{safe_name}-{stamp}.mp4'
                result = export_project(project, manager, target, on_progress=lambda percent, status: print(f'\r{percent:5.1f}% · {status}', end='', flush=True))
                print(f'\nVerified video: {result}')
        return 0
    except (ValueError, OSError, RuntimeError) as error:
        print(f'Error: {error}')
        return 2
