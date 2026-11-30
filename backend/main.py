import os, secrets, hashlib
from datetime import datetime, timedelta, timezone
from dotenv import load_dotenv
from fastapi import FastAPI, Request, Response, HTTPException, Depends
from sqlalchemy import create_engine, String, Text, Boolean, DateTime, ForeignKey, select
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, Session
from argon2 import PasswordHasher
from argon2.exceptions import VerificationError
from pydantic import BaseModel, Field
load_dotenv()
engine=create_engine(os.environ['DATABASE_URL'],pool_pre_ping=True)
class Base(DeclarativeBase): pass
class User(Base):
    __tablename__='users'
    id:Mapped[int]=mapped_column(primary_key=True)
    username:Mapped[str]=mapped_column(String(100),unique=True)
    password:Mapped[str]=mapped_column(Text)
    role:Mapped[str]=mapped_column(String(20))
class LoginSession(Base):
    __tablename__='sessions'
    token:Mapped[str]=mapped_column(String(64),primary_key=True)
    user_id:Mapped[int]=mapped_column(ForeignKey('users.id'))
    expires:Mapped[datetime]=mapped_column(DateTime(timezone=True))
class Content(Base):
    __tablename__='content'
    id:Mapped[int]=mapped_column(primary_key=True)
    title:Mapped[str]=mapped_column(String(200))
    body:Mapped[str]=mapped_column(Text)
    category:Mapped[str]=mapped_column(String(50))
    published:Mapped[bool]=mapped_column(Boolean,default=False)
class Credentials(BaseModel):
    username:str=Field(max_length=100)
    password:str=Field(max_length=256)
class Entry(BaseModel):
    title:str=Field(min_length=1,max_length=200)
    body:str=Field(min_length=1,max_length=20000)
    category:str=Field(max_length=50)
    published:bool=False
app=FastAPI(); ph=PasswordHasher()
def db():
    with Session(engine) as s: yield s
@app.middleware('http')
async def origin_guard(request:Request,call_next):
    if request.method not in ('GET','HEAD','OPTIONS') and request.headers.get('origin') != os.getenv('APP_ORIGIN','http://127.0.0.1:5173'):
        from fastapi.responses import JSONResponse
        return JSONResponse({'detail':'Origin rejected'},status_code=403)
    return await call_next(request)
def digest(token): return hashlib.sha256(token.encode()).hexdigest()
def current(request:Request,s:Session=Depends(db)):
    token=request.cookies.get('session')
    row=s.get(LoginSession,digest(token)) if token else None
    if not row or row.expires.replace(tzinfo=timezone.utc)<datetime.now(timezone.utc): raise HTTPException(401)
    user=s.get(User,row.user_id)
    if not user: raise HTTPException(401)
    return user
def admin(u:User=Depends(current)):
    if u.role!='admin': raise HTTPException(403)
    return u
def view(u): return {'username':u.username,'role':u.role}
def record(e): return {k:getattr(e,k) for k in ('id','title','body','category','published')}
@app.get('/api/health')
def health(s:Session=Depends(db)):
    from sqlalchemy import text
    s.execute(text('SELECT 1')); return {'database':'connected'}
@app.post('/api/login')
def login(data:Credentials,response:Response,s:Session=Depends(db)):
    u=s.scalar(select(User).where(User.username==data.username))
    try: valid=bool(u and ph.verify(u.password,data.password))
    except VerificationError: valid=False
    if not valid: raise HTTPException(401,'Invalid credentials')
    token=secrets.token_urlsafe(32); s.add(LoginSession(token=digest(token),user_id=u.id,expires=datetime.now(timezone.utc)+timedelta(hours=8)));s.commit()
    response.set_cookie('session',token,httponly=True,samesite='strict',secure=os.getenv('COOKIE_SECURE')=='true',max_age=28800);return view(u)
@app.get('/api/me')
def me(u:User=Depends(current)): return view(u)
@app.post('/api/logout')
def logout(request:Request,response:Response,s:Session=Depends(db)):
    token=request.cookies.get('session');row=s.get(LoginSession,digest(token)) if token else None
    if row:s.delete(row);s.commit()
    response.delete_cookie('session');return {'ok':True}
@app.get('/api/content')
def public(s:Session=Depends(db)):return [record(e) for e in s.scalars(select(Content).where(Content.published==True).order_by(Content.id.desc()))]
@app.get('/api/admin/content')
def all_content(u=Depends(admin),s:Session=Depends(db)):return [record(e) for e in s.scalars(select(Content).order_by(Content.id.desc()))]
@app.post('/api/admin/content')
def create(data:Entry,u=Depends(admin),s:Session=Depends(db)):
    e=Content(**data.model_dump());s.add(e);s.commit();s.refresh(e);return record(e)
@app.put('/api/admin/content/{id}')
def update(id:int,data:Entry,u=Depends(admin),s:Session=Depends(db)):
    e=s.get(Content,id)
    if not e:raise HTTPException(404)
    for k,v in data.model_dump().items():setattr(e,k,v)
    s.commit();return record(e)
@app.delete('/api/admin/content/{id}')
def delete(id:int,u=Depends(admin),s:Session=Depends(db)):
    e=s.get(Content,id)
    if not e:raise HTTPException(404)
    s.delete(e);s.commit();return {'ok':True}
