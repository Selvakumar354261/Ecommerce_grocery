from io import BytesIO

from PIL import Image

from app.catalogue import product_images
from conftest import login

API='/api/v1/'
ADMIN=API+'admin/products/1/images'


def photo(colour='red',size=(1600,800),kind='JPEG',**more):
    out=BytesIO();Image.new(more.pop('mode','RGB'),size,colour).save(out,kind,**more);return out.getvalue()


def test_photos_are_made_smaller_shown_to_everyone_and_kept_in_order():
    admin,visitor=login(),__import__('fastapi.testclient',fromlist=['TestClient']).TestClient(login().app)
    exif=Image.Exif();exif[0x0112]=6;exif[0x010F]='Secret phone'
    first,=admin.post(ADMIN,content=photo(exif=exif)).json()['images']
    clear=admin.post(ADMIN,content=photo((0,0,0,0),(300,300),'PNG',mode='RGBA')).json()['images'][1]
    for size,longest in (('small',420),('large',1200)):
        shown=visitor.get(f'{API}product-images/{first}/{size}');assert shown.status_code==200 and 'immutable' in shown.headers['cache-control'] and shown.headers['content-type']=='image/webp'
        with Image.open(BytesIO(shown.content)) as made:
            # Turned upright as the camera asked, and nothing about the phone is left.
            assert made.size==(longest//2,longest) and not made.getexif() and b'Secret' not in shown.content
    with Image.open(BytesIO(visitor.get(f'{API}product-images/{clear}/small').content)) as made:assert made.size==(300,300) and min(made.convert('RGB').getpixel((9,9)))>250
    find=lambda:next(p for p in visitor.get(API+'catalogue').json() if p['id']==1)['images']
    assert find()==[first,clear] and next(p for p in visitor.get(API+'catalogue').json() if p['id']==2)['images']==[]
    assert admin.put(ADMIN,json={'ids':[clear,first]}).json()=={'images':[clear,first]} and find()==[clear,first]
    for wrong in ([clear],[clear,clear],[clear,first,99]):assert admin.put(ADMIN,json={'ids':wrong}).status_code==409
    assert admin.post(API+'admin/products/2/images',content=photo('blue')).status_code==200
    assert admin.delete(f'{API}admin/products/2/images/{first}').status_code==404
    assert admin.delete(f'{ADMIN}/{clear}').json()=={'images':[first]} and visitor.get(f'{API}product-images/{clear}/small').status_code==404
    listed=admin.get(API+'admin/products',params={'photos':'missing'}).json();assert listed and not {1,2}&{p['id'] for p in listed}
    assert {p['id']:p['images'] for p in admin.get(API+'admin/products').json()}[1]==[first]
    row=next(p for p in admin.get(API+'admin/product-images').json() if p['id']==1);assert (row['code'],row['photos'])==('PRD-000001',1) and row['skus']


def test_wrong_files_too_many_and_other_staff_are_refused(monkeypatch):
    admin=login();send=lambda x:admin.post(ADMIN,content=x)
    for wrong in (b'',b'hello',b'%PDF-1.4',photo()[:300],photo(size=(50,500)),photo(kind='GIF'),b'<svg xmlns="http://www.w3.org/2000/svg"/>',b'x'*5_000_001):assert send(wrong).status_code==422,wrong[:9]
    with monkeypatch.context() as limit:limit.setattr(product_images,'MAX_PIXELS',1000);assert 'too large' in send(photo()).text
    same=photo();assert send(same).status_code==200 and send(same).status_code==409
    for shade in range(5):assert send(photo((shade*40,0,0))).status_code==200
    assert 'up to 6' in send(photo('green')).text and admin.post(API+'admin/products/99999/images',content=photo()).status_code==404
    for who in ('manager','cashier','inventory','customer'):
        other=login(who+'@gmail.com')
        assert other.post(ADMIN,content=photo('white')).status_code==403 and other.delete(ADMIN+'/1').status_code==403 and other.get(API+'admin/product-images').status_code==403
