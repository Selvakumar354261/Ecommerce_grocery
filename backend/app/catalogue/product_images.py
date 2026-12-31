"""Photos of products. The first one is the main photo; without any, the shop draws a picture."""
import hashlib
from io import BytesIO
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from PIL import Image, ImageOps
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from starlette.concurrency import run_in_threadpool

from ..core.db import database
from ..core.security import current_user, require
from ..core.services import audit, get_or_404
from ..models import Product, ProductImage, Variant

router=APIRouter(prefix='/api/v1')
PUBLIC='/api/v1/product-images/'
MOST=6
MAX_BYTES=5_000_000
MAX_PIXELS=50_000_000
SIZES={'large':(1200,82),'small':(420,78)}


def admin(user=Depends(current_user)):
    require(user,('admin',));return user


def shrink(payload):
    """The photo in both sizes. Making them again also drops the place and phone details that cameras store."""
    try:
        with Image.open(BytesIO(payload),formats=('JPEG','PNG','WEBP')) as picture:
            if picture.width*picture.height>MAX_PIXELS:raise HTTPException(422,'This photo is too large. Choose one of up to 50 megapixels.')
            if min(picture.size)<100:raise HTTPException(422,'This photo is too small. Choose one of at least 100 x 100 pixels.')
            picture=ImageOps.exif_transpose(picture)
            if picture.mode in ('RGBA','LA','PA') or 'transparency' in picture.info:
                clear=picture.convert('RGBA');picture=Image.new('RGB',clear.size,'white');picture.paste(clear,mask=clear.getchannel('A'))
            else:picture=picture.convert('RGB')
            made={}
            for name,(longest,quality) in SIZES.items():
                copy=picture.copy();copy.thumbnail((longest,longest),Image.Resampling.LANCZOS)
                out=BytesIO();copy.save(out,'WEBP',quality=quality,method=4);made[name]=out.getvalue()
            return made
    except HTTPException:raise
    except Exception:raise HTTPException(422,'This photo could not be opened. Choose a JPG, PNG or WebP picture.') from None


def images_of(db,product_ids=None):
    """product id -> photo ids, the main photo first. The pictures themselves are not loaded."""
    query=select(ProductImage.product_id,ProductImage.id).order_by(ProductImage.position,ProductImage.id)
    if product_ids is not None:query=query.where(ProductImage.product_id.in_(product_ids))
    found={}
    for product,ident in db.execute(query):found.setdefault(product,[]).append(ident)
    return found


@router.get('/product-images/{ident}/{size}')
def show(ident:int,size:Literal['small','large'],db=Depends(database)):
    content=db.scalar(select(getattr(ProductImage,size)).where(ProductImage.id==ident))
    if content is None:raise HTTPException(404,'Photo not found.')
    # A photo never changes under its number, so browsers may keep it.
    return Response(content,media_type='image/webp',headers={'Cache-Control':'public, max-age=31536000, immutable'})


@router.get('/admin/product-images')
def overview(user=Depends(admin),db=Depends(database)):
    """Every active product with what a photo's file name may say, and how many photos it has."""
    counts=dict(db.execute(select(ProductImage.product_id,func.count()).group_by(ProductImage.product_id)).all());skus={}
    for product,sku in db.execute(select(Variant.product_id,Variant.sku).where(Variant.active==True).order_by(Variant.id)):skus.setdefault(product,[]).append(sku)
    return [{'id':p,'code':f'PRD-{p:06d}','name':name,'category':category,'skus':skus.get(p,[]),'photos':counts.get(p,0)}
        for p,name,category in db.execute(select(Product.id,Product.name,Product.category).where(Product.active==True).order_by(Product.name,Product.id))]


@router.post('/admin/products/{ident}/images')
async def add(ident:int,request:Request,user=Depends(admin),db=Depends(database)):
    payload=bytearray()
    async for chunk in request.stream():
        payload.extend(chunk)
        if len(payload)>MAX_BYTES:raise HTTPException(422,'The photo must be 5 MB or smaller.')
    payload=bytes(payload)
    def store():
        made=shrink(payload);digest=hashlib.sha256(payload).hexdigest()
        get_or_404(db,Product,ident,True)
        saved=db.execute(select(ProductImage.sha256,ProductImage.position).where(ProductImage.product_id==ident)).all()
        if digest in {x.sha256 for x in saved}:raise HTTPException(409,'This photo was already added to this product.')
        if len(saved)>=MOST:raise HTTPException(422,f'A product can have up to {MOST} photos. Remove one first.')
        image=ProductImage(product_id=ident,position=max((x.position for x in saved),default=0)+1,sha256=digest,created_by=user.id,**made)
        db.add(image);db.flush();audit(db,user,'product.photo_add',ident,photo=image.id)
        return {'images':images_of(db,[ident])[ident]}
    return await run_in_threadpool(store)


class OrderOfPhotos(BaseModel):
    ids:list[int]=Field(min_length=1,max_length=MOST)


@router.put('/admin/products/{ident}/images')
def arrange(ident:int,data:OrderOfPhotos,user=Depends(admin),db=Depends(database)):
    get_or_404(db,Product,ident,True)
    if sorted(data.ids)!=sorted(images_of(db,[ident]).get(ident,[])):raise HTTPException(409,'The photos of this product changed. Open them again.')
    for place,photo in enumerate(data.ids,1):db.execute(ProductImage.__table__.update().where(ProductImage.id==photo).values(position=place))
    audit(db,user,'product.photo_order',ident,photos=data.ids)
    return {'images':data.ids}


@router.delete('/admin/products/{ident}/images/{photo}')
def remove(ident:int,photo:int,user=Depends(admin),db=Depends(database)):
    get_or_404(db,Product,ident,True)
    if not db.execute(ProductImage.__table__.delete().where(ProductImage.id==photo,ProductImage.product_id==ident)).rowcount:raise HTTPException(404,'This photo was already removed.')
    audit(db,user,'product.photo_remove',ident,photo=photo)
    return {'images':images_of(db,[ident]).get(ident,[])}
