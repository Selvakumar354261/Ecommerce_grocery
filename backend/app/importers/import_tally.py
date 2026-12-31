"""Transactional fresh Tally import. Dry run by default; explicit replacement required."""
import argparse
import base64
from collections import Counter, defaultdict
from datetime import date
from decimal import Decimal, ROUND_HALF_UP
import gzip
import hashlib
import json
from pathlib import Path
import xml.etree.ElementTree as ET

from sqlalchemy import delete, select, text as sql
from ..core.db import Base, SessionLocal
from .. import models as a
from ..models import master_models as m
from .tally_report import SafeTallyReader, amount, phone, text


def parse(stream):
    records=[]; stack=[]; depth=None; company=''
    for event,node in ET.iterparse(SafeTallyReader(stream),events=('start','end')):
        if event=='start':
            stack.append(node)
            if node.tag=='TALLYMESSAGE':depth=len(stack)
            continue
        if node.tag=='SVCURRENTCOMPANY':company=(node.text or '').strip()
        if depth is not None and len(stack)==depth+1:
            records.append((node.tag,text(node,'GUID'),node.get('NAME') or '',ET.tostring(node,encoding='unicode')))
            stack[-2].remove(node)
        if node.tag=='TALLYMESSAGE':
            depth=None
            if len(stack)>1:stack[-2].remove(node)
        stack.pop()
    if not records or not company:raise ValueError('No Tally company/master definitions found.')
    selected={}
    for kind,guid,name,raw in records:
        node=ET.fromstring(raw);key=(kind,guid or name or hashlib.sha256(raw.encode()).hexdigest())
        old=selected.get(key)
        if old is None or (int(text(node,'ALTERID') or 0),len(raw))>(int(text(old,'ALTERID') or 0),len(ET.tostring(old))):selected[key]=node
    groups=defaultdict(list)
    for (kind,_),node in selected.items():groups[kind].append(node)
    return company,records,groups


def source(node):
    raw=ET.tostring(node,encoding='unicode')
    return dict(source_guid=text(node,'GUID') or hashlib.sha256(raw.encode()).hexdigest(),
        source_alter_id=int(text(node,'ALTERID') or 0),source_attributes={'tally_xml':raw})


def retail_price(node,as_of):
    candidates=[]
    for entry in node.findall('FULLPRICELIST.LIST'):
        if text(entry,'PRICELEVEL')!='Retail Customer':continue
        dated=text(entry,'DATE')
        if len(dated)!=8 or dated>as_of.strftime('%Y%m%d'):continue
        rows=entry.findall('PRICELEVELLIST.LIST')
        # Multiple quantity tiers cannot be reduced to a single selling price safely.
        if len(rows)!=1:continue
        raw=text(rows[0],'RATE');rate=amount(raw)
        unit=raw.rsplit('/',1)[1].strip() if '/' in raw else ''
        if rate and rate>0 and unit==text(node,'BASEUNITS'):
            candidates.append((dated,rate))
    if not candidates:return None
    latest=max(d for d,_ in candidates)
    values={v for d,v in candidates if d==latest}
    if len(values)!=1:return None
    return values.pop().quantize(Decimal('.01'),rounding=ROUND_HALF_UP)


def fresh_import(db,company,records,groups,file_hash,original,as_of):
    db.execute(sql('SELECT pg_advisory_xact_lock(250025)'))
    admins=db.scalars(select(a.User).where(a.User.role=='admin')).all()
    if not admins:raise ValueError('An administrator login must exist before replacement.')
    admin_ids=[u.id for u in admins]
    for user in admins:user.branch_id=None
    db.flush()
    # Lock all application tables against concurrent writes before replacing data.
    tables=list(Base.metadata.sorted_tables)
    db.execute(sql('LOCK TABLE '+','.join('"'+t.name+'"' for t in tables)+' IN ACCESS EXCLUSIVE MODE'))
    for table in reversed(tables):
        if table.name=='users':db.execute(delete(table).where(table.c.id.not_in(admin_ids)))
        else:db.execute(delete(table))
    db.expire_all()
    db.add(m.TallySourceRecord(source_file_hash=file_hash,ordinal=0,kind='SOURCE_FILE_GZIP_BASE64',name='Master.xml',xml=base64.b64encode(gzip.compress(original)).decode('ascii')))
    for start in range(0,len(records),100):
        db.execute(m.TallySourceRecord.__table__.insert(),[dict(source_file_hash=file_hash,ordinal=i+1,kind=k,source_guid=g or None,name=n or None,xml=r) for i,(k,g,n,r) in enumerate(records[start:start+100],start)])
    own=m.MasterCompany(source_key='CHINNU-NATIVE',name=company);db.add(own);db.flush();cid=own.id
    result=Counter(source_definitions=len(records),administrator_accounts_retained=len(admin_ids))
    def add(cls,node,**values):
        row=cls(company_id=cid,**source(node),**values);db.add(row);db.flush();return row
    units={}
    for node in groups['UNIT']:
        symbol=node.get('NAME');precision=int(text(node,'DECIMALPLACES') or 0)
        units[symbol]=add(m.MasterUnit,node,symbol=symbol,formal_name=text(node,'ORIGINALNAME') or None,decimal_places=max(precision,3 if symbol=='kg' else 0))
    def hierarchy(kind,cls):
        mapping={node.get('NAME'):add(cls,node,name=node.get('NAME')) for node in groups[kind]}
        for node in groups[kind]:
            parent=mapping.get(text(node,'PARENT'));row=mapping[node.get('NAME')]
            if parent and parent.id!=row.id:row.parent_id=parent.id
        db.flush();return mapping
    stockgroups=hierarchy('STOCKGROUP',m.MasterStockGroup)
    ledgergroups=hierarchy('GROUP',m.MasterLedgerGroup)
    locations=hierarchy('GODOWN',m.MasterLocation)
    parents={n.get('NAME'):text(n,'PARENT') for n in groups['GROUP']}
    def party_type(node):
        parent=text(node,'PARENT');seen=set()
        while parent and parent not in seen:
            if parent in ('Sundry Debtors','Sundry Creditors'):return parent
            seen.add(parent);parent=parents.get(parent)
        return ''
    contacts=Counter((phone(text(n,'LEDGERMOBILE')) or phone(text(n,'LEDGERPHONE'))) for n in groups['LEDGER'] if party_type(n)=='Sundry Debtors')
    for node in groups['LEDGER']:
        name=node.get('NAME');kind=party_type(node);contact=phone(text(node,'LEDGERMOBILE')) or phone(text(node,'LEDGERPHONE'))
        address='\n'.join((x.text or '').strip() for x in node.findall('.//ADDRESS'))
        group=ledgergroups.get(text(node,'PARENT'))
        values=dict(name=name,group_id=group.id if group else None,address=address or None,
            phone=text(node,'LEDGERPHONE') or None,mobile=text(node,'LEDGERMOBILE') or None,
            email=text(node,'EMAIL') or None,gstin=text(node,'PARTYGSTIN') or None,
            gst_registration_type=text(node,'GSTREGISTRATIONTYPE') or None,bill_wise=text(node,'ISBILLWISEON')=='Yes')
        if kind=='Sundry Debtors' and contact and contacts[contact]==1:
            customer=a.POSCustomer(name=name.upper(),mobile=contact,public_code='CUS-'+hashlib.sha256((file_hash+text(node,'GUID')).encode()).hexdigest()[:12].upper())
            db.add(customer);db.flush();values['customer_id']=customer.id;result['operational_customers']+=1
        elif kind=='Sundry Debtors':result['customers_requiring_contact_review']+=1
        if kind=='Sundry Creditors':
            supplier=a.Supplier(name=name,phone=contact or '',address=address if len(address)<=500 else '')
            db.add(supplier);db.flush();values['supplier_id']=supplier.id;result['suppliers']+=1
        ledger=add(m.MasterLedger,node,**values);result['ledgers']+=1
        opening=amount(text(node,'OPENINGBALANCE'));dated=text(node,'STARTINGFROM')
        if opening is not None and len(dated)==8:
            db.add(m.MasterOpeningBalance(ledger_id=ledger.id,as_of=date(int(dated[:4]),int(dated[4:6]),int(dated[6:])),amount=opening,source_value=text(node,'OPENINGBALANCE')))
    for node in groups['STOCKITEM']:
        base=units.get(text(node,'BASEUNITS'));alternate=units.get(text(node,'ADDITIONALUNITS'));group=stockgroups.get(text(node,'PARENT'))
        price=retail_price(node,as_of);valid=base is not None and base.decimal_places<=3 and len(base.symbol)<=20 and price is not None and Decimal('0')<price<Decimal('10000000000')
        product=a.Product(name=node.get('NAME'),category=group.name if group else 'Uncategorised',description='',active=valid)
        db.add(product);db.flush();variant=None
        if valid:
            step=Decimal(1).scaleb(-base.decimal_places)
            variant=a.Variant(product_id=product.id,sku='TALLY-'+hashlib.sha256(text(node,'GUID').encode()).hexdigest()[:24].upper(),label=base.symbol,unit=base.symbol,price=price,min_qty=step,step=step,max_qty=100,active=True)
            db.add(variant);db.flush();result['priced_product_variants']+=1
        else:result['products_requiring_price_or_unit_review']+=1
        conversion=amount(text(node,'CONVERSION'));denominator=amount(text(node,'DENOMINATOR'))
        convertible=base and alternate and base.id!=alternate.id and conversion and conversion>0 and denominator and denominator>0
        aliases=list(dict.fromkeys((x.text or '').strip() for x in node.findall('.//LANGUAGENAME.LIST/NAME.LIST/NAME') if (x.text or '').strip()!=node.get('NAME')))
        item=add(m.MasterStockItem,node,name=node.get('NAME'),aliases=aliases,group_id=group.id if group else None,base_unit_id=base.id if base else None,
            alternate_unit_id=alternate.id if convertible else None,conversion_numerator=conversion if convertible else None,conversion_denominator=denominator if convertible else None,
            variant_id=variant.id if variant else None,batch_enabled=text(node,'ISBATCHWISEON')=='Yes',perishable=text(node,'ISPERISHABLEON')=='Yes')
        item.source_attributes={**item.source_attributes,'product_id':product.id,'review_required':not valid};result['products']+=1
        # No assumed accounting cutoff or branch coordinates: original opening fields
        # remain in source_attributes, never silently posted as today's live stock.
        for tax in node.findall('GSTDETAILS.LIST'):
            dated=text(tax,'APPLICABLEFROM')
            if len(dated)==8:
                db.add(m.MasterTaxDetail(stock_item_id=item.id,effective_from=date(int(dated[:4]),int(dated[4:6]),int(dated[6:])),hsn_code=text(tax,'HSNCODE') or None,taxability=text(tax,'TAXABILITY') or None,source_attributes={'tally_xml':ET.tostring(tax,encoding='unicode')}))
    for node in groups['VOUCHERTYPE']:add(m.MasterVoucherType,node,name=node.get('NAME'),parent_name=text(node,'PARENT') or None)
    result['units']=len(units);result['stock_groups']=len(stockgroups);result['ledger_groups']=len(ledgergroups);result['locations_without_branch_coordinates']=len(locations)
    a_record=a.Audit(actor_id=admin_ids[0],action='tally.fresh_import',reference=file_hash,details=dict(result))
    db.add(a_record);db.flush()
    return dict(result)


def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('path');parser.add_argument('--replace-all',action='store_true');parser.add_argument('--as-of',type=date.fromisoformat,required=True)
    args=parser.parse_args();path=Path(args.path);original=path.read_bytes();digest=hashlib.sha256(original).hexdigest()
    with path.open(encoding='utf-8-sig') as stream:company,records,groups=parse(stream)
    if not args.replace_all:
        print(json.dumps({'dry_run':True,'source_hash':digest,'definitions':len(records),'distinct':{k:len(v) for k,v in groups.items()}}));return
    with SessionLocal.begin() as db:result=fresh_import(db,company,records,groups,digest,original,args.as_of)
    print(json.dumps({'committed':True,'source_hash':digest,**result}))


if __name__=='__main__':main()
