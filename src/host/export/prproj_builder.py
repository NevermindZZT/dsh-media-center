#!/usr/bin/env python3
"""Build a native Premiere Pro .prproj from a Media Center project manifest.

This optional bridge uses the MIT-licensed py-premiere package. It only writes
the requested project file; source media is read by Premiere, never modified.
"""
import json
import math
import os
import pathlib
import struct
import sys

try:
    import py_premiere
    from py_premiere.models import project as pr_project
    from py_premiere.models import media_import
    from py_premiere.models.media_import import MovieAudioInfo, MovieInfo
    from py_premiere.models.time import Time
except Exception as exc:  # pragma: no cover - runtime environment
    print(f"PYPROJ_DEPENDENCY_ERROR: {exc}", file=sys.stderr)
    sys.exit(3)


# pathlib.Path.resolve() expands a mapped network drive (Z:) to its UNC
# target on Windows. Premiere/剪映 need the mapped drive letter here, so keep
# already-absolute paths unchanged.
_ORIGINAL_RESOLVE = pathlib.Path.resolve


def _resolve_preserving_drive(self, strict=False):
    if self.is_absolute():
        return self
    return _ORIGINAL_RESOLVE(self, strict=strict)


pathlib.Path.resolve = _resolve_preserving_drive


# py-premiere 0.1.0 refuses any MP4/MOV whose video track has more than one
# `stts` timing run (variable frame rate). Phone and screen-recording footage
# is commonly VFR even when its average rate is ~60 fps, so that check makes
# otherwise valid projects impossible to export. Keep py-premiere's reader
# for every file it already accepts and only add a conforming fallback for
# the VFR case. The source file is only read, never rewritten.
_ORIGINAL_READ_MP4_INFO = media_import.read_mp4_info
_CONFORM_RATE_HINT = None
_COMMON_CONFORM_RATES = (
    (12, 1), (15, 1), (20, 1), (24000, 1001), (24, 1), (25, 1),
    (30000, 1001), (30, 1), (48, 1), (50, 1), (60000, 1001), (60, 1),
    (90, 1), (100, 1), (120000, 1001), (120, 1), (240, 1),
)


def _register_timecode_formats(rates):
    """Make each conform rate available to py-premiere's probe."""
    for num, den in rates:
        total = pr_project.TICKS_PER_SECOND * den
        if total % num:
            continue
        frame_ticks = total // num
        pr_project.TIMECODE_FORMATS.setdefault((frame_ticks, False), 101)
        pr_project.TIMECODE_FORMATS.setdefault((frame_ticks, True), 104)


def _iter_boxes(data, start, end):
    position = start
    while position + 8 <= end:
        size, kind = struct.unpack_from(">I4s", data, position)
        header = 8
        if size == 1:
            if position + 16 > end:
                return
            size = struct.unpack_from(">Q", data, position + 8)[0]
            header = 16
        elif size == 0:
            size = end - position
        if size < header or position + size > end:
            return
        yield kind, position + header, position + size
        position += size


def _find_box(data, start, end, *path):
    for kind in path:
        found = None
        for child_kind, body, box_end in _iter_boxes(data, start, end):
            if child_kind == kind:
                found = (body, box_end)
                break
        if found is None:
            return None
        start, end = found
    return start, end


def _read_stts(data, stbl):
    stts = _find_box(data, stbl[0], stbl[1], b"stts")
    if stts is None:
        return 0, 0
    start, end = stts
    if start + 8 > end:
        raise ValueError("truncated stts box")
    count = struct.unpack_from(">I", data, start + 4)[0]
    if start + 8 + count * 8 > end:
        raise ValueError("truncated stts entries")
    samples = 0
    ticks = 0
    for index in range(count):
        sample_count, delta = struct.unpack_from(">II", data, start + 8 + index * 8)
        samples += sample_count
        ticks += sample_count * delta
    return samples, ticks


def _choose_conform_rate(avg_fps):
    """Pick the constant rate Premiere should use for a VFR clip.

    Prefer the project's own frame rate when the clip's average is already
    within 0.5% of it, so frame boundaries stay aligned with the sequence.
    Otherwise snap to the nearest common broadcast frame rate.
    """
    hint = _CONFORM_RATE_HINT
    if hint is not None:
        num, den = hint
        if avg_fps > 0 and pr_project.TICKS_PER_SECOND * den % num == 0:
            if abs(avg_fps - num / den) / avg_fps <= 0.005:
                return num, den
    candidates = [rate for rate in _COMMON_CONFORM_RATES if pr_project.TICKS_PER_SECOND * rate[1] % rate[0] == 0]
    return min(candidates, key=lambda rate: abs(rate[0] / rate[1] - avg_fps))


def _read_vfr_movie_info(data):
    """Read a VFR MP4/MOV header and conform it to a constant frame rate."""
    moov = _find_box(data, 0, len(data), b"moov")
    if moov is None:
        raise ValueError("not an MP4/MOV file")
    video = None
    audio = None
    for kind, body, end in _iter_boxes(data, moov[0], moov[1]):
        if kind != b"trak":
            continue
        mdia = _find_box(data, body, end, b"mdia")
        if mdia is None:
            continue
        hdlr = _find_box(data, mdia[0], mdia[1], b"hdlr")
        handler = data[hdlr[0] + 8:hdlr[0] + 12] if hdlr and hdlr[0] + 12 <= hdlr[1] else b""
        if handler not in (b"vide", b"soun"):
            continue
        mdhd = _find_box(data, mdia[0], mdia[1], b"mdhd")
        if mdhd is None or mdhd[0] + 16 > mdhd[1]:
            continue
        version = data[mdhd[0]]
        timescale_offset = 20 if version == 1 else 12
        if mdhd[0] + timescale_offset + 4 > mdhd[1]:
            continue
        timescale = struct.unpack_from(">I", data, mdhd[0] + timescale_offset)[0]
        stbl = _find_box(data, mdia[0], mdia[1], b"minf", b"stbl")
        stsd = _find_box(data, stbl[0], stbl[1], b"stsd") if stbl else None
        if not timescale or stbl is None or stsd is None:
            continue
        samples, ticks = _read_stts(data, stbl)
        entry = stsd[0] + 8
        if samples <= 0 or ticks <= 0 or entry + 8 > stsd[1]:
            continue
        entry_size = struct.unpack_from(">I", data, entry)[0]
        if entry_size < 36 or entry + entry_size > stsd[1]:
            continue
        codec = data[entry + 4:entry + 8].decode("ascii", "replace")
        if handler == b"vide" and video is None:
            width, height = struct.unpack_from(">HH", data, entry + 32)
            video = {
                "timescale": timescale, "samples": samples, "ticks": ticks,
                "width": width, "height": height, "codec": codec,
            }
        elif handler == b"soun" and audio is None:
            channels = struct.unpack_from(">H", data, entry + 24)[0]
            sample_rate = struct.unpack_from(">H", data, entry + 32)[0] or timescale
            audio = MovieAudioInfo(sample_rate, channels, samples)
        if video is not None and audio is not None:
            break
    if video is None:
        raise ValueError("movie container has no video track")
    avg_fps = video["samples"] * video["timescale"] / video["ticks"]
    num, den = _choose_conform_rate(avg_fps)
    # Keep every original frame when conforming down, and round up when the
    # conformed rate is higher, so the imported media covers the full source
    # duration (including a clip point at its last original frame).
    minimum_for_duration = math.ceil(
        video["ticks"] * num / (video["timescale"] * den) - 1e-9
    )
    frames = max(video["samples"], minimum_for_duration)
    return MovieInfo(
        video["width"], video["height"], num, den, frames, video["codec"],
        0, False, 0, audio,
    )


def _read_mp4_info_compat(data):
    try:
        return _ORIGINAL_READ_MP4_INFO(data)
    except NotImplementedError as exc:
        if "variable frame rate movies are not supported" not in str(exc):
            raise
    return _read_vfr_movie_info(data)


media_import.read_mp4_info = _read_mp4_info_compat
pr_project.read_mp4_info = _read_mp4_info_compat


def fail(message):
    print(f"PYPROJ_ERROR: {message}", file=sys.stderr)
    sys.exit(2)


def main():
    if len(sys.argv) != 2:
        fail("usage: prproj_builder.py <manifest.json>")
    manifest_path = sys.argv[1]
    with open(manifest_path, "r", encoding="utf-8") as handle:
        manifest = json.load(handle)

    title = str(manifest.get("title") or "Media Center Project")[:200]
    fps = manifest.get("fps") or {"num": 25, "den": 1}
    num, den = int(fps["num"]), int(fps["den"])
    rate = num / den
    global _CONFORM_RATE_HINT
    _CONFORM_RATE_HINT = (num, den)

    # py-premiere only ships timecode formats for a few rates. Add the exact
    # frame ticks for the project rate and common source rates; source clips
    # can be 59.94 even when the sequence is 29.97.
    _register_timecode_formats([(num, den), *[(24000, 1001), (25, 1), (30000, 1001), (50, 1), (60000, 1001)], *_COMMON_CONFORM_RATES])

    # Projects and media can live on different drives/UNC shares. Premiere
    # accepts absolute paths in RelativePath, so do not compute a cross-drive
    # relative path here.
    media_import.os.path.relpath = lambda path, start: os.path.abspath(path)

    canvas = manifest.get("canvas") or {"width": 1920, "height": 1080}
    width, height = int(canvas.get("width") or 1920), int(canvas.get("height") or 1080)
    rate_name = {23.976: "23976", 25: "25", 29.97: "2997", 50: "50", 59.94: "5994"}.get(round(rate, 3))
    if rate_name is None:
        rate_name = "2997" if rate > 27 else "25"
    if width > height and width >= 3000:
        preset = f"2160p{rate_name}"
    elif width < height:
        preset = "portrait1080p30"
    else:
        preset = f"1080p{rate_name}"

    app = py_premiere.new()
    project = app.project
    sequence = project.add_sequence(title, preset)

    video_items = {}
    for clip in manifest.get("videos", []):
        source = clip["path"]
        if source not in video_items:
            imported = project.import_files([source])
            if not imported:
                fail(f"could not import video: {os.path.basename(source)}")
            video_items[source] = imported[0]
        item = video_items[source]
        start = Time.from_seconds(float(clip.get("timeline_start") or 0))
        source_in = Time.from_seconds(float(clip.get("source_in") or 0))
        source_out = Time.from_seconds(float(clip.get("source_out") or 0))
        trimmed_duration = Time.from_seconds(max(0.0, float(clip.get("source_out") or 0) - float(clip.get("source_in") or 0)))
        has_audio = bool(clip.get("has_audio")) and manifest.get("include_source_audio", True)
        if has_audio:
            video, audio = sequence.add_linked_clip(item, start, 0, 0)
            video.in_point = source_in
            video.out_point = source_out
            video.start = start
            video.end = Time.from_seconds(start.seconds + trimmed_duration.seconds)
            audio.in_point = source_in
            audio.out_point = source_out
            audio.start = start
            audio.end = Time.from_seconds(start.seconds + trimmed_duration.seconds)
        else:
            video = sequence.video_tracks[0].add_clip(item, start)
            video.in_point = source_in
            video.out_point = source_out
            video.start = start
            video.end = Time.from_seconds(start.seconds + trimmed_duration.seconds)

    for clip in manifest.get("music", []):
        imported = project.import_files([clip["path"]])
        if not imported:
            fail(f"could not import music: {os.path.basename(clip['path'])}")
        track = sequence.audio_tracks[1] if len(sequence.audio_tracks) > 1 else sequence.audio_tracks[0]
        start = Time.from_seconds(float(clip.get("timeline_start") or 0))
        source_in = Time.from_seconds(float(clip.get("source_in") or 0))
        source_out = Time.from_seconds(float(clip.get("source_out") or 0))
        trimmed_duration = Time.from_seconds(max(0.0, float(clip.get("source_out") or 0) - float(clip.get("source_in") or 0)))
        audio = track.add_clip(imported[0], start)
        audio.in_point = source_in
        audio.out_point = source_out
        audio.start = start
        audio.end = Time.from_seconds(start.seconds + trimmed_duration.seconds)

    out_path = manifest["output_path"]
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    project.save(out_path)
    print(json.dumps({
        "output_path": out_path,
        "sequence": title,
        "preset": preset,
        "video_clips": len(manifest.get("videos", [])),
        "music_clips": len(manifest.get("music", []))
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
