"""Versioned, offline-readable catalogue of optional kitchen study models.
Run from the private build root with an input directory of rendered JPEGs.
No modification to the R1 catalogue, signed renderer, scene files or source GLBs.
"""
import hashlib, json, sys
from html import escape
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_STORED
from asset_files import checked_blob, FITS, pin

ROOT=Path(__file__).resolve().parents[1]
files=ROOT/'archive/fittings'
names=[
 ('SINK.01','单槽与高弯龙头','独立组件','水槽 洗菜池 洗涤区 单盆 下水 洗菜盆 龙头 排水',
  '水槽、沥水篮、龙头和洗手液瓶可分别定位。图中的示范台面用于说明安装关系，单件文件不含台面。'),
 ('FAYVEN.K01','水槽与抽屉厨墙','滑轨抽屉','厨房 橱柜 水槽 洗菜区 龙头 餐具 滑轨 收纳 切菜',
  '左侧为开孔台面和洗菜区。右侧餐具抽屉有屉盒、导轨和分格，可沿深度方向往返。'),
 ('FAYVEN.X02','双门冷藏柜与内胆','双门联动','厨房 冰箱 冷藏 双开门 取菜 同步 开合',
  '两扇门各绕外缘铰链同步开合，包含层架、门篮和果蔬盒。'),
 ('FAYVEN.I01','格栅岛台与切配板','切配布景','厨房 岛台 砧板 菜板 下厨 备菜 案板',
  '台面保留灶位，补入木质切配板与食材。可由洗菜区移镜到备菜区。')]
def sha(data):
    return hashlib.sha256(data).hexdigest()
def pack(previews):
    base=pin()
    edition='Sofia-Kitchen-F1.zip'
    models={};photos={};rows=[]
    for key,name,ability,terms,note in names:
        origin=base['by_id'].get(key)
        if origin:assert FITS[key]['base']==origin['sha']
        else:assert key=='SINK.01'
        data=checked_blob((files/(key+'.glb')).read_bytes(),FITS[key]['sha'])
        shape=json.loads((previews/(key+'.json')).read_text())
        picture=(previews/(key+'.jpg')).read_bytes()
        assert picture.startswith(b'\xff\xd8') and sha(picture)==shape['sha'] and len(picture)<180000
        scope='FAYVEN' if origin else 'COMMON'
        file='glb/'+key+'-fit.glb'
        image='preview/'+key+'.jpg'
        models[file]=data;photos[image]=picture
        rows.append(dict(id=key+'-F1' if origin else key,source=key,name=name,code=scope,edition='F1',kind='厨房补件',feature=ability,keywords=terms,
                         series='Fayven Master' if origin else '通用软装',note=note,file=file,photo=image,sha=sha(data),base=origin and origin['sha'],
                         dims=shape['dims'],pieces=shape['pieces'],picture=sha(picture)))
    cards=''.join(f"""<article><a href="{r['photo']}"><img alt="{escape(r['name'])}" src="{r['photo']}" width="800" height="650"></a>
<section><small>{r['id']}　/　{escape(r['feature'])}</small><h2>{escape(r['name'])}</h2><p>{escape(r['note'])}</p>
<a download href="{r['file']}">下载 GLB</a>　<a href="{r['photo']}">查看渲染图</a></section></article>""" for r in rows)
    html=f"""<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src 'self' file:">
<title>索菲亚 · 厨房补件 F1</title>
<style>*{{box-sizing:border-box}}body{{max-width:1100px;margin:0 auto;padding:36px 4vw;background:#f5f6f9;color:#172235;font:16px/1.65 system-ui,sans-serif}}
h1,h2,p{{margin:0 0 .65rem}}h1{{font-size:clamp(25px,5vw,33px)}}h2{{font-size:21px}}a{{color:#0755df;text-underline-offset:4px}}p{{color:#47586e}}
small{{font-weight:600;font-size:14px;color:#305b92}}main{{display:grid;gap:24px;grid-template-columns:repeat(auto-fit,minmax(min(100%,310px),1fr));margin:24px 0}}
article{{overflow:hidden;background:white;border-radius:12px;box-shadow:0 2px 10px #00133808}}section{{padding:20px 24px 23px}}img{{display:block;width:100%;height:auto}}footer{{font-size:14px}}</style>
<header><small>索菲亚全屋定制　 /　 三维资产</small><h1>厨房补件 F1</h1><p>独立水槽组件与三款厨房模型。原 R1 库单独保留。图片为模型实渲，尺寸和组合仅作内部示意。</p></header>
<main>{cards}</main><footer>下载后可用 Blender 导入 GLB。开门与拉屉由分镜驱动，文件保留转轴和滑轨，不含动画时间轴。　
<a href="manifest.json">资产清单</a>　<a href="SHA256SUMS.txt">文件校验</a></footer></html>"""
    catalogue=dict(version='F1',zip=edition,rows=rows,library=base['digest'])
    payload={**models,**photos,'manifest.json':json.dumps(catalogue,ensure_ascii=False,indent=2).encode(),'index.html':html.encode()}
    payload['SHA256SUMS.txt']=''.join(f'{sha(v)}  {k}\n' for k,v in payload.items()).encode()
    dest=BytesIO()
    with ZipFile(dest,'w') as z:
        for k,v in payload.items():
            zi=ZipInfo(k,date_time=(2026,12,28,0,0,0));zi.external_attr=0o100644<<16
            z.writestr(zi,v,compress_type=ZIP_STORED)
    data=dest.getvalue()
    offsets={}
    with ZipFile(BytesIO(data)) as z:
        assert z.testzip() is None
        for entry in z.infolist():
            key=entry.filename
            assert entry.compress_type==ZIP_STORED and key.isascii()
            at=entry.header_offset+30+len(key)+len(entry.extra)
            assert data[at:at+entry.file_size]==payload[key]==z.read(key)
            offsets[key]=dict(at=at,size=entry.file_size)
    index={**catalogue,'digest':sha(data),'bytes':len(data),'offsets':offsets}
    (files/edition).write_bytes(data)
    (files/'edition.json').write_text(json.dumps(index,indent=2,ensure_ascii=False)+'\n')
    print('Verified accessory edition',len(payload),len(data),index['digest'])
if __name__=='__main__': pack(Path(sys.argv[1]))
