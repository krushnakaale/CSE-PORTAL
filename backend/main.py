import os, secrets, hashlib
from datetime import datetime, timedelta, timezone
from pathlib import Path
from dotenv import load_dotenv
from fastapi import FastAPI, Request, Response, HTTPException, Depends
from pymongo import MongoClient, ReturnDocument
from pymongo.errors import PyMongoError
from argon2 import PasswordHasher
from argon2.exceptions import VerificationError
from pydantic import BaseModel, Field
load_dotenv(Path(__file__).with_name('.env'))
client = MongoClient(os.getenv('MONGODB_URI', 'mongodb://127.0.0.1:27017'), serverSelectionTimeoutMS=5000, tz_aware=True)
db = client[os.getenv('MONGODB_DATABASE', 'cse_portal')]
def init_db():
    client.admin.command('ping')
    db.users.create_index('username', unique=True)
    db.sessions.create_index('expires', expireAfterSeconds=0)
    db.content.create_index('id', unique=True)
    db.content.create_index([('published', 1), ('id', -1)])
class Credentials(BaseModel):
    username:str=Field(max_length=100)
    password:str=Field(max_length=256)
class Entry(BaseModel):
    title:str=Field(min_length=1,max_length=200)
    body:str=Field(min_length=1,max_length=20000)
    category:str=Field(max_length=50)
    published:bool=False
app=FastAPI(); ph=PasswordHasher()

@app.middleware('http')
async def origin_guard(request:Request,call_next):
    if request.method not in ('GET','HEAD','OPTIONS') and request.headers.get('origin') != os.getenv('APP_ORIGIN','http://127.0.0.1:5173'):
        from fastapi.responses import JSONResponse
        return JSONResponse({'detail':'Origin rejected'},status_code=403)
    return await call_next(request)
def digest(token): return hashlib.sha256(token.encode()).hexdigest()

from fastapi.responses import JSONResponse
@app.exception_handler(PyMongoError)
async def database_error(request: Request, exc: PyMongoError):
    return JSONResponse({'detail':'Database unavailable'}, status_code=503)
def current(request: Request):
    token = request.cookies.get('session')
    row = db.sessions.find_one({'_id': digest(token)}) if token else None
    if not row or row['expires'] <= datetime.now(timezone.utc):
        raise HTTPException(401)
    user = db.users.find_one({'_id': row['user_id']})
    if not user: raise HTTPException(401)
    return user
def admin(u=Depends(current)):
    if u['role'] != 'admin': raise HTTPException(403)
    return u
def view(u): return {'username':u['username'],'role':u['role']}
def record(e): return {k:e[k] for k in ('id','title','body','category','published')}
@app.get('/api/health')
def health():
    client.admin.command('ping')
    return {'database':'connected','engine':'mongodb'}
@app.post('/api/login')
def login(data:Credentials,response:Response):
    u=db.users.find_one({'username':data.username})
    try: valid=bool(u and ph.verify(u['password'],data.password))
    except VerificationError: valid=False
    if not valid: raise HTTPException(401,'Invalid credentials')
    token=secrets.token_urlsafe(32)
    db.sessions.insert_one({'_id':digest(token),'user_id':u['_id'],'expires':datetime.now(timezone.utc)+timedelta(hours=8)})
    response.set_cookie('session',token,httponly=True,samesite='strict',secure=os.getenv('COOKIE_SECURE')=='true',max_age=28800)
    return view(u)
@app.get('/api/me')
def me(u=Depends(current)): return view(u)
@app.post('/api/logout')
def logout(request:Request,response:Response):
    token=request.cookies.get('session')
    if token: db.sessions.delete_one({'_id':digest(token)})
    response.delete_cookie('session')
    return {'ok':True}
@app.get('/api/content')
def public(): return [record(e) for e in db.content.find({'published':True}).sort('id',-1)]
@app.get('/api/admin/content')
def all_content(u=Depends(admin)): return [record(e) for e in db.content.find().sort('id',-1)]
@app.post('/api/admin/content')
def create(data:Entry,u=Depends(admin)):
    counter=db.counters.find_one_and_update({'_id':'content'},{'$inc':{'value':1}},upsert=True,return_document=ReturnDocument.AFTER)
    e={'id':counter['value'],**data.model_dump()}
    db.content.insert_one(e)
    return record(e)
@app.put('/api/admin/content/{id}')
def update(id:int,data:Entry,u=Depends(admin)):
    e=db.content.find_one_and_update({'id':id},{'$set':data.model_dump()},return_document=ReturnDocument.AFTER)
    if not e: raise HTTPException(404)
    return record(e)
@app.delete('/api/admin/content/{id}')
def delete(id:int,u=Depends(admin)):
    if not db.content.delete_one({'id':id}).deleted_count: raise HTTPException(404)
    return {'ok':True}
