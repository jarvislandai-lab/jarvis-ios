from __future__ import annotations

import json
import os
import shutil
import uuid
from datetime import datetime, timezone
from pathlib import Path

from .media_probe import AUDIO_EXTENSIONS, VIDEO_EXTENSIONS, MediaError, probe_media
from .models import AudioTrack, MediaAsset, VideoClip, VideoProject

MAX_MEDIA_BYTES = 4 * 1024 * 1024 * 1024


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


class ProjectManager:
    def __init__(self, root: str | Path | None = None):
        if root is None:
            base = Path(os.environ.get('LOCALAPPDATA') or Path.home())
            root = base / 'JARVIS' / 'VideoStudio'
        self.root = Path(root).expanduser().resolve()
        self.projects_dir = self.root / 'projects'
        self.projects_dir.mkdir(parents=True, exist_ok=True)

    def _project_id(self, project_id: str) -> str:
        try:
            return str(uuid.UUID(project_id))
        except (ValueError, TypeError, AttributeError) as error:
            raise ValueError('Project ID is invalid.') from error

    def project_dir(self, project_id: str) -> Path:
        target = (self.projects_dir / self._project_id(project_id)).resolve()
        if target.parent != self.projects_dir:
            raise ValueError('Project path is outside the approved workspace.')
        return target

    def media_path(self, project: VideoProject, asset: MediaAsset) -> Path:
        target = (self.project_dir(project.id) / 'media' / asset.stored_name).resolve()
        expected = (self.project_dir(project.id) / 'media').resolve()
        if target.parent != expected or not target.is_file():
            raise ValueError('Project media is missing or outside the approved media folder.')
        return target

    def create(self, name: str) -> VideoProject:
        clean_name = name.strip()
        if not clean_name or len(clean_name) > 100:
            raise ValueError('Project name must contain 1 to 100 characters.')
        now = utc_now()
        project = VideoProject(id=str(uuid.uuid4()), name=clean_name, created_at=now, updated_at=now)
        directory = self.project_dir(project.id)
        (directory / 'media').mkdir(parents=True, exist_ok=False)
        self.save(project)
        return project

    def save(self, project: VideoProject) -> VideoProject:
        current = project.model_copy(update={'updated_at': utc_now()})
        directory = self.project_dir(current.id)
        if not directory.is_dir():
            raise ValueError('Project directory does not exist.')
        path = directory / 'project.json'
        temporary = directory / f'.project.{uuid.uuid4().hex}.tmp'
        temporary.write_text(current.model_dump_json(indent=2), encoding='utf-8')
        temporary.replace(path)
        return current

    def load(self, project_id: str) -> VideoProject:
        path = self.project_dir(project_id) / 'project.json'
        if not path.is_file():
            raise FileNotFoundError('Video project was not found.')
        try:
            return VideoProject.model_validate_json(path.read_text(encoding='utf-8'))
        except (ValueError, json.JSONDecodeError) as error:
            raise ValueError('Saved video project is invalid or has unsupported fields.') from error

    def list(self) -> list[VideoProject]:
        projects: list[VideoProject] = []
        for path in self.projects_dir.glob('*/project.json'):
            try:
                projects.append(self.load(path.parent.name))
            except (ValueError, FileNotFoundError):
                continue
        return sorted(projects, key=lambda item: item.updated_at, reverse=True)

    def rename(self, project_id: str, name: str) -> VideoProject:
        clean_name = name.strip()
        if not clean_name or len(clean_name) > 100:
            raise ValueError('Project name must contain 1 to 100 characters.')
        project = self.load(project_id).model_copy(update={'name': clean_name})
        return self.save(project)

    def delete(self, project_id: str) -> None:
        directory = self.project_dir(project_id)
        if not (directory / 'project.json').is_file():
            raise FileNotFoundError('Video project was not found.')
        shutil.rmtree(directory)

    def import_media(self, project_id: str, source: str | Path) -> tuple[VideoProject, MediaAsset]:
        project = self.load(project_id)
        source_path = Path(source).expanduser().resolve()
        if not source_path.is_file():
            raise FileNotFoundError('The selected media file does not exist.')
        if source_path.suffix.lower() not in VIDEO_EXTENSIONS | AUDIO_EXTENSIONS:
            raise MediaError('Choose a supported video or audio file.')
        if source_path.stat().st_size <= 0 or source_path.stat().st_size > MAX_MEDIA_BYTES:
            raise MediaError('Media file must be between 1 byte and 4 GB.')
        details = probe_media(source_path)
        asset_id = str(uuid.uuid4())
        stored_name = f'{asset_id}{source_path.suffix.lower()}'
        media_directory = self.project_dir(project.id) / 'media'
        media_directory.mkdir(parents=True, exist_ok=True)
        destination = (media_directory / stored_name).resolve()
        if destination.parent != media_directory.resolve():
            raise ValueError('Import path is outside the project media folder.')
        temporary = media_directory / f'.{asset_id}.importing'
        try:
            with source_path.open('rb') as input_file, temporary.open('xb') as output_file:
                shutil.copyfileobj(input_file, output_file, length=1024 * 1024)
            temporary.replace(destination)
            asset = MediaAsset(id=asset_id, name=source_path.name, stored_name=stored_name, **details)
            clips = project.clips
            tracks = project.audio_tracks
            if asset.media_type == 'video':
                clips = [*clips, VideoClip(id=str(uuid.uuid4()), asset_id=asset.id, source_end=asset.duration_seconds)]
            else:
                tracks = [*tracks, AudioTrack(id=str(uuid.uuid4()), asset_id=asset.id, duration_seconds=asset.duration_seconds)]
            updated = project.model_copy(update={'media': [*project.media, asset], 'clips': clips, 'audio_tracks': tracks})
            return self.save(updated), asset
        except Exception:
            temporary.unlink(missing_ok=True)
            destination.unlink(missing_ok=True)
            raise
