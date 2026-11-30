# 使い方: python3 diff.py <フォルダA> <フォルダB> [差分画像の出力先]
import sys,os
from PIL import Image, ImageChops
a,b=sys.argv[1],sys.argv[2]; out=sys.argv[3] if len(sys.argv)>3 else None
if out: os.makedirs(out,exist_ok=True)
for f in sorted(os.listdir(a)):
    if not f.endswith('.png'): continue
    A=Image.open(os.path.join(a,f)).convert('RGB'); B=Image.open(os.path.join(b,f)).convert('RGB')
    if A.size!=B.size: print(f'{f}: サイズ違い {A.size} -> {B.size}'); continue
    d=ImageChops.difference(A,B); bbox=d.getbbox()
    if not bbox: print(f'{f}: 同じ'); continue
    px=sum(1 for p in d.getdata() if p!=(0,0,0))
    print(f'{f}: 差分 {px}px 範囲 {bbox}')
    if out: d.point(lambda v:255 if v else 0).save(os.path.join(out,f))
