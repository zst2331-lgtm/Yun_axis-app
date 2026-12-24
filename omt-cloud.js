/* OMT 코칭 앱: Claude 아티팩트용 코드(claude.use)를 Supabase 위에서 돌리는 연결층 */
(function(){
  const CFG=window.OMT_CONFIG||{};
  const ready=!!(CFG.url&&CFG.key&&window.supabase);
  const sb=ready?window.supabase.createClient(CFG.url,CFG.key,{auth:{persistSession:true,autoRefreshToken:true,storageKey:'omt-auth'}}):null;
  window.OMT={sb,ready};

  /* ---------- 로그인 상태 ---------- */
  let role=null,myAth=null; // role: 'trainer' | 'member' | null
  let dbReady,dbResolve;dbReady=new Promise(r=>dbResolve=r);
  async function check(){
    if(!sb)return null;
    const {data:{session}}=await sb.auth.getSession();
    if(!session)return null;
    if(!session.user.is_anonymous){
      const {data,error}=await sb.rpc('is_trainer');
      if(!error&&data){role='trainer';dbResolve(true);return role}
      return 'notrainer';
    }
    const {data}=await sb.rpc('my_ath');
    if(data){role='member';myAth=data;dbResolve(true);return role}
    return null;
  }
  const first=check().catch(()=>null);
  OMT.status=()=>first.then(()=>({role,myAth}));
  OMT.joinWithCode=async code=>{
    if(!sb)throw {code:'noconfig'};
    let {data:{session}}=await sb.auth.getSession();
    if(!session||!session.user.is_anonymous){
      if(session)await sb.auth.signOut();
      const r=await sb.auth.signInAnonymously();if(r.error)throw {code:'anon',message:r.error.message};
    }
    const {data,error}=await sb.rpc('join_with_code',{p_code:code});
    if(error)throw {code:'rpc',message:error.message};
    if(!data)throw {code:'nocode'};
    return data;
  };
  OMT.trainerLogin=async(email,password,signup)=>{
    if(!sb)throw {message:'설정이 아직 안 됐어요'};
    const {data:{session}}=await sb.auth.getSession();if(session)await sb.auth.signOut();
    const r=signup?await sb.auth.signUp({email,password}):await sb.auth.signInWithPassword({email,password});
    if(r.error)throw r.error;
    if(!r.data.session)throw {message:'이메일 확인이 필요해요. Supabase에서 Confirm email을 끄거나, 메일의 확인 링크를 누른 뒤 로그인하세요.'};
    await sb.rpc('claim_trainer');
    const {data}=await sb.rpc('is_trainer');
    if(!data){await sb.auth.signOut();throw {message:'이 계정은 트레이너로 등록되어 있지 않아요.'}}
    return true;
  };
  OMT.logout=async()=>{if(sb)await sb.auth.signOut();try{localStorage.removeItem('omt-mcode')}catch(e){}location.reload()};

  /* ---------- db: collection/doc + 실시간 ---------- */
  const cols={}; // col -> {map:Map, subs:[]}
  const athOf=(col,id,obj)=>col==='athletes'?id:(obj&&obj.ath)||null;
  const freeze=o=>JSON.parse(JSON.stringify(o));
  function snap(c){const docs=[...c.map.entries()].map(([id,d])=>({id,exists:true,data:()=>freeze(d)}));return {docs,size:docs.length,empty:!docs.length,metadata:{fromCache:false}}}
  function emit(col){const c=cols[col];if(!c)return;const s=snap(c);c.subs.forEach(f=>{try{f(s)}catch(e){console.error(e)}})}
  async function loadCol(col){
    const c=cols[col];const map=new Map();let from=0;
    for(;;){const {data,error}=await sb.from('docs').select('id,data').eq('col',col).range(from,from+999);if(error)throw error;data.forEach(r=>map.set(r.id,r.data));if(data.length<1000)break;from+=1000}
    c.map=map;c.loaded=true;emit(col);
  }
  let channel=null;
  function listen(){
    if(channel)return;
    channel=sb.channel('docs-all').on('postgres_changes',{event:'*',schema:'public',table:'docs'},p=>{
      const row=p.eventType==='DELETE'?p.old:p.new;if(!row||!row.col)return;const c=cols[row.col];if(!c)return;
      if(p.eventType==='DELETE')c.map.delete(row.id);else c.map.set(row.id,row.data);emit(row.col);
    }).subscribe();
  }
  let reloadT;
  function reloadAll(){clearTimeout(reloadT);reloadT=setTimeout(()=>Object.keys(cols).forEach(col=>loadCol(col).catch(()=>{})),300)}
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&role)reloadAll()});
  addEventListener('online',()=>{if(role)reloadAll()});
  const db={
    collection(col){return {onSnapshot(cb,err){
      if(!cols[col])cols[col]={map:new Map(),subs:[],loaded:false};const c=cols[col];c.subs.push(cb);
      if(c.loaded)cb(snap(c));else if(!c.loading){c.loading=loadCol(col).catch(e=>{c.loading=null;err&&err({code:e.code||e.message||'load'})})}
      listen();return ()=>{c.subs=c.subs.filter(f=>f!==cb)};
    }}},
    doc(path){const i=path.indexOf('/'),col=path.slice(0,i),id=path.slice(i+1);return {
      async set(obj){const data=freeze(obj);const {error}=await sb.from('docs').upsert({col,id,ath:athOf(col,id,data),data,updated_at:new Date().toISOString()},{onConflict:'col,id'});if(error)throw {code:error.code==='42501'?'permission-denied':(error.code||'error'),message:error.message};
        if(cols[col]){cols[col].map.set(id,data);emit(col)}},
      async delete(){const {error}=await sb.from('docs').delete().eq('col',col).eq('id',id);if(error)throw {code:error.code||'error'};if(cols[col]&&cols[col].map.delete(id))emit(col)},
      async get(){const {data}=await sb.from('docs').select('data').eq('col',col).eq('id',id).maybeSingle();return {exists:!!data,data:()=>data?freeze(data.data):undefined}}
    }}
  };

  /* ---------- 사진 ---------- */
  const urlCache={},pending={};
  OMT.photoUrl=id=>urlCache[id]&&urlCache[id].exp>Date.now()?urlCache[id].url:'';
  async function sign(ids){
    ids=ids.filter(id=>!OMT.photoUrl(id)&&!pending[id]);if(!ids.length)return;ids.forEach(id=>pending[id]=1);
    try{const {data}=await sb.storage.from('photos').createSignedUrls(ids,3600*6);(data||[]).forEach(r=>{if(r.signedUrl)urlCache[r.path]={url:r.signedUrl,exp:Date.now()+3600*5*1000}})}catch(e){}
    ids.forEach(id=>delete pending[id]);hydrate();
  }
  function hydrate(){
    const need=[];
    document.querySelectorAll('img[data-ph]').forEach(el=>{const id=el.dataset.ph,u=OMT.photoUrl(id);if(u){if(el.getAttribute('src')!==u)el.src=u}else need.push(id)});
    document.querySelectorAll('a[data-pha]').forEach(el=>{const u=OMT.photoUrl(el.dataset.pha);if(u&&el.getAttribute('href')!==u)el.href=u});
    if(need.length&&sb)sign([...new Set(need)]);
  }
  let hT;new MutationObserver(()=>{clearTimeout(hT);hT=setTimeout(hydrate,30)}).observe(document.documentElement,{childList:true,subtree:true});
  const assets={async upload(blob){
    const ath=role==='member'?myAth:(window.OMT_curAth&&window.OMT_curAth())||'trainer';
    const ext=(blob.type||'').includes('png')?'png':'jpg';
    const path=ath+'/'+Date.now().toString(36)+Math.random().toString(36).slice(2,8)+'.'+ext;
    const {error}=await sb.storage.from('photos').upload(path,blob,{contentType:blob.type||'image/jpeg',upsert:false});
    if(error)throw {code:'upload',message:error.message};
    return {id:path,url:'',sizeBytes:blob.size,contentType:blob.type};
  }};

  /* ---------- claude.use 대체 ---------- */
  window.claude={use(name){
    if(!sb)return Promise.resolve(null);
    if(name==='db')return dbReady.then(()=>db);
    if(name==='user')return Promise.resolve({isOwner:async()=>{await first;return role==='trainer'},canEdit:async()=>{await first;return role==='trainer'}});
    if(name==='assets')return dbReady.then(()=>assets);
    return Promise.resolve(null); // sample(AI), downloads 등은 이 앱에서 쓰지 않음
  }};
})();
