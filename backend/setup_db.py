from main import db, ph, init_db
from getpass import getpass
init_db()
for role in ('admin','hod','faculty','student'):
    if db.users.find_one({'username':role}): continue
    password=getpass(f'New password for {role} (12+ characters, blank to skip): ')
    if not password: continue
    if not 12 <= len(password) <= 256: raise ValueError('Password must contain 12–256 characters')
    db.users.insert_one({'username':role,'role':role,'password':ph.hash(password)})
print('MongoDB setup complete.')
