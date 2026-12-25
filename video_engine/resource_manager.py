from __future__ import annotations

import ctypes
import shutil
from pathlib import Path


def available_memory_bytes() -> int | None:
    if hasattr(ctypes, 'windll'):
        class MemoryStatus(ctypes.Structure):
            _fields_ = [
                ('dwLength', ctypes.c_ulong), ('dwMemoryLoad', ctypes.c_ulong),
                ('ullTotalPhys', ctypes.c_ulonglong), ('ullAvailPhys', ctypes.c_ulonglong),
                ('ullTotalPageFile', ctypes.c_ulonglong), ('ullAvailPageFile', ctypes.c_ulonglong),
                ('ullTotalVirtual', ctypes.c_ulonglong), ('ullAvailVirtual', ctypes.c_ulonglong),
                ('ullAvailExtendedVirtual', ctypes.c_ulonglong),
            ]
        status = MemoryStatus()
        status.dwLength = ctypes.sizeof(status)
        if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(status)):
            return int(status.ullAvailPhys)
    return None


def verify_export_resources(directory: str | Path, estimated_bytes: int) -> None:
    free_bytes = shutil.disk_usage(directory).free
    if estimated_bytes > free_bytes * 0.8:
        raise RuntimeError(f'Not enough free disk space for this export. Estimated {estimated_bytes // (1024 * 1024)} MB; available {free_bytes // (1024 * 1024)} MB.')
    memory = available_memory_bytes()
    if memory is not None and memory < 192 * 1024 * 1024:
        raise RuntimeError('Available memory is below 192 MB. Close other applications before exporting.')
