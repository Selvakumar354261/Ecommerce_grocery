"""Product administration and bulk import."""
from ..core.common import *
from .cost_prices import set_cost
from .product_images import images_of

router=APIRouter()

@router.get(prefix+'/admin/product-categories')
def product_categories(user:User=UserDep,db:DBSession=DB):
    require(user,('admin',))
    return list(db.scalars(select(Product.category).distinct().order_by(Product.category)).all())

def filtered_products(category,search):
    query=select(Product)
    if category is not None:query=query.where(Product.category==category)
    if search.strip():query=query.where(Product.name.icontains(search.strip(),autoescape=True))
    return query.order_by(Product.name,Product.id)

@router.get(prefix+'/admin/products')
def admin_products(user:User=UserDep,db:DBSession=DB,category:str|None=Query(default=None,max_length=80),search:str=Query(default='',max_length=180),photos:str=Query(default='',pattern='^(missing)?$'),paging:PageQuery=Paging):
    require(user,('admin',))
    query=filtered_products(category,search)
    if photos:query=query.where(Product.active==True,Product.id.not_in(select(ProductImage.product_id)))
    products=db.scalars(paging.query(db,query)).all();images=images_of(db,[p.id for p in products])
    variants=db.scalars(select(Variant).where(Variant.product_id.in_([p.id for p in products])).order_by(Variant.id)).all() if products else []
    by_product={}
    for variant in variants:by_product.setdefault(variant.product_id,[]).append({**row(variant),'available_somewhere':0})
    return paging.result([{**row(p),'code':product_code(p),'images':images.get(p.id,[]),'variants':by_product.get(p.id,[])} for p in products])

@router.get(prefix+'/admin/product-groups')
def admin_product_groups(user:User=UserDep,db:DBSession=DB):
    require(user,('admin',))
    counts=db.execute(select(Product.category,func.count(Product.id)).group_by(Product.category).order_by(Product.category)).all()
    return [{'name':name,'product_count':count} for name,count in counts]

@router.post(prefix+'/admin/products')
def product_create(data:ProductIn,user:User=UserDep,db:DBSession=DB):
    require(user,('admin',))
    for entry in data.variants:
        if entry.wholesale_price is None:raise HTTPException(422,'Enter both retail and wholesale selling prices for every selling option.')
        validate_variant(db,entry)
    require(user,('admin',));p=Product(**data.model_dump(exclude={'variants'}));db.add(p);db.flush()
    for variant in data.variants:
        values=variant.model_dump(exclude={'details','retail_price_slabs','wholesale_price_slabs'})
        values.update({field:variant.model_dump(mode='json')[field] for field in ('retail_price_slabs','wholesale_price_slabs')})
        v=Variant(product_id=p.id,**values);db.add(v);db.flush()
        save_product_details(db,user,p,v,variant.details)
        for b in db.scalars(select(Branch)).all():db.add(Stock(branch_id=b.id,variant_id=v.id,on_hand=0,reserved=0,damaged=0))
    audit(db,user,'product.create',p.id)
    return {'id':p.id,'code':product_code(p)}

@router.put(prefix+'/admin/products/{ident}')
def product_update(ident:int,data:ProductUpdateIn,user:User=UserDep,db:DBSession=DB):
    require(user,('admin',))
    product=get_or_404(db,Product,ident,True)
    existing={v.id:v for v in db.scalars(select(Variant).where(Variant.product_id==ident).with_for_update()).all()}
    imported_setup=imported_item_for_product(db,ident) if not existing else None
    ids=[v.id for v in data.variants if v.id is not None]
    if len(ids)!=len(set(ids)) or set(ids)!=set(existing):
        raise HTTPException(422,'Include every existing selling option exactly once. Options cannot be deleted or moved between products.')
    skus=[v.sku for v in data.variants]
    if len(skus)!=len(set(skus)):
        raise HTTPException(422,'Each selling option needs a unique SKU / barcode.')
    for entry in data.variants:
        validate_variant(db,entry)
        if entry.id:
            for field in ('retail_price_slabs','wholesale_price_slabs'):
                if field in entry.model_fields_set:continue
                for slab in getattr(existing[entry.id],field) or []:
                    quantity=Decimal(str(slab['from_qty']))
                    from .units import validate_quantity
                    validate_quantity(db,entry.unit,quantity)
                    if quantity<entry.min_qty or quantity>entry.max_qty or (quantity-entry.min_qty)%entry.step!=0:
                        raise HTTPException(422,'Existing price slabs conflict with the new quantity limits. Update the price slabs too.')
        if entry.id is None and entry.wholesale_price is None:raise HTTPException(422,'Enter both retail and wholesale selling prices for each new selling option.')
        duplicate=db.scalar(select(Variant.id).where(Variant.sku==entry.sku,Variant.id!=entry.id) if entry.id else select(Variant.id).where(Variant.sku==entry.sku))
        if duplicate:
            raise HTTPException(422,'This SKU / barcode is already used by another selling option.')
        if entry.id and existing[entry.id].unit!=entry.unit:
            used=any(db.scalar(select(model.id).where(model.variant_id==entry.id).limit(1)) for model in (Movement,SaleItem,OrderItem))
            stock=db.scalar(select(Stock.id).where(Stock.variant_id==entry.id,or_(Stock.on_hand!=0,Stock.reserved!=0,Stock.damaged!=0)).limit(1))
            if used or stock:
                raise HTTPException(422,'The unit cannot change after stock or transaction activity. Add a new selling option instead.')
    for key,value in data.model_dump(exclude={'variants'}).items():setattr(product,key,value)
    for entry in data.variants:
        values=entry.model_dump(exclude={'id','cost_price','details','retail_price_slabs','wholesale_price_slabs'})
        for field in ('retail_price_slabs','wholesale_price_slabs'):
            if not entry.id or field in entry.model_fields_set:values[field]=entry.model_dump(mode='json')[field]
        if entry.id:
            if 'wholesale_price' not in entry.model_fields_set:values.pop('wholesale_price',None)
            for key,value in values.items():setattr(existing[entry.id],key,value)
            if 'cost_price' in entry.model_fields_set:set_cost(db,user,existing[entry.id],entry.cost_price,'product')
            save_product_details(db,user,product,existing[entry.id],entry.details)
        else:
            variant=Variant(product_id=ident,cost_price=entry.cost_price,**values);db.add(variant);db.flush()
            if imported_setup is not None and imported_setup.variant_id is None:
                imported_setup.variant_id=variant.id;db.flush()
            save_product_details(db,user,product,variant,entry.details)
            for branch in db.scalars(select(Branch)).all():
                db.add(Stock(branch_id=branch.id,variant_id=variant.id,on_hand=0,reserved=0,damaged=0))
    if imported_setup is not None and imported_setup.source_attributes.get('review_required'):
        product.active=True
        imported_setup.source_attributes={**imported_setup.source_attributes,'review_required':False}
        audit(db,user,'product.imported_setup_completed',product.id)
    audit(db,user,'product.update',product.id)
    return {'id':product.id,'code':product_code(product)}

@router.get(prefix+'/admin/products/export')
def product_export(user:User=UserDep,db:DBSession=DB,category:str|None=Query(default=None,max_length=80),search:str=Query(default='',max_length=180)):
    require(user,('admin',))
    from .product_import import export_products
    day=now().astimezone(timezone(timedelta(hours=5,minutes=30))).date()
    return Response(export_products(db,db.scalars(filtered_products(category,search)).all()),media_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',headers={'Content-Disposition':f'attachment; filename="CHINNU_Products_{day}.xlsx"','Cache-Control':'no-store'})

@router.get(prefix+'/admin/products/import-template')
def product_import_template(user:User=UserDep,db:DBSession=DB):
    require(user,('admin',))
    from .product_import import import_template
    return Response(import_template(db),media_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',headers={'Content-Disposition':'attachment; filename="CHINNU_Product_Import_Template.xlsx"'})

@router.post(prefix+'/admin/products/bulk-import')
async def product_bulk_import(request:Request,user:User=UserDep,db:DBSession=DB):
    require(user,('admin',))
    from .product_import import parse_details
    from xml.etree.ElementTree import ParseError
    payload=bytearray()
    async for chunk in request.stream():
        payload.extend(chunk)
        if len(payload)>5_000_000:raise HTTPException(422,'The Excel file must be 5 MB or smaller.')
    try:rows=product_rows(payload)
    except (ValueError,KeyError,IndexError,ParseError) as error:raise HTTPException(422,str(error)+' Download the latest product template.')
    grouped={};seen_skus=set();errors=[]
    existing_skus=set(db.scalars(select(Variant.sku)).all())
    existing_names={x.lower() for x in db.scalars(select(Product.name)).all()}
    for number,row in enumerate(rows,start=2):
        name=row['product_name'].strip();sku=row['sku'].strip()
        if not name:errors.append(f'Row {number}: product_name is required.');continue
        if not sku:errors.append(f'Row {number}: sku is required.');continue
        sku_key=sku.lower()
        if sku_key in seen_skus or any(x.lower()==sku_key for x in existing_skus):errors.append(f'Row {number}: SKU {sku} is already used.');continue
        seen_skus.add(sku_key)
        key=name.lower();entry=grouped.setdefault(key,{'first_row':number,'name':name,'category':row['category'].strip(),'description':row['description'].strip(),'tone':row['tone'].strip().lower(),'variants':[]})
        if any(entry[field]!=(row[field].strip().lower() if field=='tone' else row[field].strip()) for field in ('category','description','tone')):
            errors.append(f'Row {number}: repeated product details must match row {entry["first_row"]}.');continue
        try:
            details=parse_details(row)
            slabs={field:json.loads(row.get(field,'') or '[]') for field in ('retail_price_slabs','wholesale_price_slabs')}
        except ValueError as error:errors.append(f'Row {number}: {error}');continue
        entry['variants'].append({'sku':sku,'label':row['option_label'].strip(),'unit':row['unit'].strip(),'price':row['retail_price'],'wholesale_price':row['wholesale_price'],'cost_price':row['cost_price'] or None,'min_qty':row['min_qty'],'step':row['step'],'max_qty':row['max_qty'],'details':details,**slabs})
    for entry in grouped.values():
        if entry['name'].lower() in existing_names:errors.append(f'Row {entry["first_row"]}: product {entry["name"]} already exists.')
        try:entry['validated']=ProductIn.model_validate({k:v for k,v in entry.items() if k in ('name','category','description','tone','variants')})
        except ValidationError as error:
            message='; '.join('.'.join(str(p) for p in issue['loc'])+': '+issue['msg'] for issue in error.errors())
            errors.append(f'Row {entry["first_row"]}: {message}')
        if 'validated' in entry:
            for variant in entry['validated'].variants:
                try:validate_variant(db,variant)
                except HTTPException as error:errors.append(f'Row {entry["first_row"]}: {error.detail}')
    if errors:raise HTTPException(422,'Import failed. '+' '.join(errors[:20])+(' More errors were omitted.' if len(errors)>20 else ''))
    created_variants=0
    for entry in grouped.values():
        data=entry['validated'];product=Product(**data.model_dump(exclude={'variants'}));db.add(product);db.flush()
        for item in data.variants:
            values=item.model_dump(exclude={'details','retail_price_slabs','wholesale_price_slabs'})
            values.update({field:item.model_dump(mode='json')[field] for field in ('retail_price_slabs','wholesale_price_slabs')})
            variant=Variant(product_id=product.id,**values);db.add(variant);db.flush();created_variants+=1
            save_product_details(db,user,product,variant,item.details)
            for branch in db.scalars(select(Branch)).all():db.add(Stock(branch_id=branch.id,variant_id=variant.id,on_hand=0,reserved=0,damaged=0))
    audit(db,user,'product.bulk_import','products',products=len(grouped),variants=created_variants)
    return {'products_created':len(grouped),'variants_created':created_variants}

@router.patch(prefix+'/admin/variants/{ident}/price')
def price_change(ident:int,data:PriceIn,user:User=UserDep,db:DBSession=DB):
    require(user,('admin',));v=get_or_404(db,Variant,ident,True)
    audit(db,user,'price.change',ident,before=str(v.price),after=str(data.price));v.price=data.price
    if data.wholesale_price is not None:
        audit(db,user,'wholesale_price.change',ident,before=str(v.wholesale_price) if v.wholesale_price is not None else None,after=str(data.wholesale_price));v.wholesale_price=data.wholesale_price
    if 'cost_price' in data.model_fields_set:set_cost(db,user,v,data.cost_price,'prices')
    return {'ok':True}

@router.post(prefix+'/admin/products/{ident}/archive')
def archive(ident:int,user:User=UserDep,db:DBSession=DB):
    require(user,('admin',));p=get_or_404(db,Product,ident);p.active=False;audit(db,user,'product.archive',ident)
    return {'ok':True}
