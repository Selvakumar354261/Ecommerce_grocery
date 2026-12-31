"""Sign-in, OTP and sessions."""
from ..core.common import *
from ..core.security import ensure_login_allowed, role_can_login

router=APIRouter()

def set_session(db,user,response):
    token,csrf=create_session(db,user)
    response.set_cookie('grocery_session',token,max_age=43200,httponly=True,secure=os.getenv('COOKIE_SECURE','false').lower()=='true',samesite='lax',path='/')
    return {'user':user_view(user),'csrf':csrf}

def otp_digest(phone,code):
    return hashlib.sha256(f"{os.getenv('OTP_SECRET','')}:{phone}:{code}".encode()).hexdigest()

def deliver_otp(phone,code):
    mode=os.getenv('OTP_DELIVERY_MODE','development').lower()
    if mode=='development':
        logger.warning('Development OTP for %s is %s',phone,code)
        return code
    webhook=os.getenv('OTP_WEBHOOK_URL','').strip()
    if not webhook: raise HTTPException(503,'SMS delivery is not configured. Please contact the shop.')
    payload=json.dumps({'phone':phone,'otp':code,'message':f'Your CHINNU login OTP is {code}. It expires in 5 minutes.'}).encode()
    headers={'Content-Type':'application/json'}
    token=os.getenv('OTP_WEBHOOK_TOKEN','').strip()
    if token: headers['Authorization']='Bearer '+token
    try:
        with urllib.request.urlopen(urllib.request.Request(webhook,data=payload,headers=headers,method='POST'),timeout=10) as response:
            if response.status>=300: raise RuntimeError('SMS gateway rejected the request')
    except Exception:
        logger.exception('OTP delivery failed for %s',phone)
        raise HTTPException(503,'The OTP could not be sent. Please try again.')
    return None

@router.post(prefix+'/auth/otp/request')
def request_otp(data:OTPRequestIn,db:DBSession=DB):
    ensure_login_allowed('customer')
    phone=data.phone
    lock=int.from_bytes(hashlib.sha256(('otp:'+phone).encode()).digest()[:8],'big',signed=True)
    db.execute(text('SELECT pg_advisory_xact_lock(:k)'),{'k':lock})
    record=db.get(MobileOTP,phone)
    if record and record.sent_at>now()-timedelta(seconds=60): raise HTTPException(429,'Please wait one minute before requesting another OTP.')
    code=f'{secrets.randbelow(1000000):06d}'
    if not record: record=MobileOTP(phone=phone,code_hash='',expires_at=now());db.add(record)
    record.code_hash=otp_digest(phone,code);record.expires_at=now()+timedelta(minutes=5);record.sent_at=now();record.attempts=0
    development_otp=deliver_otp(phone,code)
    return {'sent':True,'expires_in_seconds':300,**({'development_otp':development_otp} if development_otp else {})}

@router.post(prefix+'/auth/otp/verify')
def verify_otp(data:OTPVerifyIn,response:Response,db:DBSession=DB):
    ensure_login_allowed('customer')
    record=db.get(MobileOTP,data.phone)
    if not record or record.expires_at<=now(): raise HTTPException(401,'The OTP has expired. Request a new one.')
    if record.attempts>=5: raise HTTPException(429,'Too many incorrect attempts. Request a new OTP.')
    if not secrets.compare_digest(record.code_hash,otp_digest(data.phone,data.otp)):
        record.attempts+=1;db.commit()
        raise HTTPException(401,'The OTP is incorrect.')
    user=db.scalar(select(User).where(User.phone==data.phone))
    if not user and not (data.name or '').strip():
        return {'profile_required':True}
    email=(data.email or '').strip().lower() or None
    if email and ('@' not in email or '.' not in email.split('@')[-1]): raise HTTPException(422,'Enter a valid email address or leave it blank.')
    # The OTP proves ownership of the phone only, so an email can never select an existing account.
    if not user and email and db.scalar(select(User.id).where(User.email==email)):
        raise HTTPException(409,'This email address is already used by another account.')
    if not user:
        name=(data.name or '').strip().upper()
        if len(name)<2: raise HTTPException(422,'Enter the customer name for a new mobile number.')
        user=User(name=name,email=email,phone=data.phone,password_hash=None,role='customer');db.add(user);db.flush()
        audit(db,user,'account.register.mobile',user.id)
    else:
        if not user.active: raise HTTPException(401,'This account is inactive.')
        if user.role!='customer': raise HTTPException(403,'Staff must sign in with email and password.')
        if email and not user.email:
            if db.scalar(select(User).where(User.email==email,User.id!=user.id)): raise HTTPException(409,'This email address is already used by another account.')
            user.email=email
    user.name=user.name.strip().upper()
    store_customer=db.scalar(select(POSCustomer).where(POSCustomer.mobile==data.phone))
    if store_customer and store_customer.name!=user.name:
        store_customer.name=user.name;store_customer.updated_at=now()
    db.delete(record)
    audit(db,user,'account.login.mobile',user.id)
    return set_session(db,user,response)

@router.post(prefix+'/auth/register',status_code=201)
def register(data:RegisterIn,response:Response,db:DBSession=DB):
    ensure_login_allowed('customer')
    email=data.email.strip().lower()
    if '@' not in email or '.' not in email.split('@')[-1]: raise HTTPException(422,'Enter a valid email address.')
    if db.scalar(select(User).where(User.email==email)): raise HTTPException(409,'An account with this email already exists.')
    user=User(name=data.name.strip().upper(),email=email,password_hash=hash_password(data.password),role='customer')
    db.add(user);db.flush();audit(db,user,'account.register',user.id)
    return set_session(db,user,response)

@router.post(prefix+'/auth/login')
def login(data:LoginIn,request:Request,response:Response,db:DBSession=DB):
    email=data.email.strip().lower()
    key=hashlib.sha256(f'{email}:{client_address(request)}'.encode()).hexdigest()
    lock=int.from_bytes(bytes.fromhex(key)[:8],'big',signed=True)
    db.execute(text('SELECT pg_advisory_xact_lock(:k)'),{'k':lock})
    attempt=db.get(LoginAttempt,key)
    if not attempt: attempt=LoginAttempt(key=key,count=0,window=now());db.add(attempt)
    if attempt.window < now()-timedelta(minutes=15): attempt.count=0;attempt.window=now()
    if attempt.count>=10: raise HTTPException(429,'Too many login attempts. Try again in 15 minutes.')
    user=db.scalar(select(User).where(User.email==email))
    if not user or not user.active or not verify_password(data.password,user.password_hash):
        attempt.count+=1;db.commit()
        raise HTTPException(401,'Email or password is incorrect.')
    if user.role=='customer': raise HTTPException(403,'Customers must sign in with mobile OTP.')
    ensure_login_allowed(user.role)
    attempt.count=0
    return set_session(db,user,response)

@router.post(prefix+'/delivery/auth/login')
def delivery_login(data:LoginIn,request:Request,db:DBSession=DB):
    ensure_login_allowed('delivery')
    email=data.email.strip().lower()
    key=hashlib.sha256(f'delivery:{email}:{client_address(request)}'.encode()).hexdigest()
    lock=int.from_bytes(bytes.fromhex(key)[:8],'big',signed=True)
    db.execute(text('SELECT pg_advisory_xact_lock(:k)'),{'k':lock})
    attempt=db.get(LoginAttempt,key)
    if not attempt:attempt=LoginAttempt(key=key,count=0,window=now());db.add(attempt)
    if attempt.window<now()-timedelta(minutes=15):attempt.count=0;attempt.window=now()
    if attempt.count>=10:raise HTTPException(429,'Too many login attempts. Try again in 15 minutes.')
    user=db.scalar(select(User).where(User.email==email))
    if not user or not user.active or user.role!='delivery' or not verify_password(data.password,user.password_hash):
        attempt.count+=1;db.commit();raise HTTPException(401,'Email or password is incorrect.')
    attempt.count=0
    token,csrf=create_session(db,user);audit(db,user,'delivery.login',user.id)
    return {'token':token,'user':user_view(user),'expires_in':43200}

@router.get(prefix+'/auth/me')
def me(request:Request,user:User=UserDep): return {'user':user_view(user),'csrf':request.state.csrf}

@router.get(prefix+'/auth/session')
def session_status(request:Request,db:DBSession=DB):
    token=request.cookies.get('grocery_session','')
    session=db.get(Session,token_hash(token)) if token else None
    if not session or session.expires_at<=now(): return {'user':None,'csrf':''}
    user=db.get(User,session.user_id)
    if not user or not user.active:return {'user':None,'csrf':''}
    if not role_can_login(user.role):return {'user':None,'csrf':''}
    return {'user':user_view(user),'csrf':session.csrf}

@router.post(prefix+'/auth/logout')
def logout(request:Request,response:Response,user:User=UserDep,db:DBSession=DB):
    session=db.get(Session,token_hash(request.cookies.get('grocery_session','')))
    if session: db.delete(session)
    response.delete_cookie('grocery_session',path='/')
    return {'ok':True}
