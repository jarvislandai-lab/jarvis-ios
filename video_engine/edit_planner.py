from __future__ import annotations

import json
import urllib.error
import urllib.request
from urllib.parse import urlparse

from .models import EditPlan, VideoProject, validate_edit_plan
from .timeline import execute_validated_plan


def _local_endpoint(value: str) -> str:
    parsed = urlparse(value)
    if parsed.scheme != 'http' or parsed.hostname not in {'127.0.0.1', '::1'} or parsed.port != 11434 or parsed.path not in ('', '/') or parsed.username or parsed.password or parsed.query or parsed.fragment:
        raise ValueError('Ollama planner must use the local loopback URL http://127.0.0.1:11434. The engine does not contact a public host.')
    return value.rstrip('/')


def plan_edit_request(request: str, project: VideoProject, endpoint: str = 'http://127.0.0.1:11434', model: str = 'qwen3.5:0.8b', timeout: float = 120) -> EditPlan:
    if not request.strip() or len(request) > 4000:
        raise ValueError('Describe the edit in 1 to 4000 characters.')
    if not model.strip() or len(model) > 128:
        raise ValueError('Choose an installed Ollama model name.')
    endpoint = _local_endpoint(endpoint)
    clip_context = [{
        'clip_id': clip.id,
        'source_name': next(item.name for item in project.media if item.id == clip.asset_id),
        'duration_seconds': round(clip.source_end - clip.source_start, 3),
        'source_start': clip.source_start,
        'source_end': clip.source_end,
        'speed': clip.speed,
    } for clip in project.clips]
    schema = {
        'operations': [
            {'type': 'trim', 'clip_id': 'existing clip id', 'start_seconds': 0, 'end_seconds': 10},
            {'type': 'split', 'clip_id': 'existing clip id', 'at_seconds': 5},
            {'type': 'reorder', 'clip_id': 'existing clip id', 'position': 0},
            {'type': 'delete_clip', 'clip_id': 'existing clip id'},
            {'type': 'resize', 'resolution': '720p', 'scale_mode': 'fit'},
            {'type': 'volume', 'track_id': 'existing clip or audio-track id', 'volume': 0.8},
            {'type': 'speed', 'clip_id': 'existing clip id', 'speed': 1.5},
            {'type': 'effect', 'clip_id': 'existing clip id', 'effect': {'type': 'grayscale', 'amount': 1}},
            {'type': 'title', 'text': 'Title', 'start_seconds': 0, 'end_seconds': 3, 'x': 48, 'y': 48, 'font_size': 46, 'color': 'white', 'animation': 'fade_in'},
        ],
        'output': {'resolution': '720p', 'scale_mode': 'fit', 'fps': 30, 'video_bitrate': '4M', 'audio_bitrate': '128k'},
    }
    system = (
        'Return only a JSON edit plan object. Do not return shell commands, Python code, prose, or unknown operation types. '
        'Use only the registered schema examples. Never invent clip IDs. If the request cannot be expressed exactly by supported operations, return {"operations":[]} . '
        'All operation parameters must be bounded and refer to the supplied timeline. Source ranges use seconds relative to the original clip.'
    )
    body = json.dumps({'model': model, 'stream': False, 'format': 'json', 'options': {'temperature': 0}, 'messages': [
        {'role': 'system', 'content': system + '\nSchema example: ' + json.dumps(schema)},
        {'role': 'user', 'content': json.dumps({'timeline': clip_context, 'request': request}, ensure_ascii=False)},
    ]}).encode('utf-8')
    request_object = urllib.request.Request(f'{endpoint}/api/chat', data=body, headers={'Content-Type': 'application/json'}, method='POST')
    try:
        with urllib.request.urlopen(request_object, timeout=timeout) as response:
            result = json.loads(response.read(2 * 1024 * 1024).decode('utf-8'))
    except urllib.error.URLError as error:
        raise RuntimeError('The configured local Ollama server is unavailable. Start Ollama and confirm that the selected model is already installed.') from error
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise RuntimeError('Ollama returned an invalid JSON response.') from error
    raw_plan = result.get('message', {}).get('content') if isinstance(result, dict) else None
    if not isinstance(raw_plan, str):
        raise RuntimeError('Ollama returned no edit plan.')
    try:
        plan = validate_edit_plan(json.loads(raw_plan))
        execute_validated_plan(project, plan.model_dump())
    except (ValueError, TypeError, json.JSONDecodeError) as error:
        raise ValueError(f'The proposed plan failed validation and was not applied: {error}') from error
    if not plan.operations:
        raise ValueError('The request could not be expressed using the currently supported editing operations. No plan was applied.')
    return plan
