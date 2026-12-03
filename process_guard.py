"""Keep analysis worker processes from outliving the server process.

Two independent layers:

* Windows: every worker is assigned to a Job Object created with
  JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE. Only this process holds the job handle,
  so when it ends for any reason (Ctrl+C, TerminateProcess, closed console)
  the kernel closes the handle and kills every worker plus anything a worker
  started (e.g. FFmpeg). Only workers join the job; the server itself and the
  browser it opens are not affected.
* All platforms: each worker runs a daemon thread that waits on its parent's
  sentinel and exits as soon as the parent is gone.
"""
from __future__ import annotations

import multiprocessing
from multiprocessing.context import SpawnContext, SpawnProcess
import os
import signal
import sys
import threading

_job_handle = None
_job_lock = threading.Lock()


def _kill_on_close_job():
    """Return a process-wide KILL_ON_JOB_CLOSE job handle (Windows), else None."""
    global _job_handle
    if sys.platform != "win32":
        return None
    with _job_lock:
        if _job_handle is None:
            _job_handle = _create_job()
        return _job_handle or None


def _create_job():
    import ctypes
    from ctypes import wintypes

    class IO_COUNTERS(ctypes.Structure):
        _fields_ = [(name, ctypes.c_ulonglong) for name in (
            "ReadOperationCount", "WriteOperationCount", "OtherOperationCount",
            "ReadTransferCount", "WriteTransferCount", "OtherTransferCount")]

    class BASIC_LIMIT(ctypes.Structure):
        _fields_ = [("PerProcessUserTimeLimit", ctypes.c_longlong),
                    ("PerJobUserTimeLimit", ctypes.c_longlong),
                    ("LimitFlags", wintypes.DWORD),
                    ("MinimumWorkingSetSize", ctypes.c_size_t),
                    ("MaximumWorkingSetSize", ctypes.c_size_t),
                    ("ActiveProcessLimit", wintypes.DWORD),
                    ("Affinity", ctypes.c_size_t),
                    ("PriorityClass", wintypes.DWORD),
                    ("SchedulingClass", wintypes.DWORD)]

    class EXTENDED_LIMIT(ctypes.Structure):
        _fields_ = [("BasicLimitInformation", BASIC_LIMIT),
                    ("IoInfo", IO_COUNTERS),
                    ("ProcessMemoryLimit", ctypes.c_size_t),
                    ("JobMemoryLimit", ctypes.c_size_t),
                    ("PeakProcessMemoryUsed", ctypes.c_size_t),
                    ("PeakJobMemoryUsed", ctypes.c_size_t)]

    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel32.CreateJobObjectW.restype = wintypes.HANDLE
    kernel32.CreateJobObjectW.argtypes = (ctypes.c_void_p, wintypes.LPCWSTR)
    kernel32.SetInformationJobObject.argtypes = (wintypes.HANDLE, ctypes.c_int,
                                                 ctypes.c_void_p, wintypes.DWORD)
    kernel32.CloseHandle.argtypes = (wintypes.HANDLE,)
    job = kernel32.CreateJobObjectW(None, None)
    if not job:
        return 0
    info = EXTENDED_LIMIT()
    info.BasicLimitInformation.LimitFlags = 0x2000  # JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
    # 9 = JobObjectExtendedLimitInformation
    if not kernel32.SetInformationJobObject(job, 9, ctypes.byref(info), ctypes.sizeof(info)):
        kernel32.CloseHandle(job)
        return 0
    # Deliberately never closed: the handle must live exactly as long as this process.
    return job


def assign_to_job(process_handle) -> bool:
    """Put a started child into the kill-on-close job. Best effort; False if unavailable."""
    job = _kill_on_close_job()
    if job is None or process_handle is None:
        return False
    import ctypes
    from ctypes import wintypes
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel32.AssignProcessToJobObject.argtypes = (wintypes.HANDLE, wintypes.HANDLE)
    return bool(kernel32.AssignProcessToJobObject(job, int(process_handle)))


def _watch_parent():
    parent = multiprocessing.parent_process()
    if parent is None:
        return

    def wait_then_exit():
        parent.join()  # waits on the parent's process handle / pipe sentinel
        os._exit(1)

    threading.Thread(target=wait_then_exit, name="parent-watch", daemon=True).start()


def worker_initializer():
    """Pool initializer: survive console Ctrl+C (the server shuts the pool down) and die with the parent."""
    signal.signal(signal.SIGINT, signal.SIG_IGN)
    _watch_parent()


class GuardedSpawnProcess(SpawnProcess):
    def start(self):
        super().start()
        assign_to_job(getattr(self._popen, "_handle", None))


class GuardedSpawnContext(SpawnContext):
    Process = GuardedSpawnProcess


def guarded_spawn_context() -> GuardedSpawnContext:
    return GuardedSpawnContext()
