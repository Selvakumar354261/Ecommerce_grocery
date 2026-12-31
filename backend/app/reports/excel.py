"""Writes an Excel workbook with several sheets, bold headings and money shown as money."""
import re
from datetime import date, datetime
from decimal import Decimal
from html import escape
from io import BytesIO
from zipfile import ZIP_DEFLATED, ZipFile

MAIN='http://schemas.openxmlformats.org/spreadsheetml/2006/main'
REL='http://schemas.openxmlformats.org/officeDocument/2006/relationships'
HEAD='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
MEDIA='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
# Cell styles, by position: plain, heading, money, date, date and time, percent.
STYLES=f'''{HEAD}<styleSheet xmlns="{MAIN}"><numFmts count="4"><numFmt numFmtId="164" formatCode="#,##0.00"/><numFmt numFmtId="165" formatCode="dd-mmm-yyyy"/><numFmt numFmtId="166" formatCode="dd-mmm-yyyy hh:mm"/><numFmt numFmtId="167" formatCode="0.0%"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF15803D"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="6"><xf xfId="0"/><xf fontId="1" fillId="2" applyFont="1" applyFill="1" xfId="0"/><xf numFmtId="164" applyNumberFormat="1" xfId="0"/><xf numFmtId="165" applyNumberFormat="1" xfId="0"/><xf numFmtId="166" applyNumberFormat="1" xfId="0"/><xf numFmtId="167" applyNumberFormat="1" xfId="0"/></cellXfs></styleSheet>'''


class Percent(float):
    """A share such as 0.25, shown as 25.0%."""


def column(index):
    name=''
    while index>=0:index,rest=divmod(index,26);name=chr(65+rest)+name;index-=1
    return name

def cell(ref,value,heading=False):
    if value is None or value=='':return ''
    if heading:return f'<c r="{ref}" s="1" t="inlineStr"><is><t>{escape(str(value))}</t></is></c>'
    if isinstance(value,Percent):return f'<c r="{ref}" s="5"><v>{float(value)}</v></c>'
    if isinstance(value,Decimal):return f'<c r="{ref}" s="2"><v>{value}</v></c>'
    if isinstance(value,(int,float)):return f'<c r="{ref}"><v>{value}</v></c>'
    if isinstance(value,datetime):
        gap=value-datetime(1899,12,30);return f'<c r="{ref}" s="4"><v>{gap.days+gap.seconds/86400:.6f}</v></c>'
    if isinstance(value,date):return f'<c r="{ref}" s="3"><v>{(value-date(1899,12,30)).days}</v></c>'
    clean=re.sub(r'[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]',' ',str(value))
    return f'<c r="{ref}" t="inlineStr"><is><t xml:space="preserve">{escape(clean)}</t></is></c>'

def sheet(headers,records):
    rows=[headers,*records]
    widths=[min(46,max(11,3+max((17 if isinstance(r[i],datetime) else len(str(r[i] if r[i] is not None else '')) for r in rows[:400]),default=0))) for i in range(len(headers))]
    body=''.join(f'<row r="{n}">'+''.join(cell(f'{column(i)}{n}',v,n==1) for i,v in enumerate(r))+'</row>' for n,r in enumerate(rows,1))
    return (f'{HEAD}<worksheet xmlns="{MAIN}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" state="frozen"/></sheetView></sheetViews><cols>'
        +''.join(f'<col min="{i}" max="{i}" width="{w}" customWidth="1"/>' for i,w in enumerate(widths,1))
        +f'</cols><sheetData>{body}</sheetData><autoFilter ref="A1:{column(len(headers)-1)}{len(rows)}"/></worksheet>')

def workbook(sheets):
    """`sheets` is a list of (name, headers, rows). Decimal values become money, dates become real dates."""
    output=BytesIO();count=range(1,len(sheets)+1)
    with ZipFile(output,'w',ZIP_DEFLATED) as z:
        z.writestr('[Content_Types].xml',f'{HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="{MEDIA}.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
            +''.join(f'<Override PartName="/xl/worksheets/sheet{i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' for i in count)+'</Types>')
        z.writestr('_rels/.rels',f'{HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="{REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>')
        z.writestr('xl/workbook.xml',f'{HEAD}<workbook xmlns="{MAIN}" xmlns:r="{REL}"><sheets>'+''.join(f'<sheet name="{escape(sheets[i-1][0])}" sheetId="{i}" r:id="rId{i}"/>' for i in count)+'</sheets></workbook>')
        z.writestr('xl/_rels/workbook.xml.rels',f'{HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+''.join(f'<Relationship Id="rId{i}" Type="{REL}/worksheet" Target="worksheets/sheet{i}.xml"/>' for i in count)+f'<Relationship Id="rId{len(sheets)+1}" Type="{REL}/styles" Target="styles.xml"/></Relationships>')
        z.writestr('xl/styles.xml',STYLES)
        for i,(_,headers,records) in enumerate(sheets,1):z.writestr(f'xl/worksheets/sheet{i}.xml',sheet(headers,records))
    return output.getvalue()
