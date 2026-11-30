from main import Base,engine,User,ph,Session,select
from getpass import getpass
Base.metadata.create_all(engine)
with Session(engine) as s:
    for role in ('admin','hod','faculty','student'):
        if s.scalar(select(User).where(User.username==role)):continue
        password=getpass(f'New password for {role} (12+ characters, blank to skip): ')
        if not password:continue
        if len(password)<12:raise ValueError('Password too short')
        s.add(User(username=role,role=role,password=ph.hash(password)));s.commit()
