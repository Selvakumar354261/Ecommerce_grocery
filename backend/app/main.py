"""Application setup: middleware, error handling and router registration."""
from .common import *
from .master_admin import router as master_admin_router
from .native_details import router as native_details_router
from .expenses import router as expenses_router
from .unit_routes import router as unit_router
from .offers import public as public_offers_router, router as offers_router
from .vehicles import router as vehicles_router
from .festivals import router as festivals_router
from .commissions import router as commissions_router
from .rewards import router as rewards_router
from .stock_import import router as stock_import_router
from .cost_prices import router as cost_prices_router
from .purchase_invoices import router as purchase_invoices_router
from . import auth_routes, shop_routes, orders_routes, delivery_routes, inventory_routes, sales_routes, purchasing_routes, products_routes, people_routes, customers_routes, reports_routes, shifts_routes

app=FastAPI(title='CHINNU Commerce API',version='1.0.0',docs_url='/api/docs',openapi_url='/api/openapi.json',redoc_url=None)
app.include_router(master_admin_router)
app.include_router(native_details_router)
app.include_router(offers_router)
app.include_router(expenses_router)
app.include_router(unit_router)
app.include_router(public_offers_router)
app.include_router(vehicles_router)
app.include_router(festivals_router)
app.include_router(commissions_router)
app.include_router(rewards_router)
app.include_router(stock_import_router)
app.include_router(cost_prices_router)
app.include_router(purchase_invoices_router)

@app.middleware('http')
async def guard(request,call_next):
    request_id=str(uuid.uuid4())
    if request.method not in ('GET','HEAD','OPTIONS'):
        allowed=set(os.getenv('ALLOWED_ORIGINS','http://localhost:8080,http://127.0.0.1:8080').split(','))
        origin=request.headers.get('origin')
        if origin and origin not in allowed:
            return JSONResponse({'detail':'Request origin is not allowed.'},status_code=403)
    response=await call_next(request)
    response.headers['X-Request-ID']=request_id
    response.headers['Cache-Control']='no-store'
    return response

@app.exception_handler(IntegrityError)
async def constraint_error(request,exc):
    logger.warning('Constraint rejected operation at %s',request.url.path)
    return JSONResponse({'detail':'This operation conflicts with existing data or stock constraints.'},status_code=409)

@app.exception_handler(OperationalError)
async def operational_error(request,exc):
    logger.error('Database operation failed at %s',request.url.path)
    return JSONResponse({'detail':'The operation could not finish. Retry with the same request key.'},status_code=503)

@app.exception_handler(RequestValidationError)
async def validation_error(request,exc):
    errors=[f"{'.'.join(str(p) for p in e['loc'][1:])}: {e['msg']}" for e in exc.errors()]
    return JSONResponse({'detail':'Please check your entries.','fields':errors},status_code=422)

@app.get(prefix+'/health')
def health(db: DBSession=DB):
    db.execute(text('SELECT 1'))
    return {'status':'ok','service':'chinnu-api'}

for module in (auth_routes, shop_routes, orders_routes, delivery_routes, inventory_routes, sales_routes, purchasing_routes, products_routes, people_routes, customers_routes, reports_routes, shifts_routes):
    app.include_router(module.router)
