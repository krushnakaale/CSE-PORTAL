from main import db, ph, init_db
from getpass import getpass
from fastapi import HTTPException
from app.security.auth import validate_password_policy
init_db()
for role in ('admin','hod','faculty','student'):
    if db.users.find_one({'username':role}): continue
    while True:
        password = getpass(f'New password for {role} (6–8 digits, blank to skip): ')
        if not password:
            break
        try:
            validate_password_policy(password)
        except HTTPException as exc:
            print(exc.detail)
        else:
            break
    if not password: continue
    db.users.insert_one({'username':role,'role':role,'password':ph.hash(password)})
print('MongoDB setup complete.')
