from __future__ import annotations

import argparse
import asyncio
import math
import subprocess
import wave
from dataclasses import dataclass
from pathlib import Path

import imageio_ffmpeg
import numpy as np
from PIL import Image, ImageDraw, ImageFont


ROOT = Path(__file__).resolve().parent
ASSETS = ROOT / "assets"
SOURCE = ASSETS / "source"
AUDIO = ASSETS / "audio"
WIDTH, HEIGHT, FPS = 1080, 1920, 30
SAMPLE_RATE = 48000
BURGUNDY = "#8F1D2C"
INK = "#30151A"
WHITE = "#FFFFFF"
IVORY = "#F5F2EC"
MUTED = "#75686A"
GOLD = "#C4A875"
GREEN = "#526B5D"
VOICE = "id-ID-GadisNeural"
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
FONT_REGULAR_PATH = Path(r"C:\Windows\Fonts\segoeui.ttf")
FONT_BOLD_PATH = Path(r"C:\Windows\Fonts\segoeuib.ttf")


@dataclass
class VoiceLine:
    scene: int
    text: str
    path: Path
    start: float = 0.0
    duration: float = 0.0


SCENES = [
    {
        "name": "Pembuka / masalah",
        "minimum": 18.0,
        "lines": [
            "Pernah punya pakaian, tas, sepatu, atau buku yang sudah jarang digunakan?",
            "Kondisinya masih bagus, tetapi kini hanya tersimpan.",
            "Mungkin ada orang lain yang sedang mencarinya.",
        ],
    },
    {
        "name": "Kesempatan terlewat",
        "minimum": 14.0,
        "lines": [
            "Sayangnya, barang layak pakai sering terlupakan.",
            "Sementara itu, calon pembeli ingin menemukan barang yang cocok dengan harga lebih terjangkau.",
        ],
    },
    {
        "name": "Solusi PrelovedGo",
        "minimum": 14.0,
        "lines": [
            "Inilah PrelovedGo, marketplace preloved yang mempertemukan penjual dan pembeli.",
            "Beri barang yang masih layak kesempatan kedua untuk menemukan pemilik baru.",
        ],
    },
    {
        "name": "Cara kerja aplikasi",
        "minimum": 37.0,
        "lines": [
            "Jelajahi produk, kategori, dan pencarian di Beranda untuk menemukan barang yang kamu butuhkan.",
            "Mau menjual? Unggah foto dan lengkapi informasi produk agar barangmu dapat ditemukan.",
            "Periksa detail produk sebelum memilih, lalu gunakan Chat untuk bertanya langsung kepada penjual.",
            "Kelola akun melalui Profil dan pantau produk yang kamu jual dari halaman Barang Saya.",
        ],
    },
    {
        "name": "Manfaat",
        "minimum": 14.0,
        "lines": [
            "Barang yang tersimpan berpeluang kembali bermanfaat bagi pemilik baru.",
            "Penjual mendapat nilai dari barangnya, pembeli menemukan yang dibutuhkan.",
        ],
    },
    {
        "name": "Call to action",
        "minimum": 10.0,
        "lines": [
            "Temukan. Jual. Gunakan kembali bersama PrelovedGo. Mulai hari ini.",
        ],
    },
]


def font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    path = FONT_BOLD_PATH if bold else FONT_REGULAR_PATH
    try:
        return ImageFont.truetype(str(path), size)
    except OSError:
        return ImageFont.load_default()


def wrapped(text: str, face: ImageFont.FreeTypeFont, width: int) -> list[str]:
    words = text.split()
    lines: list[str] = []
    current = ""
    scratch = ImageDraw.Draw(Image.new("RGB", (1, 1)))
    for word in words:
        candidate = f"{current} {word}".strip()
        if current and scratch.textbbox((0, 0), candidate, font=face)[2] > width:
            lines.append(current)
            current = word
        else:
            current = candidate
    if current:
        lines.append(current)
    return lines


def centered_text(
    draw: ImageDraw.ImageDraw,
    text: str,
    y: int,
    face: ImageFont.FreeTypeFont,
    fill: str | tuple[int, int, int, int],
    max_width: int = 900,
    spacing: int = 12,
) -> int:
    lines = wrapped(text, face, max_width)
    line_height = face.size + spacing
    for index, line in enumerate(lines):
        draw.text(
            (WIDTH // 2, y + index * line_height),
            line,
            font=face,
            fill=fill,
            anchor="mm",
        )
    return line_height * len(lines)


def make_background(top: tuple[int, int, int], bottom: tuple[int, int, int]) -> Image.Image:
    image = Image.new("RGB", (WIDTH, HEIGHT))
    draw = ImageDraw.Draw(image)
    for y in range(HEIGHT):
        t = y / max(1, HEIGHT - 1)
        color = tuple(round(top[i] * (1 - t) + bottom[i] * t) for i in range(3))
        draw.line((0, y, WIDTH, y), fill=color)
    return image


BACKGROUND_COLORS = [
    ((247, 244, 238), (232, 224, 211)),
    ((246, 243, 237), (227, 219, 207)),
    ((112, 17, 32), (56, 14, 23)),
    ((247, 244, 238), (238, 232, 222)),
    ((247, 244, 238), (230, 224, 213)),
    ((255, 255, 255), (246, 242, 235)),
]
BACKGROUND_CACHE: list[Image.Image] = []


def background_for(scene_index: int) -> Image.Image:
    if not BACKGROUND_CACHE:
        BACKGROUND_CACHE.extend(
            make_background(top, bottom) for top, bottom in BACKGROUND_COLORS
        )
    return BACKGROUND_CACHE[scene_index].copy()


def rounded(
    draw: ImageDraw.ImageDraw,
    box: tuple[int, int, int, int],
    radius: int,
    fill: str | tuple[int, int, int, int],
    outline: str | tuple[int, int, int, int] | None = None,
    width: int = 1,
) -> None:
    draw.rounded_rectangle(box, radius=radius, fill=fill, outline=outline, width=width)


def draw_person(
    draw: ImageDraw.ImageDraw,
    x: int,
    y: int,
    scale: float = 1.0,
    facing: int = 1,
    color: str = BURGUNDY,
    animated: float = 0.0,
) -> None:
    s = scale
    skin = "#D9A77D"
    draw.ellipse((x - 55 * s, y - 280 * s, x + 55 * s, y - 170 * s), fill=skin)
    draw.pieslice((x - 58 * s, y - 288 * s, x + 58 * s, y - 160 * s), 180, 360, fill=INK)
    draw.rounded_rectangle(
        (x - 80 * s, y - 165 * s, x + 80 * s, y + 20 * s),
        radius=int(42 * s),
        fill=color,
    )
    shoulder = y - 120 * s
    hand_x = x + facing * (185 * s + 10 * math.sin(animated) * s)
    draw.line(
        (x + facing * 46 * s, shoulder, hand_x, y - 18 * s),
        fill=color,
        width=max(10, int(30 * s)),
    )
    draw.ellipse(
        (hand_x - 17 * s, y - 35 * s, hand_x + 17 * s, y - 1 * s),
        fill=skin,
    )
    draw.line(
        (x - 35 * s, y + 4 * s, x - 65 * s, y + 145 * s),
        fill=INK,
        width=max(10, int(27 * s)),
    )
    draw.line(
        (x + 35 * s, y + 4 * s, x + 75 * s, y + 145 * s),
        fill=INK,
        width=max(10, int(27 * s)),
    )
    draw.line(
        (x - 65 * s, y + 145 * s, x - 115 * s, y + 152 * s),
        fill=INK,
        width=max(8, int(22 * s)),
    )
    draw.line(
        (x + 75 * s, y + 145 * s, x + 125 * s, y + 152 * s),
        fill=INK,
        width=max(8, int(22 * s)),
    )


def draw_clothes(draw: ImageDraw.ImageDraw, x: int, y: int, scale: float, color: str) -> None:
    s = scale
    draw.line((x, y - 48 * s, x + 27 * s, y - 68 * s, x + 42 * s, y - 53 * s), fill=INK, width=5)
    draw.line((x + 42 * s, y - 53 * s, x + 95 * s, y - 5 * s), fill=INK, width=5)
    draw.polygon(
        [
            (x + 95 * s, y - 5 * s),
            (x + 142 * s, y + 25 * s),
            (x + 117 * s, y + 82 * s),
            (x + 102 * s, y + 150 * s),
            (x - 5 * s, y + 150 * s),
            (x - 18 * s, y + 82 * s),
            (x - 44 * s, y + 25 * s),
        ],
        fill=color,
    )
    draw.line((x - 44 * s, y + 25 * s, x + 95 * s, y - 5 * s), fill=WHITE, width=3)


def draw_bag(draw: ImageDraw.ImageDraw, x: int, y: int, scale: float, color: str) -> None:
    s = scale
    draw.arc((x + 18 * s, y - 45 * s, x + 112 * s, y + 55 * s), 180, 360, fill=INK, width=8)
    rounded(
        draw,
        (int(x), int(y), int(x + 135 * s), int(y + 135 * s)),
        int(22 * s),
        color,
    )
    draw.line((x + 25 * s, y + 45 * s, x + 110 * s, y + 45 * s), fill=WHITE, width=4)


def draw_book_stack(draw: ImageDraw.ImageDraw, x: int, y: int, scale: float = 1.0) -> None:
    colors = [BURGUNDY, "#D5B980", "#596D64"]
    for index, color in enumerate(colors):
        y0 = y + index * 36 * scale
        rounded(
            draw,
            (int(x + index * 12 * scale), int(y0), int(x + 205 * scale), int(y0 + 29 * scale)),
            5,
            color,
        )
        draw.line(
            (x + 25 * scale, y0 + 13 * scale, x + 145 * scale, y0 + 13 * scale),
            fill=WHITE,
            width=max(2, int(3 * scale)),
        )


def draw_box(draw: ImageDraw.ImageDraw, x: int, y: int, size: int, phase: float = 0.0) -> None:
    flap = 12 * math.sin(phase)
    draw.polygon(
        [(x, y + 50), (x + size // 2, y), (x + size, y + 45), (x + size // 2, y + 95)],
        fill="#D6C8AE",
    )
    draw.polygon(
        [(x, y + 50), (x + size // 2, y + 95), (x + size // 2, y + size), (x, y + size - 40)],
        fill="#B8A58A",
    )
    draw.polygon(
        [
            (x + size // 2, y + 95),
            (x + size, y + 45),
            (x + size, y + size - 40),
            (x + size // 2, y + size),
        ],
        fill="#C5B397",
    )
    draw.polygon(
        [(x, y + 50), (x + 20, y - flap), (x + size // 2, y + 26), (x + size // 2, y + 95)],
        fill="#E5D9C5",
    )


def load_logo() -> Image.Image:
    path = SOURCE / "logo-prelovedgo.png"
    return Image.open(path).convert("RGB")


def paste_logo(
    image: Image.Image,
    logo: Image.Image,
    center: tuple[int, int],
    size: int,
    radius: int = 42,
) -> None:
    x, y = center
    draw = ImageDraw.Draw(image)
    rounded(
        draw,
        (x - size // 2 - 18, y - size // 2 - 18, x + size // 2 + 18, y + size // 2 + 18),
        radius,
        WHITE,
    )
    mark = logo.resize((size, size), Image.Resampling.LANCZOS)
    image.paste(mark, (x - size // 2, y - size // 2))


def draw_scene_one(image: Image.Image, t: float, logo: Image.Image) -> None:
    draw = ImageDraw.Draw(image)
    draw.rectangle((0, 1080, WIDTH, HEIGHT), fill="#E7DFD1")
    draw.line((0, 1080, WIDTH, 1080), fill="#D2C8B8", width=5)
    draw.line((95, 1110, 985, 1110), fill="#B9AB95", width=8)
    draw.line((135, 1110, 135, 1370), fill="#B9AB95", width=8)
    draw.line((945, 1110, 945, 1370), fill="#B9AB95", width=8)
    for cx, cy in [(220, 650), (880, 610), (820, 980)]:
        draw.ellipse((cx - 50, cy - 50, cx + 50, cy + 50), fill="#E9E0D3")
    centered_text(draw, "BARANG MASIH BAGUS,", 220, font(52, True), INK)
    centered_text(draw, "tapi hanya tersimpan?", 292, font(58, True), BURGUNDY)
    draw_person(draw, 360, 1170, 0.78, 1, BURGUNDY, t)
    draw_clothes(
        draw,
        int(550 + 18 * math.sin(t * 0.8)),
        int(710 + 14 * math.sin(t * 1.2)),
        1.0,
        "#6F8174",
    )
    draw_bag(draw, 720, int(960 + 10 * math.sin(t * 1.1)), 1.0, "#B88757")
    draw_book_stack(draw, 600, 1210, 0.9)
    draw_box(draw, 775, 1175, 210, t)
    draw.ellipse((80, 550, 170, 640), outline=GOLD, width=5)
    draw.arc((76, 550, 270, 744), 205, 318, fill=GOLD, width=4)


def draw_scene_two(image: Image.Image, t: float, logo: Image.Image) -> None:
    draw = ImageDraw.Draw(image)
    centered_text(draw, "BANYAK YANG BELUM BERTEMU", 220, font(48, True), INK)
    draw.line((540, 430, 540, 1360), fill="#D9D0C3", width=4)
    # Kumpulan barang di sisi kiri.
    draw_box(draw, 105, 740, 220, t)
    draw_clothes(draw, 310, 530, 0.75, "#748677")
    draw_bag(draw, 250, 980, 0.92, "#B88757")
    draw_book_stack(draw, 82, 1240, 0.75)
    rounded(draw, (72, 1435, 472, 1510), 24, WHITE)
    draw.text((272, 1472), "Barang tidak terpakai", font=font(26, True), fill=INK, anchor="mm")
    # Calon pembeli dan ikon pencarian, bukan tampilan aplikasi.
    draw_person(draw, 760, 1110, 0.9, -1, "#586F63", t)
    draw.ellipse((785, 570, 950, 735), outline=BURGUNDY, width=14)
    draw.line((930, 715, 1010, 795), fill=BURGUNDY, width=16)
    draw.text((867, 655), "?", font=font(88, True), fill=BURGUNDY, anchor="mm")
    rounded(draw, (610, 1435, 1010, 1510), 24, WHITE)
    draw.text((810, 1472), "Mencari harga terjangkau", font=font(24, True), fill=INK, anchor="mm")
    # Garis kesempatan menyatu menjelang akhir scene.
    progress = min(1.0, max(0.0, (t - 5.0) / 7.0))
    dash_end = int(300 + progress * 480)
    for x in range(350, dash_end, 42):
        draw.ellipse((x, 900, x + 14, 914), fill=GOLD)
    draw.ellipse((dash_end - 9, 891, dash_end + 9, 909), fill=BURGUNDY)
    centered_text(draw, "Satu kesempatan untuk saling menemukan.", 1600, font(32, True), BURGUNDY)


def draw_scene_three(image: Image.Image, t: float, logo: Image.Image) -> None:
    draw = ImageDraw.Draw(image)
    draw.ellipse((80, 245, 1000, 1165), fill="#9A2938")
    draw.ellipse((160, 325, 920, 1085), fill="#A93442")
    scale_in = min(1.0, 0.72 + max(0, t) * 0.045)
    size = int(350 * scale_in)
    paste_logo(image, logo, (WIDTH // 2, 680), size, 56)
    centered_text(draw, "PrelovedGo", 1030, font(78, True), WHITE)
    centered_text(draw, "Marketplace barang preloved", 1120, font(34), "#F5E9E4")
    centered_text(draw, "Berikan kesempatan kedua untuk barang layak pakai.", 1280, font(38, True), WHITE)
    for i in range(7):
        angle = t * 0.7 + i * math.tau / 7
        x = int(WIDTH / 2 + 430 * math.cos(angle))
        y = int(680 + 430 * math.sin(angle))
        radius = 5 + (i % 3) * 3
        draw.ellipse((x - radius, y - radius, x + radius, y + radius), fill=GOLD)


def draw_scene_four_placeholder(image: Image.Image, t: float, logo: Image.Image) -> None:
    draw = ImageDraw.Draw(image)
    centered_text(draw, "LIHAT CARANYA", 202, font(56, True), INK)
    centered_text(draw, "Demo aplikasi asli", 280, font(37, True), BURGUNDY)

    # Papan storyboard yang mengaku sebagai placeholder, tidak menyerupai UI aplikasi.
    rounded(draw, (105, 450, 975, 1370), 48, "#E7E1D7")
    rounded(draw, (145, 490, 935, 1330), 36, WHITE, outline="#C9BFB2", width=5)
    paste_logo(image, logo, (WIDTH // 2, 790), 210, 34)
    centered_text(draw, "AREA REKAMAN LAYAR ASLI", 980, font(37, True), BURGUNDY)
    centered_text(draw, "Belum ada UI fitur yang ditempelkan.", 1050, font(29), INK)
    centered_text(draw, "Footage akan dipasang saat diterima.", 1105, font(29), INK)

    steps = ["BERANDA", "JUAL", "DETAIL", "CHAT", "PROFIL"]
    active = min(len(steps) - 1, int((t / 37.0) * len(steps)))
    for index, label in enumerate(steps):
        x = 95 + index * 186
        fill = BURGUNDY if index == active else WHITE
        text_fill = WHITE if index == active else INK
        rounded(draw, (x, 1430, x + 170, 1505), 27, fill, outline=BURGUNDY, width=2)
        draw.text((x + 85, 1467), label, font=font(23, True), fill=text_fill, anchor="mm")
    centered_text(draw, "Tampilan produk, Jual, Detail, Chat, Profil & Barang Saya", 1580, font(26), MUTED)


def draw_demo_overlay(image: Image.Image, t: float) -> None:
    draw = ImageDraw.Draw(image, "RGBA")
    # Brand labels are promotional overlays; the screen recording underneath stays original.
    rounded(draw, (55, 74, 560, 154), 25, (48, 21, 26, 195))
    labels = ["BERANDA", "JUAL", "DETAIL PRODUK", "CHAT", "PROFIL / BARANG SAYA"]
    index = min(len(labels) - 1, int((t / 37.0) * len(labels)))
    draw.text((88, 114), labels[index], font=font(30, True), fill=WHITE, anchor="lm")


def draw_scene_five(image: Image.Image, t: float, logo: Image.Image) -> None:
    draw = ImageDraw.Draw(image)
    centered_text(draw, "BARANG KEMBALI BERMANFAAT", 220, font(50, True), INK)
    draw_person(draw, 270, 1080, 0.9, 1, BURGUNDY, t)
    draw_person(draw, 820, 1080, 0.9, -1, GREEN, t + 0.8)
    progress = min(1.0, max(0.0, t / 9.0))
    parcel_x = int(320 + progress * 450)
    draw_box(draw, parcel_x, 760 + int(12 * math.sin(t * 2.0)), 230, t)
    draw.arc((265, 530, 835, 1070), 205, 335, fill=GOLD, width=5)
    for idx, label in enumerate(["Jual lebih praktis", "Temukan pilihan menarik", "Gunakan kembali"]):
        y = 1325 + idx * 70
        rounded(draw, (170, y, 910, y + 54), 22, WHITE)
        draw.ellipse((200, y + 17, 220, y + 37), fill=GOLD)
        draw.text((250, y + 27), label, font=font(28, True), fill=INK, anchor="lm")
    centered_text(draw, "Barang yang layak mendapat kesempatan kedua.", 1580, font(28), BURGUNDY)


def draw_scene_six(image: Image.Image, t: float, logo: Image.Image) -> None:
    draw = ImageDraw.Draw(image)
    draw.ellipse((-380, 250, 420, 1050), fill="#F0E7DF")
    draw.ellipse((760, 850, 1500, 1590), fill="#F0E7DF")
    pulse = 1.0 + 0.025 * math.sin(t * 2.0)
    paste_logo(image, logo, (WIDTH // 2, 650), int(340 * pulse), 58)
    centered_text(draw, "PrelovedGo", 1010, font(88, True), BURGUNDY)
    centered_text(draw, "Temukan. Jual. Gunakan Kembali.", 1160, font(42, True), INK)
    rounded(draw, (165, 1330, 915, 1450), 42, BURGUNDY)
    draw.text((540, 1390), "MULAI PERJALANANMU", font=font(34, True), fill=WHITE, anchor="mm")
    centered_text(draw, "PrelovedGo", 1550, font(34), MUTED)


def draw_progress(draw: ImageDraw.ImageDraw, t: float, total: float) -> None:
    draw.rounded_rectangle((70, 52, WIDTH - 70, 62), radius=5, fill="#DED8D0")
    draw.rounded_rectangle(
        (70, 52, int(70 + (WIDTH - 140) * min(1.0, t / total)), 62),
        radius=5,
        fill=BURGUNDY,
    )


def subtitle_lines(text: str, face: ImageFont.FreeTypeFont) -> list[str]:
    return wrapped(text, face, 900)


def draw_subtitle(image: Image.Image, text: str) -> None:
    if not text:
        return
    draw = ImageDraw.Draw(image, "RGBA")
    face = font(35, True)
    lines = subtitle_lines(text, face)
    line_height = 48
    box_height = len(lines) * line_height + 34
    top = HEIGHT - box_height - 90
    rounded(draw, (56, top, WIDTH - 56, top + box_height), 24, (48, 21, 26, 220))
    for index, line in enumerate(lines):
        draw.text(
            (WIDTH // 2, top + 18 + index * line_height),
            line,
            font=face,
            fill=WHITE,
            anchor="ma",
        )


def wrap_scene(image: Image.Image, scene_index: int, local_t: float, logo: Image.Image) -> None:
    if scene_index == 0:
        draw_scene_one(image, local_t, logo)
    elif scene_index == 1:
        draw_scene_two(image, local_t, logo)
    elif scene_index == 2:
        draw_scene_three(image, local_t, logo)
    elif scene_index == 3:
        draw_scene_four_placeholder(image, local_t, logo)
    elif scene_index == 4:
        draw_scene_five(image, local_t, logo)
    else:
        draw_scene_six(image, local_t, logo)


def audio_duration(path: Path) -> float:
    temporary = path.with_suffix(".wav")
    subprocess.run(
        [
            FFMPEG,
            "-y",
            "-i",
            str(path),
            "-ar",
            str(SAMPLE_RATE),
            "-ac",
            "2",
            "-c:a",
            "pcm_s16le",
            str(temporary),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    with wave.open(str(temporary), "rb") as wav:
        duration = wav.getnframes() / wav.getframerate()
    temporary.unlink(missing_ok=True)
    return duration


async def make_voice_lines() -> list[VoiceLine]:
    try:
        import edge_tts
    except ImportError as error:
        raise RuntimeError("Instal edge-tts sebelum membuat voice-over.") from error

    lines: list[VoiceLine] = []
    for scene_index, scene in enumerate(SCENES):
        for line_index, text in enumerate(scene["lines"]):
            output = AUDIO / f"voice_s{scene_index + 1:02d}_{line_index + 1:02d}.mp3"
            print(f"Voice-over: scene {scene_index + 1}, baris {line_index + 1}")
            await edge_tts.Communicate(
                text=text,
                voice=VOICE,
                rate="+4%",
                volume="+0%",
                pitch="+0Hz",
            ).save(str(output))
            lines.append(VoiceLine(scene_index, text, output))
    return lines


def schedule_lines(lines: list[VoiceLine]) -> tuple[list[float], float]:
    scene_starts: list[float] = []
    scene_durations: list[float] = []
    cursor = 0.0
    for scene_index, scene in enumerate(SCENES):
        scene_starts.append(cursor)
        scene_lines = [line for line in lines if line.scene == scene_index]
        line_cursor = cursor + 0.55
        for line in scene_lines:
            line.start = line_cursor
            line.duration = audio_duration(line.path)
            line_cursor += line.duration + 0.35
        narration_span = line_cursor - cursor
        duration = max(float(scene["minimum"]), narration_span + 0.9)
        scene_durations.append(duration)
        cursor += duration
    if cursor > 119.5:
        raise RuntimeError(
            f"Narasi membuat video {cursor:.1f} detik; edit naskah agar di bawah 120 detik."
        )
    return scene_durations, cursor


def write_srt(lines: list[VoiceLine]) -> None:
    def stamp(seconds: float) -> str:
        milliseconds = round(seconds * 1000)
        hours, remainder = divmod(milliseconds, 3_600_000)
        minutes, remainder = divmod(remainder, 60_000)
        seconds_part, millis = divmod(remainder, 1000)
        return f"{hours:02}:{minutes:02}:{seconds_part:02},{millis:03}"

    entries = []
    for number, line in enumerate(lines, start=1):
        end = line.start + line.duration
        entries.extend(
            [
                str(number),
                f"{stamp(line.start)} --> {stamp(end)}",
                "\n".join(subtitle_lines(line.text, font(35, True))),
                "",
            ]
        )
    (ROOT / "subtitle-id.srt").write_text("\n".join(entries), encoding="utf-8")


def read_voice(line: VoiceLine) -> np.ndarray:
    temporary = line.path.with_suffix(".wav")
    subprocess.run(
        [
            FFMPEG,
            "-y",
            "-i",
            str(line.path),
            "-ar",
            str(SAMPLE_RATE),
            "-ac",
            "2",
            "-c:a",
            "pcm_s16le",
            str(temporary),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    with wave.open(str(temporary), "rb") as wav:
        audio = np.frombuffer(wav.readframes(wav.getnframes()), dtype=np.int16)
        audio = audio.reshape(-1, wav.getnchannels()).astype(np.float32) / 32768.0
    temporary.unlink(missing_ok=True)
    return audio


def write_voiceover(lines: list[VoiceLine], duration: float) -> None:
    total_frames = int(math.ceil(duration * SAMPLE_RATE))
    mix = np.zeros((total_frames, 2), dtype=np.float32)
    for line in lines:
        audio = read_voice(line)
        start = int(line.start * SAMPLE_RATE)
        end = min(total_frames, start + len(audio))
        mix[start:end] += audio[: end - start] * 0.9
    peak = float(np.max(np.abs(mix))) if mix.size else 0.0
    if peak > 0.96:
        mix *= 0.96 / peak
    pcm = (np.clip(mix, -1.0, 1.0) * 32767).astype(np.int16)
    path = AUDIO / "voiceover-id.wav"
    with wave.open(str(path), "wb") as wav:
        wav.setnchannels(2)
        wav.setsampwidth(2)
        wav.setframerate(SAMPLE_RATE)
        wav.writeframes(pcm.tobytes())


def write_original_music(duration: float, scene_starts: list[float]) -> None:
    bpm = 104.0
    beat = 60.0 / bpm
    chord_notes = [
        (146.83, 220.00, 293.66, 369.99),
        (123.47, 185.00, 246.94, 293.66),
        (98.00, 146.83, 196.00, 246.94),
        (110.00, 164.81, 220.00, 277.18),
    ]
    melody = [293.66, 369.99, 440.00, 369.99, 329.63, 440.00, 493.88, 440.00]
    random = np.random.default_rng(42)
    total_frames = int(duration * SAMPLE_RATE)
    output = AUDIO / "music-original.wav"

    with wave.open(str(output), "wb") as wav:
        wav.setnchannels(2)
        wav.setsampwidth(2)
        wav.setframerate(SAMPLE_RATE)
        chunk_size = SAMPLE_RATE
        for offset in range(0, total_frames, chunk_size):
            count = min(chunk_size, total_frames - offset)
            t = (np.arange(count, dtype=np.float64) + offset) / SAMPLE_RATE
            beat_index = np.floor(t / beat).astype(np.int64)
            beat_phase = (t / beat) % 1.0
            bar_index = np.floor(t / (beat * 4)).astype(np.int64) % len(chord_notes)
            pad = np.zeros(count, dtype=np.float64)
            for chord_index, notes in enumerate(chord_notes):
                mask = bar_index == chord_index
                if not np.any(mask):
                    continue
                local_t = t[mask]
                for note_index, frequency in enumerate(notes):
                    pad[mask] += np.sin(
                        2 * math.pi * frequency * local_t + note_index * 0.31
                    ) * (0.017 if note_index else 0.026)
            melody_freq = np.asarray(melody)[beat_index % len(melody)]
            pluck = np.sin(2 * math.pi * melody_freq * t) * np.exp(-beat_phase * 5.5) * 0.055
            kick_phase = (t % (beat * 2))
            kick = np.sin(2 * math.pi * (55 - 16 * kick_phase) * kick_phase)
            kick *= np.exp(-kick_phase * 17) * 0.13
            swish = np.zeros(count, dtype=np.float64)
            noise = random.normal(0, 1, count)
            for start in scene_starts[1:]:
                local = t - start
                active = (local >= 0) & (local < 0.65)
                swish[active] += noise[active] * np.exp(-local[active] * 5) * 0.012
            signal = pad + pluck + kick + swish
            stereo = np.column_stack((signal, signal * 0.97))
            pcm = (np.clip(stereo, -0.5, 0.5) * 32767).astype(np.int16)
            wav.writeframes(pcm.tobytes())


def active_subtitle(lines: list[VoiceLine], now: float) -> str:
    for line in lines:
        if line.start <= now <= line.start + line.duration:
            return line.text
    return ""


def make_frame(
    now: float,
    scene_index: int,
    scene_local: float,
    total: float,
    scene_local_duration: float,
    logo: Image.Image,
    lines: list[VoiceLine],
) -> Image.Image:
    image = background_for(scene_index)
    wrap_scene(image, scene_index, scene_local, logo)
    if scene_index == 3 and not (SOURCE / "app-demo.mp4").exists():
        pass
    draw = ImageDraw.Draw(image)
    draw_progress(draw, now, total)
    draw_subtitle(image, active_subtitle(lines, now))
    if scene_local < 0.55 and scene_index > 0:
        wipe = int(WIDTH * (1 - scene_local / 0.55))
        ImageDraw.Draw(image).rectangle((0, 0, wipe, HEIGHT), fill=BURGUNDY)
    return image


def render_video_only(
    lines: list[VoiceLine],
    scene_durations: list[float],
    duration: float,
    app_demo: Path | None,
    output: Path,
) -> list[float]:
    scene_starts = []
    position = 0.0
    for scene_duration in scene_durations:
        scene_starts.append(position)
        position += scene_duration

    command = [
        FFMPEG,
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgb24",
        "-s:v",
        f"{WIDTH}x{HEIGHT}",
        "-r",
        str(FPS),
        "-i",
        "pipe:0",
        "-an",
        "-c:v",
        "libx264",
        "-preset",
        "fast",
        "-crf",
        "19",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        str(output),
    ]
    encoder = subprocess.Popen(command, stdin=subprocess.PIPE, stderr=subprocess.PIPE)
    logo = load_logo()
    demo_process: subprocess.Popen[bytes] | None = None
    if app_demo:
        demo_command = [
            FFMPEG,
            "-hide_banner",
            "-loglevel",
            "error",
            "-stream_loop",
            "-1",
            "-i",
            str(app_demo),
            "-an",
            "-vf",
            f"scale={WIDTH}:{HEIGHT}:force_original_aspect_ratio=decrease,"
            f"pad={WIDTH}:{HEIGHT}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps={FPS}",
            "-f",
            "rawvideo",
            "-pix_fmt",
            "rgb24",
            "pipe:1",
        ]
        demo_process = subprocess.Popen(
            demo_command,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
        )

    frame_bytes = WIDTH * HEIGHT * 3
    frame_count = int(round(duration * FPS))
    for index in range(frame_count):
        now = index / FPS
        scene_index = len(scene_starts) - 1
        for candidate, start in enumerate(scene_starts):
            if now < start + scene_durations[candidate]:
                scene_index = candidate
                break
        scene_local = now - scene_starts[scene_index]

        if scene_index == 3 and demo_process and demo_process.stdout:
            raw = demo_process.stdout.read(frame_bytes)
            if len(raw) != frame_bytes:
                raise RuntimeError("Rekaman layar aplikasi tidak dapat dibaca hingga selesai.")
            image = Image.frombytes("RGB", (WIDTH, HEIGHT), raw)
            draw_demo_overlay(image, scene_local)
            draw_subtitle(image, active_subtitle(lines, now))
            draw_progress(ImageDraw.Draw(image), now, duration)
        else:
            image = make_frame(
                now,
                scene_index,
                scene_local,
                duration,
                scene_durations[scene_index],
                logo,
                lines,
            )
        assert encoder.stdin is not None
        encoder.stdin.write(image.tobytes())
        if index % FPS == 0:
            print(f"Render frame {index}/{frame_count} ({now:.0f}s)")

    if demo_process:
        demo_process.terminate()
        demo_process.wait(timeout=10)
    if encoder.stdin:
        encoder.stdin.close()
    stderr = encoder.stderr.read().decode("utf-8", errors="replace") if encoder.stderr else ""
    code = encoder.wait()
    if code != 0:
        raise RuntimeError(f"FFmpeg video encoding failed: {stderr[-2000:]}")
    return scene_starts


def compose(output: Path, video_only: Path, duration: float) -> None:
    voice = AUDIO / "voiceover-id.wav"
    music = AUDIO / "music-original.wav"
    subprocess.run(
        [
            FFMPEG,
            "-hide_banner",
            "-loglevel",
            "error",
            "-y",
            "-i",
            str(video_only),
            "-i",
            str(voice),
            "-i",
            str(music),
            "-filter_complex",
            "[1:a]volume=1.0[v];[2:a]volume=0.16[m];"
            "[v][m]amix=inputs=2:duration=longest:normalize=0,"
            "alimiter=limit=0.94[a]",
            "-map",
            "0:v:0",
            "-map",
            "[a]",
            "-t",
            f"{duration:.3f}",
            "-c:v",
            "copy",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-movflags",
            "+faststart",
            str(output),
        ],
        check=True,
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Render the PrelovedGo promo video.")
    parser.add_argument(
        "--app-demo",
        type=Path,
        help="Authentic screen recording to replace the clearly marked demo placeholder.",
    )
    args = parser.parse_args()
    AUDIO.mkdir(parents=True, exist_ok=True)
    SOURCE.mkdir(parents=True, exist_ok=True)
    if not (SOURCE / "logo-prelovedgo.png").exists():
        raise FileNotFoundError("Logo resmi tidak ditemukan di assets/source.")

    app_demo = args.app_demo
    if app_demo and not app_demo.is_absolute():
        app_demo = ROOT / app_demo
    if app_demo and not app_demo.is_file():
        raise FileNotFoundError(f"Rekaman aplikasi tidak ditemukan: {app_demo}")

    lines = asyncio.run(make_voice_lines())
    scene_durations, duration = schedule_lines(lines)
    starts = []
    cursor = 0.0
    for scene_duration in scene_durations:
        starts.append(cursor)
        cursor += scene_duration
    write_srt(lines)
    write_voiceover(lines, duration)
    write_original_music(duration, starts)

    draft = app_demo is None
    video_only = ROOT / "video-only.tmp.mp4"
    output = ROOT / ("PrelovedGo-Draft.mp4" if draft else "PrelovedGo.mp4")
    render_video_only(lines, scene_durations, duration, app_demo, video_only)
    compose(output, video_only, duration)
    video_only.unlink(missing_ok=True)
    print(f"Output: {output}")
    print(f"Duration: {duration:.2f} seconds")
    print(f"Canvas: {WIDTH}x{HEIGHT} at {FPS} FPS")
    if draft:
        print("Draft contains an explicit app-recording placeholder, not fabricated UI.")


if __name__ == "__main__":
    main()
