from __future__ import annotations

import uuid

from .models import AudioTrack, EditPlan, TextOverlay, VideoClip, VideoEffect, VideoProject, validate_edit_plan


def _clip_index(project: VideoProject, clip_id: str) -> int:
    for index, clip in enumerate(project.clips):
        if clip.id == clip_id:
            return index
    raise ValueError('Video clip was not found in this project.')


def trim_clip(project: VideoProject, clip_id: str, start_seconds: float, end_seconds: float) -> VideoProject:
    index = _clip_index(project, clip_id)
    clip = project.clips[index]
    start = clip.source_start + start_seconds
    end = clip.source_start + end_seconds
    if start_seconds < 0 or end_seconds <= start_seconds or end > clip.source_end:
        raise ValueError('Trim range must fit inside the selected clip.')
    clips = list(project.clips)
    clips[index] = clip.model_copy(update={'source_start': start, 'source_end': end})
    return project.model_copy(update={'clips': clips})


def split_clip(project: VideoProject, clip_id: str, at_seconds: float) -> VideoProject:
    index = _clip_index(project, clip_id)
    clip = project.clips[index]
    duration = clip.source_end - clip.source_start
    if at_seconds <= 0 or at_seconds >= duration:
        raise ValueError('Split point must be inside the selected clip.')
    left = clip.model_copy(update={'source_end': clip.source_start + at_seconds})
    right = clip.model_copy(update={'id': str(uuid.uuid4()), 'source_start': clip.source_start + at_seconds})
    clips = list(project.clips)
    clips[index:index + 1] = [left, right]
    return project.model_copy(update={'clips': clips})


def reorder_clip(project: VideoProject, clip_id: str, position: int) -> VideoProject:
    if position < 0 or position >= len(project.clips):
        raise ValueError('Timeline position is outside the current clip list.')
    clips = list(project.clips)
    current = _clip_index(project, clip_id)
    item = clips.pop(current)
    clips.insert(position, item)
    return project.model_copy(update={'clips': clips})


def delete_clip(project: VideoProject, clip_id: str) -> VideoProject:
    index = _clip_index(project, clip_id)
    clips = list(project.clips)
    clips.pop(index)
    return project.model_copy(update={'clips': clips})


def set_clip_volume(project: VideoProject, clip_id: str, volume: float) -> VideoProject:
    index = _clip_index(project, clip_id)
    clips = list(project.clips)
    clips[index] = clips[index].model_copy(update={'volume': volume})
    return project.model_copy(update={'clips': clips})


def set_clip_speed(project: VideoProject, clip_id: str, speed: float) -> VideoProject:
    index = _clip_index(project, clip_id)
    validated = VideoClip(id=project.clips[index].id, asset_id=project.clips[index].asset_id, source_start=project.clips[index].source_start, source_end=project.clips[index].source_end, speed=speed, volume=project.clips[index].volume, effects=project.clips[index].effects)
    clips = list(project.clips); clips[index] = validated
    return project.model_copy(update={'clips': clips})


def add_clip_effect(project: VideoProject, clip_id: str, effect: VideoEffect) -> VideoProject:
    index = _clip_index(project, clip_id)
    clips = list(project.clips)
    clips[index] = clips[index].model_copy(update={'effects': [*clips[index].effects, effect]})
    return project.model_copy(update={'clips': clips})


def add_audio_track(project: VideoProject, track: AudioTrack) -> VideoProject:
    if track.asset_id not in {item.id for item in project.media}:
        raise ValueError('Audio asset was not imported into this project.')
    return project.model_copy(update={'audio_tracks': [*project.audio_tracks, track]})


def set_audio_track_volume(project: VideoProject, track_id: str, volume: float) -> VideoProject:
    if not 0 <= volume <= 4: raise ValueError('Audio volume must be between 0 and 4.')
    if not any(track.id == track_id for track in project.audio_tracks): raise ValueError('Audio track was not found in this project.')
    tracks = [AudioTrack.model_validate({**track.model_dump(), 'volume': volume}) if track.id == track_id else track for track in project.audio_tracks]
    return project.model_copy(update={'audio_tracks': tracks})


def execute_validated_plan(project: VideoProject, payload: object) -> VideoProject:
    plan: EditPlan = validate_edit_plan(payload)
    result = project
    for operation in plan.operations:
        if operation.type == 'trim':
            result = trim_clip(result, operation.clip_id, operation.start_seconds, operation.end_seconds)
        elif operation.type == 'split':
            result = split_clip(result, operation.clip_id, operation.at_seconds)
        elif operation.type == 'reorder':
            result = reorder_clip(result, operation.clip_id, operation.position)
        elif operation.type == 'delete_clip':
            result = delete_clip(result, operation.clip_id)
        elif operation.type == 'resize':
            result = result.model_copy(update={'export': result.export.model_copy(update={'resolution': operation.resolution, 'scale_mode': operation.scale_mode})})
        elif operation.type == 'volume':
            if any(track.id == operation.track_id for track in result.audio_tracks):
                result = set_audio_track_volume(result, operation.track_id, operation.volume)
            else:
                result = set_clip_volume(result, operation.track_id, operation.volume)
        elif operation.type == 'speed':
            result = set_clip_speed(result, operation.clip_id, operation.speed)
        elif operation.type == 'effect':
            result = add_clip_effect(result, operation.clip_id, operation.effect)
        elif operation.type == 'title':
            title = TextOverlay(id=str(uuid.uuid4()), text=operation.text, start_seconds=operation.start_seconds, end_seconds=operation.end_seconds, x=operation.x, y=operation.y, font_size=operation.font_size, color=operation.color, animation=operation.animation)
            result = result.model_copy(update={'titles': [*result.titles, title]})
    return result.model_copy(update={'export': plan.output})
