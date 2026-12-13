"""Cut a video fragment into a package (so the test works offline).

    python tools/clip.py lecture.mp4 --from 1:20 --to 3:05 -o packages/x/assets/clip.mp4
    python tools/clip.py "https://youtu.be/ID" --from 1:20 --to 3:05 -o packages/x/assets/clip.mp4
    (URLs: YouTube, Rutube, VK and others — via yt-dlp, only the fragment is downloaded)

Local files are re-encoded (H.264/AAC, 720p max) so cuts are frame-accurate and
the clip plays in any browser; --copy cuts without re-encoding (fast, cut lands on keyframes).
"""
import argparse
import pathlib
import shutil
import subprocess
import sys
import tempfile


def secs(t):
    return sum(float(x) * 60 ** i for i, x in enumerate(reversed(t.split(':'))))


def run(cmd):
    print('>', ' '.join(map(str, cmd)), flush=True)
    r = subprocess.run(cmd)
    if r.returncode:
        sys.exit(f'команда завершилась с кодом {r.returncode}')


def encode(src, out, a, b, copy):
    cmd = ['ffmpeg', '-y', '-hide_banner', '-loglevel', 'error']
    if a is not None:
        cmd += ['-ss', str(a)]
    if b is not None:
        cmd += ['-to', str(b)] if a is None else ['-t', str(b - a)]
    cmd += ['-i', str(src)]
    if copy:
        cmd += ['-c', 'copy']
    else:
        cmd += ['-vf', "scale='min(1280,iw)':-2", '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '24',
                '-c:a', 'aac', '-b:a', '128k']
    cmd += ['-movflags', '+faststart', str(out)]
    run(cmd)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('src')
    ap.add_argument('--from', dest='a')
    ap.add_argument('--to', dest='b')
    ap.add_argument('-o', '--out', required=True)
    ap.add_argument('--copy', action='store_true')
    o = ap.parse_args()
    a = secs(o.a) if o.a else None
    b = secs(o.b) if o.b else None
    out = pathlib.Path(o.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    if not shutil.which('ffmpeg'):
        sys.exit('нужен ffmpeg в PATH')
    if o.src.startswith(('http://', 'https://')):
        with tempfile.TemporaryDirectory() as tmp:
            cmd = [sys.executable, '-m', 'yt_dlp', '-f', 'bv*[height<=720]+ba/b[height<=720]/b',
                   '--merge-output-format', 'mp4', '-o', f'{tmp}/src.%(ext)s']
            if a is not None or b is not None:
                cmd += ['--download-sections', f'*{a or 0}-{b if b is not None else "inf"}', '--force-keyframes-at-cuts']
            run(cmd + [o.src])
            got = next(pathlib.Path(tmp).glob('src.*'))
            encode(got, out, None, None, o.copy)  # already cut by yt-dlp; normalize codecs
    else:
        encode(pathlib.Path(o.src), out, a, b, o.copy)
    print(f'готово: {out} ({out.stat().st_size // 1024} КБ)')


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    main()
