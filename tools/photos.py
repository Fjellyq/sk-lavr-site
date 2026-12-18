"""Run from any directory with Python 3.10+ and Pillow. Never edit sources in place."""
import hashlib
import html
import shutil
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageEnhance, ImageFilter, ImageOps

ROOT = Path(__file__).resolve().parents[1]
BACKUP = ROOT / '_originals_backup'
# File, WebP stem, midtone gamma, contrast, saturation, sharpen %, cover crop centre.
SELECTION = {
    "35lic": [
        ("35lic4.png", "entrance-after", .965, 1.034, 1.00, 32, .58),
        ("35lic1.jpg", "entrance-before", .955, 1.01, .985, 23, None),
        ("35lic2.jpg", "reinforcement", .972, 1.012, .985, 22, None),
        ("35lic3.jpg", "formwork", .974, 1.018, .99, 23, None),
    ],
    "blagoustroystvo": [
        ("3.jpg", "paving", .944, 1.038, .995, 28, .47),
        ("photo_2026-12-19_00-51-47.jpg", "courtyard", .945, 1.024, .99, 22, None),
        ("2.jpg", "curb", .967, 1.02, .975, 20, None),
    ],
    "fasad": [
        ("fasad2.jpg", "brick", .934, 1.055, 1.005, 42, .49),
        ("fasad1.jpg", "lift", .915, 1.026, .99, 35, None),
    ],
    "gvardeysk": [
        ("photo_2026-12-19_00-51-08.jpg", "hall-after", .909, 1.058, .965, 42, .42),
        ("photo_2026-12-19_00-50-23.jpg", "hall-before", .94, 1.018, .975, 26, None),
        ("photo_2026-12-19_00-51-14.jpg", "classroom", .932, 1.04, .98, 35, None),
    ],
}
SKIP = {
    "1.jpg": "Обзор проезда перекрыт техникой справа.",
    "4.jpg": "Сильный встречный свет, блик и глубокая тень.",
    "5.jpg": "Следы техники и насыпь занимают передний план. Общий вид двора лучше показывает этап.",
    "photo_2026-12-19_00-50-36.jpg": "Тесный технический ракурс, тёмный проём и строительный мусор.",
    "photo_2026-12-19_00-50-40.jpg": "Большую часть кадра занимает затенённое перекрытие.",
    "photo_2026-12-19_00-51-11.jpg": "Повторный вид коридора с лестницей и инвентарём. Арки выразительнее.",
}
TITLES = {"35lic":"Лицей № 35", "blagoustroystvo":"Благоустройство", "fasad":"Фасад", "gvardeysk":"Школа № 1"}
def digest(f):
    return hashlib.sha256(f.read_bytes()).digest()

def backup():
    for folder in SELECTION:
        for src in (ROOT / "images" / folder).iterdir():
            if src.suffix.lower() not in {".jpg", ".jpeg", ".png"}:
                continue
            dest = BACKUP / folder / src.name
            dest.parent.mkdir(exist_ok=True, parents=True)
            if not dest.exists():
                shutil.copy2(src, dest)
            if digest(dest) != digest(src):
                raise RuntimeError("Изменён оригинал, сохраните отдельную резервную копию: " + str(src))

def export(im, path, strength, cap):
    # Downsize only high-detail frames that cannot meet the byte budget at normal quality.
    for edge in (1600, 1280, 1120, 960):
        sized = ImageOps.contain(im, (edge,edge), Image.Resampling.LANCZOS) if max(im.size)>edge else im
        sharp = sized.filter(ImageFilter.UnsharpMask(radius=1.1, percent=strength, threshold=4))
        for quality in (86, 82, 78, 74):
            buf = BytesIO()
            sharp.save(buf, "WEBP", quality=quality, method=5)
            if len(buf.getvalue()) <= cap:
                path.write_bytes(buf.getvalue())
                return sharp.size
    raise RuntimeError(str(path))

def main():
    backup()
    board = Image.new("RGB", (1012, 670), "#ffffff")
    report = ["# Фотографии объектов", "", "Оригиналы и WebP. Размеры в пикселях, вес в байтах.", ""]
    review = ['<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>СК Лавр · Отбор фотографий</title>',
        '<style>body{font:16px/1.5 system-ui;color:#1e242b;background:#f3f6f8;max-width:1200px;margin:4vw auto;padding:0 3vw}h2{margin-top:50px}figure{margin:12px 0 28px;display:grid;grid-template-columns:1fr 1fr;gap:10px}img{display:block;width:100%;border-radius:10px}a{color:#9a4000}figcaption{grid-column:1/-1;overflow-wrap:anywhere}small{color:#586978}</style>',
        '<h1>Отбор фотографий · СК Лавр</h1><p>Слева оригинал, справа обработанный WebP. Нажмите на фото для просмотра в полном размере.</p><img src="covers.jpg" alt="Обложки четырёх объектов">']
    total = used = optimized = covers = 0
    for n, (folder, entries) in enumerate(SELECTION.items()):
        directory = ROOT / 'images' / folder
        report += ["## "+TITLES[folder]+" · images/"+folder, "", "| Оригинал | Формат | Размер | Вес | WebP | Размер | Вес |", "|---|---|---|---:|---|---|---:|"]
        review.append('<h2>'+TITLES[folder]+'</h2>')
        for name, stem, gamma, contrast, saturation, sharp, center in entries:
            src = directory / name
            out = directory / (stem+'.webp')
            with Image.open(src) as orig:
                kind = orig.format
                im = ImageOps.exif_transpose(orig).convert("RGB")
            # Tone curve with fixed endpoints, no replacement of pixels or textures.
            lut = [round(255*(x/255)**gamma) for x in range(256)]
            image = ImageEnhance.Contrast(im.point(lut*3)).enhance(contrast)
            image = ImageEnhance.Color(image).enhance(saturation)
            w,h = export(image,out,sharp,300000)
            if center is not None:
                cover = ImageOps.fit(image,(760,500),Image.Resampling.LANCZOS,centering=(.5,center))
                dest = directory / (stem+'-cover.webp')
                export(cover,dest,sharp,115000)
                covers += dest.stat().st_size
                with Image.open(dest) as thumb:
                    board.paste(thumb.resize((500,329), Image.Resampling.LANCZOS), (n%2*512,n//2*341))
                if folder=="35lic":
                    ImageOps.fit(image,(1200,630),Image.Resampling.LANCZOS,centering=(.5,.6)).save(ROOT/'images/preview.jpg', quality=86,optimize=True)
            size = src.stat().st_size
            new = out.stat().st_size
            used += size
            optimized += new
            report.append(f'| {name} | {kind} | {im.width}×{im.height} | {size} | {out.name} | {w}×{h} | {new} |')
            note = ' · Обложка' if center is not None else ''
            review.append(f'<figure><figcaption>{html.escape(name)}{note} · {size//1000} → {new//1000} КБ</figcaption>')
            for url in (folder+'/'+name, '../images/'+folder+'/'+out.name):
                review.append(f'<a href="{url}"><img loading="lazy" src="{url}" alt="{stem}"></a>')
            review.append('</figure>')
        for src in sorted(directory.iterdir()):
            if src.name not in SKIP:
                continue
            total += src.stat().st_size
            with Image.open(src) as pic:
                report.append(f'| {src.name} | {pic.format} | {pic.width}×{pic.height} | {src.stat().st_size} | Пропущено | — | — |')
            review.append(f'<p><a href="{folder}/{src.name}">{src.name}</a> · {SKIP[src.name]}</p>')
        report.append('')
    report += ['## Не отобраны', ''] + ['- '+name+' — '+why for name,why in SKIP.items()]
    report += ['', 'Видео gvardeysk/IMG_3660.mp4 (848×464, 3 477 037 байт) не входит в отбор фотографий.',
        '',f'Все оригиналы {total+used}. Отобранные {used} → {optimized}. Дополнительно четыре обложки {covers}.']
    board.save(BACKUP/'covers.jpg', quality=94)
    (BACKUP/'review.html').write_text('\n'.join(review)+'</html>\n',encoding='utf-8')
    (ROOT/'images/inventory.md').write_text('\n'.join(report)+'\n',encoding='utf-8')
    print(report[-1])

if __name__ == "__main__":
    main()
