from __future__ import annotations

import hashlib
import json
import shutil
import subprocess
import tempfile
import threading
import unittest
from unittest.mock import patch
from pathlib import Path

from video_engine.export_engine import ExportCancelled, export_project, extract_audio
from video_engine.edit_planner import plan_edit_request
from video_engine.media_probe import MediaError, probe_media
from video_engine.models import ExportSettings, TextOverlay, VideoClip, VideoEffect, validate_edit_plan
from video_engine.project_manager import ProjectManager
from video_engine.scene_detection import choose_montage_segments, detect_scenes
from video_engine.subtitle_engine import burn_subtitles, transcribe_video_to_srt, write_srt
from video_engine.timeline import add_clip_effect, delete_clip, reorder_clip, set_audio_track_volume, set_clip_speed, set_clip_volume, split_clip, trim_clip


FFMPEG = shutil.which('ffmpeg')
FFPROBE = shutil.which('ffprobe')


@unittest.skipUnless(FFMPEG and FFPROBE, 'FFmpeg and FFprobe are required for generated-media tests.')
class VideoEngineTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix='jarvis-video-tests-')
        self.root = Path(self.temporary.name)
        self.manager = ProjectManager(self.root / 'workspace')
        self.original = self.root / 'clip-source.mp4'
        subprocess.run([
            FFMPEG, '-hide_banner', '-loglevel', 'error', '-y',
            '-f', 'lavfi', '-i', 'testsrc2=size=160x120:rate=12',
            '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100',
            '-t', '2.4', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', str(self.original),
        ], check=True, timeout=30)
        self.original_hash = hashlib.sha256(self.original.read_bytes()).hexdigest()
        self.project = self.manager.create('Generated edit test')

    def tearDown(self):
        self.temporary.cleanup()

    def import_video(self):
        project, asset = self.manager.import_media(self.project.id, self.original)
        self.project = project
        return asset

    def test_probe_import_save_reopen_and_source_preservation(self):
        info = probe_media(self.original)
        self.assertEqual(info['media_type'], 'video')
        self.assertTrue(info['has_audio'])
        self.assertGreater(info['duration_seconds'], 2)
        asset = self.import_video()
        reopened = self.manager.load(self.project.id)
        copied = self.manager.media_path(reopened, asset)
        self.assertEqual(hashlib.sha256(self.original.read_bytes()).hexdigest(), self.original_hash)
        self.assertNotEqual(copied.resolve(), self.original.resolve())
        self.assertEqual(reopened.media[0].id, asset.id)

    def test_trim_split_reorder_volume_delete_are_saved_timeline_operations(self):
        self.import_video()
        first = self.project.clips[0].id
        self.project = trim_clip(self.project, first, 0.2, 2.0)
        self.assertAlmostEqual(self.project.clips[0].source_end - self.project.clips[0].source_start, 1.8)
        self.project = split_clip(self.project, first, 0.6)
        self.assertEqual(len(self.project.clips), 2)
        self.project = reorder_clip(self.project, self.project.clips[0].id, 1)
        self.assertAlmostEqual(self.project.clips[0].source_start, 0.8)
        self.project = set_clip_volume(self.project, self.project.clips[0].id, 0.25)
        self.assertEqual(self.project.clips[0].volume, 0.25)
        self.project = delete_clip(self.project, self.project.clips[1].id)
        self.assertEqual(len(self.project.clips), 1)
        self.manager.save(self.project)
        self.assertEqual(len(self.manager.load(self.project.id).clips), 1)
        with self.assertRaises(ValueError):
            trim_clip(self.project, self.project.clips[0].id, 0, 20)

    def test_real_export_renders_merge_resize_title_and_audio_then_ffprobe_verifies(self):
        asset = self.import_video()
        original_clip = self.project.clips[0]
        self.project = split_clip(self.project, original_clip.id, 1.1)
        self.project = reorder_clip(self.project, self.project.clips[0].id, 1)
        self.project = set_clip_volume(self.project, self.project.clips[0].id, 0.35)
        self.project = self.project.model_copy(update={
            'titles': [self.project.titles[0].model_copy(update={'text': 'Generated test', 'start_seconds': 0.1, 'end_seconds': 0.8, 'font_size': 24})] if self.project.titles else [],
        })
        self.project = self.project.model_copy(update={'titles': [TextOverlay(id='title-1', text='JARVIS test', start_seconds=0.1, end_seconds=0.8, font_size=24, animation='fade_in')]})
        progress = []
        output = self.root / 'exports' / 'render.mp4'
        result = export_project(self.project, self.manager, output, on_progress=lambda percent, status: progress.append((percent, status)))
        details = probe_media(result)
        self.assertEqual(details['media_type'], 'video')
        self.assertTrue(details['has_audio'])
        self.assertEqual((details['width'], details['height']), (1280, 720))
        self.assertGreater(details['duration_seconds'], 2)
        self.assertEqual(progress[-1][0], 100)
        self.assertTrue(any(percent < 100 for percent, _ in progress))
        self.assertEqual(hashlib.sha256(self.original.read_bytes()).hexdigest(), self.original_hash)
        with self.assertRaises(FileExistsError):
            export_project(self.project, self.manager, output)

    def test_real_grayscale_and_speed_filters_render_valid_shorter_video(self):
        self.import_video()
        clip_id = self.project.clips[0].id
        self.project = set_clip_speed(self.project, clip_id, 2.0)
        self.project = add_clip_effect(self.project, clip_id, VideoEffect(type='grayscale'))
        self.project = self.project.model_copy(update={'export': ExportSettings(resolution='original', fps=12)})
        output = export_project(self.project, self.manager, self.root / 'exports' / 'gray-fast.mp4')
        info = probe_media(output)
        self.assertAlmostEqual(info['duration_seconds'], 1.2, delta=0.2)
        frame = subprocess.run([FFMPEG, '-hide_banner', '-loglevel', 'error', '-ss', '0.6', '-i', str(output), '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'], check=True, capture_output=True, timeout=30).stdout
        self.assertGreater(len(frame), 0)
        self.assertLess(max(abs(frame[index] - frame[index + 1]) for index in range(0, min(len(frame) - 2, 30000), 3) for _ in [0]), 12)

    def test_scene_detection_renders_thumbnails_and_creates_a_real_scene_aware_montage(self):
        cuts = self.root / 'scene-cuts.mp4'
        subprocess.run([
            FFMPEG, '-hide_banner', '-loglevel', 'error', '-y',
            '-f', 'lavfi', '-i', 'color=c=red:s=160x120:r=12:d=1.2',
            '-f', 'lavfi', '-i', 'color=c=blue:s=160x120:r=12:d=1.2',
            '-filter_complex', '[0:v][1:v]concat=n=2:v=1:a=0,format=yuv420p[v]', '-map', '[v]', '-c:v', 'libx264', '-preset', 'ultrafast', str(cuts),
        ], check=True, timeout=30)
        scenes = detect_scenes(cuts, threshold=0.2, thumbnails_dir=self.root / 'scene-thumbnails')
        self.assertGreaterEqual(len(scenes), 2)
        self.assertTrue(all(scene.duration_seconds > 0 for scene in scenes))
        self.assertTrue(all(scene.thumbnail and Path(scene.thumbnail).stat().st_size > 0 for scene in scenes))
        segments = choose_montage_segments(scenes, target_seconds=1.5)
        self.assertEqual(len(segments), 2)
        project = self.manager.create('Actual scene montage')
        project, asset = self.manager.import_media(project.id, cuts)
        project = project.model_copy(update={'clips': [
            VideoClip(id=f'scene-{index}', asset_id=asset.id, source_start=start, source_end=end)
            for index, (start, end) in enumerate(segments)
        ], 'export': ExportSettings(resolution='original', fps=12)})
        output = export_project(project, self.manager, self.root / 'exports' / 'scene-montage.mp4')
        info = probe_media(output)
        self.assertEqual(info['media_type'], 'video')
        self.assertAlmostEqual(info['duration_seconds'], 1.5, delta=0.2)

    def test_srt_timing_and_burned_subtitle_export_are_real_and_cached_whisper_never_downloads(self):
        subtitle_file = write_srt([{'start': 0.1, 'end': 0.9, 'text': 'JARVIS subtitle test'}], self.root / 'captions.srt')
        self.assertIn('00:00:00,100 --> 00:00:00,900', subtitle_file.read_text(encoding='utf-8'))
        self.import_video()
        output = burn_subtitles(self.original, subtitle_file, self.root / 'exports' / 'with-captions.mp4')
        info = probe_media(output)
        self.assertEqual(info['media_type'], 'video')
        self.assertTrue(info['has_audio'])
        self.assertGreater(info['duration_seconds'], 2)
        empty_cache = self.root / 'empty-whisper-cache'
        with self.assertRaisesRegex(RuntimeError, 'will not download models automatically'):
            transcribe_video_to_srt(self.original, self.root / 'not-created.srt', cache_dir=empty_cache)
        self.assertFalse((self.root / 'not-created.srt').exists())

    def test_imported_music_is_mixed_and_volume_adjustment_renders(self):
        self.import_video()
        music = self.root / 'background.wav'
        subprocess.run([FFMPEG, '-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=880:sample_rate=44100', '-t', '1.5', str(music)], check=True, timeout=30)
        self.project, _ = self.manager.import_media(self.project.id, music)
        track = self.project.audio_tracks[-1]
        self.project = set_audio_track_volume(self.project, track.id, 0.2)
        output = export_project(self.project, self.manager, self.root / 'exports' / 'music-mix.mp4')
        self.assertTrue(probe_media(output)['has_audio'])
        self.assertGreater(output.stat().st_size, 20_000)

    def test_audio_extraction_uses_real_ffmpeg_output(self):
        self.import_video()
        result = extract_audio(self.original, self.root / 'exports' / 'sound.m4a')
        self.assertEqual(probe_media(result)['media_type'], 'audio')
        self.assertGreater(result.stat().st_size, 1000)

    def test_cancelled_export_leaves_no_output_or_partial_files(self):
        self.import_video()
        cancellation = threading.Event()
        cancellation.set()
        output = self.root / 'exports' / 'cancelled.mp4'
        with self.assertRaises(ExportCancelled):
            export_project(self.project, self.manager, output, cancel=cancellation)
        self.assertFalse(output.exists())
        self.assertFalse(list(output.parent.glob('*.partial.mp4')) if output.parent.exists() else [])

    def test_strict_plan_rejects_unknown_operations_and_unsafe_fields(self):
        clip = self.import_video()
        plan = validate_edit_plan({'operations': [{'type': 'split', 'clip_id': self.project.clips[0].id, 'at_seconds': 1.0}]})
        self.assertEqual(plan.operations[0].type, 'split')
        with self.assertRaises(ValueError):
            validate_edit_plan({'operations': [{'type': 'run_shell', 'command': 'del *'}]})
        with self.assertRaises(ValueError):
            validate_edit_plan({'operations': [{'type': 'split', 'clip_id': clip.id, 'at_seconds': 1.0, 'command': 'anything'}]})

    def test_optional_ollama_plan_is_loopback_only_and_strictly_validated(self):
        asset = self.import_video()
        clip_id = self.project.clips[0].id
        response_data = {'message': {'content': json.dumps({'operations': [{'type': 'effect', 'clip_id': clip_id, 'effect': {'type': 'grayscale'}}]})}}

        class FakeResponse:
            def __enter__(self): return self
            def __exit__(self, *_): return False
            def read(self, _limit): return json.dumps(response_data).encode('utf-8')

        with patch('video_engine.edit_planner.urllib.request.urlopen', return_value=FakeResponse()) as request:
            plan = plan_edit_request('Turn this clip black and white', self.project, model='qwen-installed')
        self.assertEqual(plan.operations[0].type, 'effect')
        self.assertIn(asset.name, request.call_args.args[0].data.decode('utf-8'))
        with self.assertRaisesRegex(ValueError, 'loopback'):
            plan_edit_request('Make a montage', self.project, endpoint='http://192.168.0.5:11434')
        response_data['message']['content'] = json.dumps({'operations': [{'type': 'run_shell', 'command': 'unsafe'}]})
        with patch('video_engine.edit_planner.urllib.request.urlopen', return_value=FakeResponse()):
            with self.assertRaisesRegex(ValueError, 'failed validation'):
                plan_edit_request('Do whatever the model says', self.project)

    def test_invalid_media_and_path_traversal_are_rejected(self):
        invalid = self.root / 'broken.mp4'
        invalid.write_text('not a media file', encoding='utf-8')
        with self.assertRaises(MediaError):
            probe_media(invalid)
        with self.assertRaises(ValueError):
            self.manager.load('../../outside')

    def test_project_can_be_renamed_and_deleted_without_touching_original_media(self):
        self.import_video()
        renamed = self.manager.rename(self.project.id, 'Renamed project')
        self.assertEqual(self.manager.load(renamed.id).name, 'Renamed project')
        self.manager.delete(renamed.id)
        self.assertFalse(self.manager.project_dir(renamed.id).exists())
        self.assertTrue(self.original.exists())
        self.assertEqual(hashlib.sha256(self.original.read_bytes()).hexdigest(), self.original_hash)


if __name__ == '__main__':
    unittest.main()
