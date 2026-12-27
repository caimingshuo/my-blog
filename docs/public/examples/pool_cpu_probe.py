"""Measure overlap and actual worker CPU time. Tested on CPython 3.13.

python pool_cpu_probe.py > pool.json

Uses only the standard library. Keep this in a file for spawn.
"""
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
import json
import multiprocessing as mp
import os
import platform
import random
import sys
import threading
import time
import zlib

JOBS = (6, 1, 1, 5, 2, 3)
BLOCK = random.Random(17).randbytes(1 << 20)
ROUNDS = 5


def ready(barrier):
    # Start all workers (including spawn imports) before collecting samples.
    barrier.wait(timeout=45)


def work(kind, units):
    start = time.perf_counter_ns()
    cpu = time.thread_time_ns()
    result = 0
    if kind == "wait":
        time.sleep(0.016 * units)
    elif kind == "pixels":
        for _ in range(units):
            for x in BLOCK:
                if x >= 128:
                    result += 1
    elif kind == "zlib":
        for _ in range(units):
            result += len(zlib.compress(BLOCK))
    else:
        raise ValueError(kind)
    used = time.thread_time_ns() - cpu
    end = time.perf_counter_ns()
    return (os.getpid(), threading.get_ident()), start, end, used, result


def measure(pool, kind):
    t0 = time.perf_counter_ns()
    pending = [pool.submit(work, kind, n) for n in JOBS]
    rows = [f.result() for f in pending]
    elapsed = time.perf_counter_ns() - t0
    slots, trace, answers = {}, [], []
    for key, start, end, cpu, answer in rows:
        lane = slots.setdefault(key, len(slots))
        # perf_counter_ns() uses a shared clock across workers on this system.
        assert t0 <= start <= end <= t0 + elapsed
        trace.append([lane, round((start-t0)/1e6, 3), round((end-t0)/1e6, 3),
                      round(cpu/1e6, 3)])
        answers.append(answer)
    cpu_ms = sum(r[3] for r in rows) / 1e6
    return dict(wall=round(elapsed/1e6, 3), cpu=round(cpu_ms, 3),
                trace=trace), answers


def main():
    context = mp.get_context("spawn")
    report = {"python": platform.python_version(),
              "gil": getattr(sys, "_is_gil_enabled", lambda: None)(),
              "platform": platform.system(), "units": JOBS}
    refs = {}
    for mode, count in (("single", 1), ("threads", 2), ("processes", 2)):
        factory = ThreadPoolExecutor
        options = {}
        if mode == "processes":
            factory = ProcessPoolExecutor
            options["mp_context"] = context
        report[mode] = {}
        barrier = context.Barrier(count)
        with factory(max_workers=count, initializer=ready,
                     initargs=(barrier,), **options) as pool:
            for kind in ("wait", "pixels", "zlib"):
                measure(pool, kind)
                samples = []
                for _ in range(ROUNDS):
                    sample, answers = measure(pool, kind)
                    assert answers == refs.setdefault(kind, answers)
                    samples.append(sample)
                samples.sort(key=lambda x: x["wall"])
                middle = samples[ROUNDS // 2]
                report[mode][kind] = {
                    **middle, "runs": [s["wall"] for s in samples]
                }
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
