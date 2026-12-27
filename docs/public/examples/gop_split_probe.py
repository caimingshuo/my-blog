"""Count frames returned to independent readers, not elapsed time.

Requires ffmpeg with the libx264 encoder and ffprobe on PATH.
python -m pip install av==16.1.0 numpy
python gop_split_probe.py
"""
import json
from fractions import Fraction
from pathlib import Path
import subprocess
import tempfile

import av

FPS, N = 12, 48


def generate(path, gop):
    subprocess.run([
        "ffmpeg", "-nostdin", "-v", "error", "-f", "lavfi", "-i",
        f"testsrc2=size=160x96:rate={FPS}", "-frames:v", str(N), "-an",
        "-c:v", "libx264", "-threads", "1", "-g", str(gop), "-bf", "0",
        "-sc_threshold", "0", "-x264-params", "open-gop=0", "-pix_fmt",
        "yuv420p", str(path),
    ], check=True)
    info = json.loads(subprocess.check_output([
        "ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
        "frame=key_frame,pict_type", "-of", "json", str(path),
    ]))
    frames = info["frames"]
    keys = [i for i, f in enumerate(frames) if f["key_frame"]]
    assert len(frames) == N and keys == list(range(0, N, gop))
    assert all(f["pict_type"] == ("I" if i in keys else "P")
               for i, f in enumerate(frames))
    return keys


def read(path, start, end):
    # Only this constant-rate fixture has PTS zero at the first frame.
    emitted, kept = [], []
    with av.open(str(path)) as reader:
        stream = reader.streams.video[0]
        stream.thread_count = 1
        offset = Fraction(start, FPS) / stream.time_base
        assert offset.denominator == 1
        reader.seek(int(offset), stream=stream, backward=True, any_frame=False)
        for frame in reader.decode(stream):
            index = frame.pts * frame.time_base * FPS
            assert index.denominator == 1
            emitted.append(int(index))
            if start <= index < end:
                kept.append((int(index), frame.to_ndarray(format="gray").tobytes()))
            if index == end - 1:
                break
    return emitted, kept


def schedule(counts, workers):
    # Simulated cost: one unit per returned frame. Earliest free worker wins.
    loads = [0] * workers
    for count in counts:
        slot = loads.index(min(loads))
        loads[slot] += count
    return max(loads)


def probe(path, gop):
    keys = generate(path, gop)
    print("GOP", gop, "key frames", keys)
    _, reference = read(path, 0, N)
    assert len(reference) == N
    for parts in (1, 2, 3, 4, 6, 8, 12, 16):
        counts, stitched = [], []
        step = N // parts
        for start in range(0, N, step):
            end = start + step
            emitted, kept = read(path, start, end)
            key = max(k for k in keys if k <= start)
            assert emitted == list(range(key, end))
            counts.append(len(emitted))
            stitched.extend(kept)
        assert stitched == reference  # same positions and grayscale pixels
        print(parts, counts, "total", sum(counts), "simulated T(1/2/3)",
              [schedule(counts, w) for w in (1, 2, 3)])


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp:
        for gop in (16, 12):
            probe(Path(tmp) / f"gop{gop}.mp4", gop)
