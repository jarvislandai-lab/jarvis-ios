from __future__ import annotations

from typing import Annotated, Literal, Union

from pydantic import BaseModel, ConfigDict, Field, model_validator


class StrictModel(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)


class MediaAsset(StrictModel):
    id: str
    name: str
    stored_name: str
    media_type: Literal['video', 'audio']
    duration_seconds: float
    size_bytes: int
    width: int | None = None
    height: int | None = None
    has_audio: bool = False


class VideoClip(StrictModel):
    id: str
    asset_id: str
    source_start: float = 0
    source_end: float
    volume: float = 1
    speed: float = 1
    effects: list['VideoEffect'] = Field(default_factory=list)

    @model_validator(mode='after')
    def validate_clip(self):
        if self.source_start < 0 or self.source_end <= self.source_start:
            raise ValueError('A video clip needs a positive source range.')
        if not 0 <= self.volume <= 4:
            raise ValueError('Clip volume must be between 0 and 4.')
        if not 0.25 <= self.speed <= 4:
            raise ValueError('Clip speed must be between 0.25x and 4x.')
        return self


class VideoEffect(StrictModel):
    type: Literal['grayscale', 'sepia', 'cinematic', 'brightness', 'contrast', 'saturation', 'blur', 'sharpen', 'vignette', 'fade_in', 'fade_out']
    amount: float = 1

    @model_validator(mode='after')
    def validate_effect(self):
        if self.type in ('fade_in', 'fade_out'):
            if not 0 < self.amount <= 30: raise ValueError('Fade duration must be greater than 0 and at most 30 seconds.')
        elif self.type == 'brightness':
            if not -1 <= self.amount <= 1: raise ValueError('Brightness must be between -1 and 1.')
        elif self.type == 'contrast':
            if not 0.1 <= self.amount <= 3: raise ValueError('Contrast must be between 0.1 and 3.')
        elif self.type == 'saturation':
            if not 0 <= self.amount <= 3: raise ValueError('Saturation must be between 0 and 3.')
        elif self.type in ('blur', 'sharpen'):
            if not 0.1 <= self.amount <= 10: raise ValueError('Blur or sharpness amount must be between 0.1 and 10.')
        elif self.type == 'vignette' and not 0.1 <= self.amount <= 3:
            raise ValueError('Vignette strength must be between 0.1 and 3.')
        return self


VideoClip.model_rebuild()


class AudioTrack(StrictModel):
    id: str
    asset_id: str
    source_start: float = 0
    timeline_start: float = 0
    duration_seconds: float | None = None
    volume: float = 1

    @model_validator(mode='after')
    def validate_track(self):
        if min(self.source_start, self.timeline_start) < 0:
            raise ValueError('Audio timing cannot be negative.')
        if self.duration_seconds is not None and self.duration_seconds <= 0:
            raise ValueError('Audio duration must be positive.')
        if not 0 <= self.volume <= 4:
            raise ValueError('Audio volume must be between 0 and 4.')
        return self


class TextOverlay(StrictModel):
    id: str
    text: str
    start_seconds: float
    end_seconds: float
    x: int = 48
    y: int = 48
    font_size: int = 46
    color: str = 'white'
    animation: Literal['none', 'fade_in'] = 'none'

    @model_validator(mode='after')
    def validate_overlay(self):
        if not self.text.strip() or len(self.text) > 500:
            raise ValueError('Title text must contain 1 to 500 characters.')
        if self.start_seconds < 0 or self.end_seconds <= self.start_seconds:
            raise ValueError('Title end must be after its start.')
        if not 12 <= self.font_size <= 160:
            raise ValueError('Title font size must be between 12 and 160.')
        if not (self.color.isalpha() or self.color.startswith('#')):
            raise ValueError('Title color must be a named color or hexadecimal value.')
        return self


class ExportSettings(StrictModel):
    resolution: Literal['original', '720p', '1080p'] = '720p'
    scale_mode: Literal['fit', 'fill'] = 'fit'
    fps: int = 30
    video_bitrate: str = '4M'
    audio_bitrate: str = '128k'

    @model_validator(mode='after')
    def validate_export(self):
        if not 12 <= self.fps <= 60:
            raise ValueError('Frame rate must be between 12 and 60 fps.')
        if not self.video_bitrate.endswith(('k', 'M')) or not self.audio_bitrate.endswith('k'):
            raise ValueError('Bitrates must use FFmpeg k or M suffixes.')
        return self


class VideoProject(StrictModel):
    schema_version: Literal[1] = 1
    id: str
    name: str
    created_at: str
    updated_at: str
    media: list[MediaAsset] = Field(default_factory=list)
    clips: list[VideoClip] = Field(default_factory=list)
    audio_tracks: list[AudioTrack] = Field(default_factory=list)
    titles: list[TextOverlay] = Field(default_factory=list)
    export: ExportSettings = Field(default_factory=ExportSettings)

    @model_validator(mode='after')
    def validate_references(self):
        ids = {asset.id for asset in self.media}
        if len(ids) != len(self.media):
            raise ValueError('Media IDs must be unique.')
        if any(clip.asset_id not in ids for clip in self.clips):
            raise ValueError('A video clip references missing media.')
        if any(track.asset_id not in ids for track in self.audio_tracks):
            raise ValueError('An audio track references missing media.')
        if any(asset.media_type != 'video' for asset in self.media if asset.id in {clip.asset_id for clip in self.clips}):
            raise ValueError('Video clips can only use video media.')
        if any(asset.media_type != 'audio' for asset in self.media if asset.id in {track.asset_id for track in self.audio_tracks}):
            raise ValueError('Audio tracks can only use audio media.')
        return self


class TrimOperation(StrictModel):
    type: Literal['trim']
    clip_id: str
    start_seconds: float
    end_seconds: float


class SplitOperation(StrictModel):
    type: Literal['split']
    clip_id: str
    at_seconds: float


class ReorderOperation(StrictModel):
    type: Literal['reorder']
    clip_id: str
    position: int


class DeleteOperation(StrictModel):
    type: Literal['delete_clip']
    clip_id: str


class ResizeOperation(StrictModel):
    type: Literal['resize']
    resolution: Literal['original', '720p', '1080p']
    scale_mode: Literal['fit', 'fill'] = 'fit'


class VolumeOperation(StrictModel):
    type: Literal['volume']
    track_id: str
    volume: float

    @model_validator(mode='after')
    def validate_volume(self):
        if not 0 <= self.volume <= 4:
            raise ValueError('Volume must be between 0 and 4.')
        return self


class SpeedOperation(StrictModel):
    type: Literal['speed']
    clip_id: str
    speed: float

    @model_validator(mode='after')
    def validate_speed(self):
        if not 0.25 <= self.speed <= 4: raise ValueError('Clip speed must be between 0.25x and 4x.')
        return self


class EffectOperation(StrictModel):
    type: Literal['effect']
    clip_id: str
    effect: VideoEffect


class TitleOperation(StrictModel):
    type: Literal['title']
    text: str
    start_seconds: float
    end_seconds: float
    x: int = 48
    y: int = 48
    font_size: int = 46
    color: str = 'white'
    animation: Literal['none', 'fade_in'] = 'none'


EditOperation = Annotated[Union[TrimOperation, SplitOperation, ReorderOperation, DeleteOperation, ResizeOperation, VolumeOperation, SpeedOperation, EffectOperation, TitleOperation], Field(discriminator='type')]


class EditPlan(StrictModel):
    operations: list[EditOperation]
    output: ExportSettings = Field(default_factory=ExportSettings)


def validate_edit_plan(payload: object) -> EditPlan:
    """Strict structured plan boundary; unknown operation types and fields fail closed."""
    return EditPlan.model_validate(payload)
