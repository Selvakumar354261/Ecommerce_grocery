"""Shared dependencies and response views for the route modules (imported with *)."""
import csv
import hashlib
from html import escape
import io
import json
import logging
import os
import secrets
import urllib.request
import uuid
from datetime import date as Date, datetime, time, timedelta, timezone
from decimal import Decimal
from fastapi import APIRouter, Depends, FastAPI, Header, HTTPException, Query, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import HTMLResponse, JSONResponse
from fastapi.responses import FileResponse
from pydantic import ValidationError
from sqlalchemy import case, delete, func, literal, literal_column, or_, select, text
from sqlalchemy.exc import IntegrityError, OperationalError
from sqlalchemy.orm import Session as DBSession
from .db import database
from ..models import *
from .schemas import *
from .security import access_for, create_session, current_user, hash_password, require, scope, token_hash, verify_password
from .services import audit, available, create_order, create_sale, customer_can_cancel, eligibility, get_or_404, idempotent, lines, lock_stock, money, reservation_hours, transition, stock_quantity
from ..importers.xlsx_import import product_rows
from ..catalogue.barcodes import code128_svg
from ..delivery.delivery_reporting import operations_detail, operations_report
from ..orders.order_payments import collection_order, collection_view, record_collection, settlement_quote
from ..catalogue.units import unit_catalogue, validate_variant, needs_quantity_entry
from ..catalogue.native_details import save_product_details, save_party_details, save_location, party_for, party_details, imported_item_for_product
from .services import resolve_pos_customer, pos_price
from ..customers.rewards import lock_rewards, return_values, adjust_return, customer_reward_details
from .pagination import PageQuery
Paging=Depends(PageQuery)
prefix='/api/v1'
logger=logging.getLogger('uvicorn.error')
UserDep=Depends(current_user)
DB=Depends(database)

def row(obj,exclude=()):
    return {c.name:(str(getattr(obj,c.name)) if isinstance(getattr(obj,c.name),Decimal) else getattr(obj,c.name)) for c in obj.__table__.columns if c.name not in exclude}

def user_view(user): return {**row(user,('password_hash',)),**access_for(user)}

def product_code(product): return f'PRD-{product.id:06d}'

def system_label(user_agent):
    ua=user_agent or ''
    os_name='Windows' if 'Windows' in ua else 'Android' if 'Android' in ua else 'iPhone / iOS' if 'iPhone' in ua or 'iPad' in ua else 'macOS' if 'Mac OS' in ua else 'Linux' if 'Linux' in ua else 'Unknown OS'
    browser='Microsoft Edge' if 'Edg/' in ua else 'Chrome' if 'Chrome/' in ua else 'Firefox' if 'Firefox/' in ua else 'Safari' if 'Safari/' in ua else 'Unknown browser'
    return f'{browser} · {os_name}'

def client_address(request):
    # The bundled proxy always overwrites X-Real-IP; the API port itself is not published.
    return request.headers.get('x-real-ip') or (request.client.host if request.client else 'unknown')

def order_view(db,o,user):
    b=db.get(Branch,o.branch_id)
    delivery_user=db.get(User,o.assigned_delivery_user_id) if o.assigned_delivery_user_id else None
    result={**row(o),'number':f'ORD-{o.id:06d}','branch_name':b.name,'branch_address':b.address,'branch_gstin':b.gstin,'customer_name':db.get(User,o.user_id).name,'assigned_delivery_name':delivery_user.name if delivery_user else None}
    if user.role!='customer': result.pop('pickup_code',None)
    else: result['can_cancel']=customer_can_cancel(o)
    result['delivery_fee_pending']=o.vehicle_priced and o.vehicle_type_id is None
    result['items']=[row(x) for x in db.scalars(select(OrderItem).where(OrderItem.order_id==o.id)).all()]
    events=db.scalars(select(OrderEvent).where(OrderEvent.order_id==o.id).order_by(OrderEvent.id)).all()
    result['events']=[row(x) for x in events]
    result['payment_collection']=collection_view(db,o)
    if user.role=='customer':
        result['assigned_delivery_name']=None
        for event in result['events']:
            event['tone']='success' if event['status'] in ('completed','payment_received') else 'error' if event['status'] in ('cancelled','rejected','delivery_failed') else 'neutral'
            if event['status']=='delivery_assigned':
                event['display_status']='dispatched'
                event['note']=''
            elif event['status']=='dispatched':
                event['display_status']='delivery_started'
                event['note']='Delivery person started the trip.'
        if result['payment_collection']:
            result['payment_collection']['collected_by']='Store / delivery team'
    last_actor=db.get(User,events[-1].actor_id) if events and events[-1].actor_id else None
    store_rejected=(o.status=='cancelled' and events and (events[-1].status=='rejected' or (last_actor and last_actor.role in ('admin','manager'))))
    result['display_status']='rejected' if store_rejected else o.status
    if user.role=='customer' and result['display_status']=='rejected': result['status']='rejected'
    return result

def sale_view(db,s):
    account=db.scalar(select(User).where(User.role=='customer',User.phone==s.customer_mobile))
    payments=[row(x) for x in db.scalars(select(SalePayment).where(SalePayment.sale_id==s.id).order_by(SalePayment.id)).all()]
    return {**row(s),'customer_name':account.name if account else s.customer_name,'number':f'POS-{s.id:06d}','branch_name':db.get(Branch,s.branch_id).name,'branch_gstin':db.get(Branch,s.branch_id).gstin,'payments':payments,'items':[row(x) for x in db.scalars(select(SaleItem).where(SaleItem.sale_id==s.id)).all()]}

def return_exchange_view(db,transaction):
    sale=db.get(Sale,transaction.sale_id)
    account=db.scalar(select(User).where(User.role=='customer',User.phone==sale.customer_mobile))
    return {**row(transaction),'reward_restored':str(sum((Decimal(x.get('reward_restored','0')) for x in transaction.returned_items),Decimal(0))),'number':f"{'EXC' if transaction.kind=='exchange' else 'RET'}-{transaction.id:06d}",'branch_gstin':db.get(Branch,sale.branch_id).gstin,'original_receipt':f'POS-{transaction.sale_id:06d}','customer_name':account.name if account else sale.customer_name,'branch_name':db.get(Branch,transaction.branch_id).name}
