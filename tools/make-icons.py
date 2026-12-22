from pathlib import Path
from PIL import Image, ImageDraw
root = Path(__file__).resolve().parents[1] / 'icons'
root.mkdir(exist_ok=True)
for size in (16, 32, 48, 128):
    scale = 4
    im = Image.new('RGBA', (size * scale, size * scale))
    d = ImageDraw.Draw(im)
    def box(values): return tuple(int(v * size * scale) for v in values)
    d.rounded_rectangle(box((.03,.03,.97,.97)), radius=int(size*scale*.23), fill='#24795f')
    d.polygon([box((.21,.26)),box((.44,.29)),box((.50,.34)),box((.56,.29)),box((.79,.26)),box((.79,.70)),box((.56,.75)),box((.50,.80)),box((.44,.75)),box((.21,.70))], fill='#eaf4de')
    d.line([box((.50,.36)),box((.50,.72))],fill='#24795f',width=max(1,int(size*scale*.035)))
    d.polygon([box((.59,.42)),box((.59,.61)),box((.74,.515))],fill='#24795f')
    im.resize((size,size),Image.Resampling.LANCZOS).save(root / f'{size}.png')
