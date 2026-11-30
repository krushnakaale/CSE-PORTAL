import React,{useEffect,useState} from 'react';
type RecordItem={_id:string,kind:string,title:string,details:string,student:string,owner:string};
type User={username:string,role:string};
type Api=(path:string,method?:string,data?:unknown)=>Promise<any>;
export function AcademicWorkspace({user,api}:{user:User,api:Api}){
 const kinds=['attendance','timetable','assignments','results'];
 const [kind,K]=useState('attendance'),[rows,R]=useState<RecordItem[]>([]),[title,T]=useState(''),[details,D]=useState(''),[student,S]=useState(''),[error,E]=useState(''),[busy,B]=useState(false);
 const staff=user.role!=='student';
 async function refresh(){try{R(await api('academic'));E('')}catch(e){E(String(e))}}
 useEffect(()=>{refresh()},[user.username]);
 async function save(e:React.FormEvent){e.preventDefault();B(true);try{await api('academic','POST',{kind,title,details,student});T('');D('');S('');await refresh()}catch(e){E(String(e))}finally{B(false)}}
 return <section className="academicworkspace"><div className="sectionhead"><div><small>ACADEMIC WORKSPACE</small><h2>Learning & records</h2></div></div><div className="quicklinks">{kinds.map(k=><button type="button" key={k} aria-pressed={kind===k} onClick={()=>K(k)}>{k} · {rows.filter(r=>r.kind===k).length}</button>)}</div>{error&&<p role="alert">{error}</p>}{staff&&<form className="editor" onSubmit={save}><h3>Add {kind} record</h3><label>Title<input required maxLength={200} value={title} onChange={e=>T(e.target.value)}/></label><label>Details<textarea required maxLength={5000} value={details} onChange={e=>D(e.target.value)}/></label><label>Student username (required for attendance and results)<input required={kind==='attendance'||kind==='results'} value={student} onChange={e=>S(e.target.value)}/></label><button disabled={busy}>Save record</button></form>}<div className="records">{rows.filter(r=>r.kind===kind).map(r=><article key={r._id}><small>{r.kind} {staff&&r.student?' / '+r.student:''}</small><h3>{r.title}</h3><p>{r.details}</p>{staff&&<button onClick={async()=>{if(!confirm('Delete record?'))return;try{await api('academic/'+r._id,'DELETE');await refresh()}catch(e){E(String(e))}}}>Delete</button>}</article>)}</div>{!rows.some(r=>r.kind===kind)&&<p className="empty">No records available.</p>}</section>
}
export function EventRegistration({api,entries}:{api:Api,entries:{id:number,title:string,category:string,published:boolean}[]}){
 const [message,M]=useState('');
 return <section><h2>Event registration</h2>{entries.filter(e=>e.category==='Events'&&e.published).map(e=><article key={e.id}><h3>{e.title}</h3><button onClick={async()=>{try{await api('events/'+e.id+'/register','POST');M('Registration saved: '+e.title)}catch(e){M(String(e))}}}>Register</button></article>)}<p role="status">{message}</p></section>
}
