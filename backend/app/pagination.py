from fastapi import Query
from sqlalchemy import func,select

class PageQuery:
    """Opt-in envelopes keep existing mobile/selector array APIs compatible."""
    def __init__(self,page:int|None=Query(default=None,ge=1),page_size:int=Query(default=25,ge=1,le=100)):
        self.page=page;self.page_size=page_size;self.total=0

    def query(self,db,statement,legacy_limit=None):
        if self.page is None:return statement.limit(legacy_limit) if legacy_limit else statement
        self.total=db.scalar(select(func.count()).select_from(statement.order_by(None).subquery()))
        return statement.offset((self.page-1)*self.page_size).limit(self.page_size)

    def result(self,items,**extra):
        if self.page is None:return items
        return {'items':items,'page':self.page,'page_size':self.page_size,'total':self.total,'pages':max(1,(self.total+self.page_size-1)//self.page_size),**extra}
