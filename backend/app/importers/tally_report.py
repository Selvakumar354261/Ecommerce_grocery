"""Read-only Tally master migration assessment. Never writes database records."""
import argparse
from collections import Counter, defaultdict
from decimal import Decimal, InvalidOperation
import hashlib
import io
import json
import re
import xml.etree.ElementTree as ET


class SafeTallyReader(io.TextIOBase):
    """Filter XML-illegal Tally control tokens without modifying the source file."""
    def __init__(self, source):
        self.source=source;self.buffer='';self.raw_controls=0;self.control_entities=0

    def read(self,size=-1):
        while size<0 or len(self.buffer)<size:
            line=self.source.readline()
            if not line:break
            if '<!DOCTYPE' in line.upper() or '<!ENTITY' in line.upper():raise ValueError('DTD/entity declarations are not permitted.')
            def raw(match):
                self.raw_controls+=1
                return '\\u%04x'%ord(match.group())
            line=re.sub(r'[\x00-\x08\x0b\x0c\x0e-\x1f]',raw,line)
            def entity(match):
                value=int(match.group(1)[1:],16) if match.group(1).lower().startswith('x') else int(match.group(1))
                if value<32 and value not in (9,10,13):
                    self.control_entities+=1;return '\\u%04x'%value
                return match.group()
            self.buffer+=re.sub(r'&#(x[0-9a-fA-F]+|[0-9]+);',entity,line)
        if size<0:result,self.buffer=self.buffer,''
        else:result,self.buffer=self.buffer[:size],self.buffer[size:]
        return result


def text(node,tag):return (node.findtext(tag) or '').strip()


def amount(value):
    match=re.search(r'[-+]?\d[\d,]*(?:\.\d+)?',value)
    try:return Decimal(match.group().replace(',','')) if match else None
    except InvalidOperation:return None


def phone(value):
    value=re.sub(r'\D','',value)
    if len(value)==12 and value.startswith('91'):value=value[2:]
    elif len(value)==11 and value.startswith('0'):value=value[1:]
    return value if re.fullmatch(r'[6-9][0-9]{9}',value) else None


def inspect(source):
    reader=SafeTallyReader(source)
    records={};counts=Counter();different_duplicates=Counter();company='';period={};stack=[];message_depth=None
    for event,node in ET.iterparse(reader,events=('start','end')):
        if event=='start':
            stack.append(node)
            if node.tag=='TALLYMESSAGE':message_depth=len(stack)
            continue
        if node.tag=='SVCURRENTCOMPANY':company=(node.text or '').strip()
        if node.tag in ('SVFROMDATE','SVTODATE','BOOKSFROM','STARTINGFROM','FINANCIALYEARFROM') and node.text:period[node.tag]=node.text.strip()
        if message_depth is not None and len(stack)==message_depth+1:
            kind=node.tag;counts[kind]+=1
            guid=text(node,'GUID');name=node.get('NAME') or text(node,'NAME')
            raw=ET.tostring(node,encoding='unicode')
            key=(kind,guid or name or hashlib.sha256(raw.encode()).hexdigest())
            altered=int(text(node,'ALTERID') or '0')
            old=records.get(key)
            if old and old[2]!=raw:different_duplicates[kind]+=1
            if old is None or (altered,len(raw))>(old[0],len(old[2])):
                records[key]=(altered,ET.fromstring(raw),raw)
            if len(stack)>1:stack[-2].remove(node)
        if node.tag=='TALLYMESSAGE':
            message_depth=None
            if len(stack)>1:stack[-2].remove(node)
        stack.pop()
    by_type=defaultdict(list)
    for (kind,_),(_,node,_) in records.items():by_type[kind].append(node)
    groups={n.get('NAME'):text(n,'PARENT') for n in by_type['GROUP']}
    def category(parent):
        seen=set()
        while parent and parent not in seen:
            if parent in ('Sundry Debtors','Sundry Creditors'):return parent
            seen.add(parent);parent=groups.get(parent)
        return 'Other accounts'
    parties=Counter();mobiles=Counter();stock=Counter();ledger=Counter();price_fields=Counter();units=Counter()
    price_levels=Counter();price_level_entries=Counter();price_dates=[]
    names={kind:max((len(n.get('NAME') or '') for n in nodes),default=0) for kind,nodes in by_type.items()}
    for n in by_type['LEDGER']:
        kind=category(text(n,'PARENT'));parties[kind]+=1
        contact=phone(text(n,'LEDGERMOBILE')) or phone(text(n,'LEDGERPHONE'))
        if kind=='Sundry Debtors':
            if contact:mobiles[contact]+=1;ledger['customers_with_normalizable_mobile']+=1
            else:ledger['customers_without_unambiguous_mobile']+=1
        if text(n,'OPENINGBALANCE'):ledger['opening_balance_present']+=1
        if kind=='Sundry Debtors' and len(n.get('NAME') or '')>100:ledger['customer_names_over_current_limit']+=1
    for n in by_type['STOCKITEM']:
        units[text(n,'BASEUNITS')]+=1
        item_levels=set()
        for price_list in n.findall('FULLPRICELIST.LIST'):
            level=text(price_list,'PRICELEVEL') or '(unspecified)'
            positive=[amount(text(row,'RATE')) for row in price_list.findall('PRICELEVELLIST.LIST')]
            if any(rate is not None and rate>0 for rate in positive):
                item_levels.add(level);price_level_entries[level]+=1
                if text(price_list,'DATE'):price_dates.append(text(price_list,'DATE'))
        for level in item_levels:price_levels[level]+=1
        stock['items_with_positive_price_level_rate' if item_levels else 'items_without_positive_price_level_rate']+=1
        rates=[]
        for parent in n.iter():
            if parent.tag=='STANDARDPRICELIST.LIST':
                rate=amount(text(parent,'RATE'))
                if rate is not None and rate>0:rates.append(rate)
            if 'PRICE' in parent.tag and (parent.text or '').strip():price_fields[parent.tag]+=1
        stock['items_with_positive_standard_selling_rate' if rates else 'items_without_positive_standard_selling_rate']+=1
        if text(n,'OPENINGBALANCE'):
            stock['opening_quantity_present']+=1
            raw=text(n,'OPENINGBALANCE');base=amount(raw)
            if base is not None and base<0:stock['negative_base_opening_quantities']+=1
            if '=' in raw:
                stock['dual_unit_opening_quantities']+=1
                other=amount(raw.split('=',1)[1]);conversion=amount(text(n,'CONVERSION'));denominator=amount(text(n,'DENOMINATOR'))
                if base is not None and other is not None and conversion is not None and denominator:
                    if abs(base*conversion/denominator-other)>Decimal('.001'):stock['inconsistent_dual_unit_opening_quantities']+=1
        value=amount(text(n,'OPENINGVALUE'))
        if value is not None and value<0:stock['negative_opening_values']+=1
        if len(n.get('NAME') or '')>180:stock['product_names_over_current_limit']+=1
    return {'company':company,'explicit_period_fields':period,'raw_record_counts':dict(counts),
        'distinct_record_counts':{kind:len(nodes) for kind,nodes in by_type.items()},
        'different_repeated_definitions':dict(different_duplicates),
        'ledger_classification':dict(parties),'ledger_checks':dict(ledger),
        'duplicate_customer_mobile_groups':sum(v>1 for v in mobiles.values()),
        'stock_checks':dict(stock),'stock_units':dict(units),'nonempty_price_field_counts':dict(price_fields),
        'items_by_positive_price_level':dict(price_levels),'positive_price_level_entries':dict(price_level_entries),
        'price_level_date_range':{'earliest':min(price_dates),'latest':max(price_dates)} if price_dates else None,
        'maximum_name_lengths':names,'raw_control_tokens':reader.raw_controls,'encoded_control_tokens':reader.control_entities}


def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('path');args=parser.parse_args()
    with open(args.path,encoding='utf-8-sig') as source:result=inspect(source)
    print(json.dumps(result,indent=2))


if __name__=='__main__':main()
