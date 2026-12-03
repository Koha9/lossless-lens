"""Analysis workers must not outlive a killed server process."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import textwrap
import time
import unittest

ROOT = Path(__file__).resolve().parents[1]
WORKERS = 2

# Stand-in for the server: start a real pool, report worker PIDs, then idle
# until it is killed from outside.
SERVER = textwrap.dedent("""
    import json, multiprocessing, sys, time
    from concurrent.futures import ProcessPoolExecutor
    import process_guard

    if __name__ == "__main__":
        mode = sys.argv[1]
        context = (multiprocessing.get_context("spawn") if mode == "watcher"
                   else process_guard.guarded_spawn_context())
        initializer = None if mode == "job" else process_guard.worker_initializer
        pool = ProcessPoolExecutor(max_workers=%d, mp_context=context, initializer=initializer)
        futures = [pool.submit(time.sleep, 1) for _ in range(%d)]
        for future in futures:
            future.result()
        print(json.dumps(sorted(pool._processes)), flush=True)
        time.sleep(300)
""" % (WORKERS, WORKERS))


class _Watch:
    """Liveness of PIDs, robust against PID reuse on Windows (handles are opened up front)."""

    def __init__(self, pids):
        self.pids = pids
        self.handles = {}
        if sys.platform == "win32":
            import ctypes
            from ctypes import wintypes
            self.k32 = ctypes.WinDLL("kernel32", use_last_error=True)
            self.k32.OpenProcess.restype = wintypes.HANDLE
            self.k32.OpenProcess.argtypes = (wintypes.DWORD, wintypes.BOOL, wintypes.DWORD)
            self.k32.WaitForSingleObject.argtypes = (wintypes.HANDLE, wintypes.DWORD)
            self.k32.TerminateProcess.argtypes = (wintypes.HANDLE, wintypes.UINT)
            self.k32.CloseHandle.argtypes = (wintypes.HANDLE,)
            for pid in pids:
                # SYNCHRONIZE | PROCESS_TERMINATE
                handle = self.k32.OpenProcess(0x00100000 | 0x0001, False, pid)
                if handle:
                    self.handles[pid] = handle

    def alive(self):
        if sys.platform == "win32":
            return [pid for pid, h in self.handles.items() if self.k32.WaitForSingleObject(h, 0) != 0]
        result = []
        for pid in self.pids:
            try:
                os.kill(pid, 0)
            except ProcessLookupError:
                continue
            except PermissionError:
                pass
            stat = Path(f"/proc/{pid}/stat")
            try:
                if stat.read_text().rsplit(")", 1)[1].split()[0] == "Z":
                    continue
            except (OSError, IndexError):
                pass
            result.append(pid)
        return result

    def wait_gone(self, seconds):
        deadline = time.monotonic() + seconds
        while self.alive() and time.monotonic() < deadline:
            time.sleep(0.1)
        return self.alive()

    def cleanup(self):
        for pid in self.alive():
            if sys.platform == "win32":
                self.k32.TerminateProcess(self.handles[pid], 1)
            else:
                try:
                    os.kill(pid, 9)
                except OSError:
                    pass
        for handle in self.handles.values():
            self.k32.CloseHandle(handle)


class ProcessGuardTests(unittest.TestCase):
    def kill_server_and_check_workers(self, mode):
        with tempfile.TemporaryDirectory() as temp:
            script = Path(temp) / "pool_server.py"
            script.write_text(SERVER, encoding="utf-8")
            env = dict(os.environ, PYTHONPATH=os.pathsep.join(
                [str(ROOT), os.environ.get("PYTHONPATH", "")]).rstrip(os.pathsep), PYTHONUTF8="1")
            server = subprocess.Popen([sys.executable, str(script), mode], cwd=temp, env=env,
                                      stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                      encoding="utf-8")
            watch = None
            try:
                line = server.stdout.readline()
                if not line:
                    self.fail(f"pool server failed to start: {server.stderr.read()}")
                pids = json.loads(line)
                self.assertEqual(len(pids), WORKERS)
                watch = _Watch(pids)
                self.assertEqual(sorted(watch.alive()), pids)
                server.kill()  # TerminateProcess on Windows, SIGKILL elsewhere: no cleanup code runs
                server.wait(10)
                self.assertEqual(watch.wait_gone(15), [], f"{mode}: workers outlived the killed server")
            finally:
                if server.poll() is None:
                    server.kill()
                    server.wait(10)
                server.stdout.close()
                server.stderr.close()
                if watch is not None:
                    watch.cleanup()

    def test_workers_exit_when_server_is_killed(self):
        self.kill_server_and_check_workers("full")

    def test_parent_watch_alone_stops_workers(self):
        self.kill_server_and_check_workers("watcher")

    @unittest.skipUnless(sys.platform == "win32", "Job Objects exist only on Windows")
    def test_windows_job_alone_kills_workers(self):
        self.kill_server_and_check_workers("job")

    @unittest.skipUnless(sys.platform == "win32", "Job Objects exist only on Windows")
    def test_windows_job_handle_is_created(self):
        import process_guard
        self.assertIsNotNone(process_guard._kill_on_close_job())


if __name__ == "__main__":
    unittest.main()
