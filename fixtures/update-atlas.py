#!/usr/bin/env python3
"""Build a small, entirely original 6-page bundled DjVu fixture.
Requires Python, Pillow (with libraqm), DejaVu Sans regular/bold and DjVuLibre
tools c44, cjb2, djvm, djvused, djvutxt. No network or external book files.
"""
import os
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).with_suffix('.djvu')
FONTS = Path(os.environ.get('UR_FONT_DIR','/usr/share/fonts/truetype/dejavu'))
def face(size, weight=''):
    return ImageFont.truetype(str(FONTS/f'DejaVuSans{weight}.ttf'),size)
def run(*args):
    return subprocess.check_output(args,text=True)

scans = [
    ['The silent ferry', 'At dawn we crossed the river.', 'The ferry passed a white sail.', 'We saw two lights on the hill.'],
    ['Зелёный берег', 'Утром мы вышли на берег.', 'Река была тихой и светлой.', 'Вдали горели два фонаря.'],
    ['Sakin kıyı', 'Sabah nehrin kıyısına geldik.', 'Küçük bir tekne suya indi.', 'Tepede iki ışık gördük.'],
    ['رحلة النهر', 'ذهبنا إلى النهر في الصباح.', 'كان الماء صافيا والجو جميلا.', 'رأينا قاربا صغيرا في الماء.']
]
def page(root, i):
    w,h = (1080,1360) if i in (1,6) else (1140,800)
    im=Image.new('RGB',(w,h),'white')
    draw=ImageDraw.Draw(im)
    if i == 1 or i == 6:
        if i==1:
            heading='Across the inlet'
            lines=['A path of silver runs across the inlet.',
                   'The green cliffs guard a narrow beach.',
                   'Before noon, we pass the old station.']
            draw.rectangle((80,680,1000,1240),fill='#D9EDE6')
            draw.ellipse((665,730,880,945),fill='#EC7642')
            draw.polygon([(80,1060),(300,780),(620,1060),(840,925),(1000,1060),(1000,1240),(80,1240)],fill='#275E4C')
            draw.rectangle((80,1070,1000,1240),fill='#4080A0')
        else:
            heading='The last crossing'
            lines=['Evening settled over the quiet harbor.',
                   'The lighthousekeeper closed the gate.',
                   'A small bell marked the final crossing.']
        txt=['(page 0 0 %d %d'%(w,h)]
        for j,line in enumerate([heading]+lines):
            f = face(66,'-Bold') if j==0 else face(43)
            y=126 if not j else 258+86*(j-1)
            x=80
            draw.text((x,y),line,font=f,fill='#174D37' if i==1 and not j else 'black')
            left,top,right,bottom=draw.textbbox((x,y),line,font=f)
            if j==0: txt.append('(para %d %d %d %d'%(left,h-bottom,right,h-top))
            elif j==1: txt.append('(para %d %d %d %d'%(x,h-520,w-40,h-245))
            txt.append('(line %d %d %d %d'%(left,h-bottom,right,h-top))
            prefix=''
            for word in line.split(' '):
                x1=round(x+draw.textlength(prefix,font=f))
                a,b,c,d=draw.textbbox((x1,y),word,font=f)
                txt.append('(word %d %d %d %d "%s")'%(a,h-d,c,h-b,word))
                prefix+=word+' '
            txt.append(')')
            if j in (0,len(lines)): txt.append(')')
        txt.append(')')
        (root/f'page{i}.txt').write_text('\n'.join(txt),encoding='utf8')
    else:
        for j,text in enumerate(scans[i-2]):
            font=face((88 if not j else 66) if i==5 else (66 if not j else 54))
            assert draw.textlength(text,font=font)<w-100
            draw.text((w-80 if i==5 else 80,112+130*j),text,
                      anchor='ra' if i==5 else 'la',font=font,fill='black',
                      direction='rtl' if i==5 else 'ltr')
    doc=root/f'page{i}.djvu'
    if i==1:
        im.save(root/'input.ppm')
        run('c44','-dpi','150','-slice','100+10',root/'input.ppm',doc)
    else:
        im.convert('1',dither=Image.Dither.NONE).save(root/'input.pbm',format='PPM')
        run('cjb2','-dpi','150',root/'input.pbm',doc)
    if i in (1,6):
        run('djvused',doc,'-s','-e',f'select 1; set-txt {root}/page{i}.txt')
    if i==1:
        meta=root/'metadata.txt'
        meta.write_text('Title\t"Across the inlet"\nAuthor\t"River Studio"\n',encoding='utf8')
        run('djvused',doc,'-s','-e',f'select 1; set-meta {meta}')
    return doc

if __name__=='__main__':
    with TemporaryDirectory() as tmp:
        root=Path(tmp)
        pages=[page(root,i) for i in range(1,7)]
        run('djvm','-c',root/'atlas.djvu',*pages)
        data=run('djvutxt',root/'atlas.djvu')
        assert 'lighthousekeeper' in data and 'silent ferry' not in data
        assert run('djvused',root/'atlas.djvu','-e','n').strip()=='6'
        OUT.write_bytes((root/'atlas.djvu').read_bytes())
        OUT.with_name('update-standalone.djv').write_bytes(pages[1].read_bytes())
        print(OUT.name, OUT.stat().st_size,'bytes')
