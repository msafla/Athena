"""Records the podcasts of content/talk/ with Mistral's voices, then writes content/audio/.

Two steps, since each needs its own Python:
  speak: <Vibe's python> scripts/record.py speak 1      one file for each line, kept in ~/.cache/athena/voices, checked by writing it down again
  mix:   uv run --with numpy --with imageio-ffmpeg python scripts/record.py mix 1
Vibe's own client finds the access to Mistral: this script never sees the key. A line already recorded is not paid twice.
"""
import array, asyncio, difflib, hashlib, json, re, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CACHE = Path.home() / ".cache/athena/voices"
MODEL, RATE = "voxtral-mini-tts-3-0", 24000
VOICES = {"M": "voice_478", "S": "voice_485"}  # Maya is Mistral's Sheila, Sam is Rob: both American
LINE = re.compile(r"^([MS])([+-][\d.]+)? (.+)$")
GAP = 0.25

def script(domain):
    """[(lesson, [(who, seconds before it, text)])]. A line "_ 8" leaves 8 seconds to answer."""
    out, wait = [], 0.0
    for raw in (ROOT / f"content/talk/{domain}.md").read_text().splitlines():
        if raw.startswith("# "): out.append((raw[2:].strip(), [])); wait = 0.0
        elif raw.startswith("_ "): wait = float(raw[2:])
        elif raw.strip():
            who, gap, text = LINE.match(raw).groups()
            out[-1][1].append((who, wait or float(gap or GAP), text)); wait = 0.0
    return out

def part(who, text): return CACHE / (hashlib.sha256(f"{MODEL} {VOICES[who]} {spoken(text)}".encode()).hexdigest()[:20] + ".wav")
def spoken(text):
    """"{SIEM|sim}" shows SIEM and says sim."""
    return re.sub(r"\{[^|}]*\|([^}]*)\}", r"\1", text)
def plain(text): return re.sub(r"\[[^\]]*\]", "", spoken(text))
UNITS = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split()
TENS = "- - twenty thirty forty fifty sixty seventy eighty ninety".split()
def words(n):
    """The transcription writes figures where the script has words."""
    if n < 20: return UNITS[n]
    if n < 100: return TENS[n // 10] + (UNITS[n % 10] if n % 10 else "")
    big, name = (1000, "thousand") if n >= 1000 else (100, "hundred")
    return words(n // big) + name + (words(n % big) if n % big else "")
def letters(text):
    text = plain(text).lower().replace("%", " percent").replace("$", "").replace("dollars", "")
    return re.sub(r"[^a-z]", "", re.sub(r"\d+", lambda m: words(int(m[0])), re.sub(r"(?<=\d),(?=\d)", "", text)))

def samples(raw):
    """Where the sound begins and how it is written. Mistral streams its files: the length in the header is not always true."""
    at, kind = 12, None
    while raw[at:at + 4] != b"data":
        if raw[at:at + 4] == b"fmt ": kind = int.from_bytes(raw[at + 22:at + 24], "little"); assert int.from_bytes(raw[at + 12:at + 16], "little") == RATE
        at += 8 + int.from_bytes(raw[at + 4:at + 8], "little")
    body = raw[at + 8:]
    return body[:len(body) // 4 * 4], kind

def well_said(raw, text):
    """The words may be right and the voice wrong: it drags, or stops before the end of its last word."""
    body, kind = samples(raw)
    a = array.array("h" if kind == 16 else "f", body)
    top = [max(map(abs, a[i:i + 240])) / (32768 if kind == 16 else 1) for i in range(0, len(a), 240)]
    loud = [n for n, v in enumerate(top) if v > 0.01]
    if not loud: return False
    # As heard once tidy() has shortened the silences.
    seconds = sum(min(b - a, 55) for a, b in zip(loud, loud[1:])) / 100
    return seconds < 1.3 + 0.12 * len(letters(text)) + 0.4 * len(re.findall(r"[,.?!;:]", plain(text)[:-1])) + 0.4 * len(re.findall(r"\b[A-Z]\b", plain(text))) and not (len(top) - loud[-1] < 3 and max(top[-3:]) > 0.4 * max(top))

async def speak(domain):
    from mistralai.client import Mistral
    from vibe.app_server._credential_selection import cli_process_credentials
    from vibe.app_server.config import AudioProviderView, TTSModelConfigView
    from vibe.cli.tts.mistral_tts_client import MistralTTSClient
    from vibe.core.config import load_dotenv_values
    from vibe.core.platform_auth._mistral import resolve_snapshot
    load_dotenv_values()
    CACHE.mkdir(parents=True, exist_ok=True)
    url = "https://api.mistral.ai"
    who_is = AudioProviderView(api_base=url, api_key_env_var="MISTRAL_API_KEY", client="mistral")
    voice = {k: MistralTTSClient(who_is, TTSModelConfigView(name=MODEL, voice=v, response_format="wav")) for k, v in VOICES.items()}
    head = dict((await resolve_snapshot(cli_process_credentials("MISTRAL_API_KEY"), url)).headers)
    ear, room, paid, doubts = Mistral(api_key="", server_url=url), asyncio.Semaphore(6), 0, []

    async def tried(what):
        for n in range(6):
            try: return await what()
            except Exception as error:
                if n == 5 or not re.search(r"Status (5\d\d|429)|imeout|onnect", f"{type(error).__name__} {error}"): raise
                await asyncio.sleep(2 * (n + 1))

    async def one(lesson, who, text):
        nonlocal paid
        file = part(who, text); note = file.with_suffix(".txt")
        if note.exists(): return
        async with room:
            best = None
            for _ in range(3):
                data = (await tried(lambda: voice[who].speak(spoken(text)))).audio_data
                paid += len(text)
                heard = (await tried(lambda: ear.audio.transcriptions.complete_async(model="voxtral-mini-latest", language="en", file={"file_name": "a.wav", "content": data}, http_headers=head))).text.strip()
                near = difflib.SequenceMatcher(None, letters(text), letters(heard), autojunk=False).ratio() - (0 if well_said(data, text) else 0.3)
                if best is None or near > best[0]: best = (near, data, heard)
                if near >= 0.97: break
            file.write_bytes(best[1]); note.write_text(f"{best[0]:.2f} {best[2]}")

    lines = [(lesson, who, text) for lesson, all_ in script(domain) for who, _, text in all_]
    done = await asyncio.gather(*(one(*l) for l in lines), return_exceptions=True)
    failed = [(l, e) for l, e in zip(lines, done) if e]
    for (lesson, who, text), error in failed[:5]: print("FAILED", lesson, text[:50], str(error)[:160])
    for lesson, who, text in lines:
        note = part(who, text).with_suffix(".txt")
        if note.exists():
            heard = note.read_text()[5:]
            if letters(text) != letters(heard): print(f"{lesson} | {plain(text)}\n   => {heard}")
    print(len(lines) - len(failed), "of", len(lines), "lines,", paid, "characters paid now")
    sys.exit(1 if failed else 0)

def mix(domain):
    import imageio_ffmpeg, numpy as np, wave
    def load(file):
        body, kind = samples(file.read_bytes())
        return np.frombuffer(body, "<i2").astype("f4") / 32768 if kind == 16 else np.frombuffer(body, "<f4").copy()
    def tidy(a):
        """No silence around a line, none longer than half a second inside it. Also how long the soft edges last: a line that ends in a breath
        keeps it, and the next one still comes on time."""
        loud = np.array([np.abs(a[i:i + 240]).max() > 0.01 for i in range(0, len(a), 240)])
        first, last = loud.argmax(), len(loud) - loud[::-1].argmax()
        soft = np.array([np.abs(a[i:i + 240]).max() > 0.002 for i in range(0, len(a), 240)])
        start, stop = max(0, min(first - 2, max(first - 12, soft.argmax() - 2))), min(len(loud), max(last + 6, min(last + 25, len(soft) - soft[::-1].argmax() + 3)))
        keep, quiet = [], 0
        for n in range(start, stop):
            quiet = 0 if loud[n] else quiet + 1
            if quiet <= 55 or n >= last: keep.append(a[n * 240:(n + 1) * 240])
        a = np.concatenate(keep)
        fade = min(240, len(a) // 4); a[:fade] *= np.linspace(0, 1, fade); a[-fade:] *= np.linspace(1, 0, fade)
        voiced = a[np.abs(a) > 0.01]
        early, late = (max(0, first - 2) - start) * 240, (stop - min(len(loud), last + 6)) * 240
        return early, late, a * min(0.12 / np.sqrt((voiced ** 2).mean()), 0.9 / np.abs(a).max())
    def chime():
        t = np.arange(int(1.6 * RATE)) / RATE
        return sum(0.07 * np.where(t > s, np.sin(2 * np.pi * f * (t - s)) * np.exp(-3.2 * (t - s)) * np.minimum(1, (t - s).clip(0) * 80), 0) for f, s in ((440, 0), (659.3, 0.16)))
    out = ROOT / "content/audio"; out.mkdir(exist_ok=True)
    index = {}
    for lesson, lines in script(domain):
        track, end, starts = np.zeros(RATE * 900, "f4"), int(1.1 * RATE), []
        bell = chime(); track[:len(bell)] += bell.astype("f4")
        for who, gap, text in lines:
            early, late, a = tidy(load(part(who, text))); at = max(0, end + int(gap * RATE) - early)
            track[at:at + len(a)] += a; end = at + len(a) - late; starts.append(round(at / RATE, 2))
        track = np.clip(track[:end + RATE], -1, 1)
        wav = CACHE / f"{lesson}.wav"
        with wave.open(str(wav), "wb") as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE); w.writeframes((track * 32767).astype("<i2").tobytes())
        subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), "-v", "error", "-y", "-i", str(wav), "-c:a", "libopus", "-b:a", "28k", "-application", "voip", str(out / f"{lesson}.ogg")], check=True)
        wav.unlink()
        said = "\n".join(f"{who} {text}" for who, _, text in lines)
        index[lesson] = {"seconds": round(len(track) / RATE), "said": hashlib.sha256(said.encode()).hexdigest()[:16], "starts": starts}
        print(lesson, index[lesson]["seconds"], "s", (out / f"{lesson}.ogg").stat().st_size // 1024, "KB")
    (out / f"{domain}.json").write_text(json.dumps(index) + "\n")
    print("total", round(sum(i["seconds"] for i in index.values()) / 60, 1), "min")

if __name__ == "__main__":
    what, domain = sys.argv[1:]
    mix(domain) if what == "mix" else asyncio.run(speak(domain))
