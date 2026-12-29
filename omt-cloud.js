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

  /* ---------- 회원 전체 삭제 (트레이너 전용) ---------- */
  async function photoPaths(ath){
    const out=[];
    for(;;){const {data,error}=await sb.storage.from('photos').list(ath,{limit:1000,offset:out.length});if(error)throw {code:'photos',message:error.message};
      out.push(...(data||[]).map(f=>ath+'/'+f.name));if(!data||data.length<1000)return out}
  }
  async function wipePhotos(ath){
    const all=await photoPaths(ath);
    for(let i=0;i<all.length;i+=100){const {error}=await sb.storage.from('photos').remove(all.slice(i,i+100));if(error)throw {code:'photos',message:error.message}}
    if(all.length&&(await photoPaths(ath)).length)throw {code:'photos',message:'left'};
    return all.length;
  }
  OMT.countPhotos=async ath=>(await photoPaths(ath)).length;
  // 사진을 먼저 지웁니다. 중간에 실패해도 회원이 목록에 남아 다시 시도할 수 있습니다.
  OMT.deleteMember=async ath=>{
    if(role!=='trainer'||!ath)throw {code:'not_trainer'};
    let photos=await wipePhotos(ath),full=true;
    const {error}=await sb.rpc('delete_member',{p_ath:ath});
    if(error){
      if(!/PGRST202|42883/.test(error.code||''))throw {code:'docs',message:error.message};
      full=false; // consent.sql을 아직 실행하지 않음: 기록만 지우고 기기 연결은 남음
      const r=await sb.from('docs').delete().eq('ath',ath);if(r.error)throw {code:'docs',message:r.error.message};
    }
    photos+=await wipePhotos(ath); // 지우는 사이에 올라온 사진
    return {photos,full};
  };

  /* ---------- AI (트레이너 전용, Supabase 함수 bms-ai → Claude) ---------- */
  const b64=blob=>new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(String(r.result).split(',')[1]);r.onerror=no;r.readAsDataURL(blob)});
  function jsonFix(t){
    t=String(t||'').replace(/```(?:json)?/gi,'').trim();
    const i=t.search(/[\[{]/);if(i<0)throw {code:'invalid_json'};t=t.slice(i);
    try{return JSON.parse(t)}catch(e){}
    const j=Math.max(t.lastIndexOf('}'),t.lastIndexOf(']'));
    if(j>0){try{return JSON.parse(t.slice(0,j+1))}catch(e){}}
    // 잘린 JSON: 열린 괄호 닫기
    let st=[],q=false,esc=false;for(const c of t){if(q){if(esc)esc=false;else if(c==='\\')esc=true;else if(c==='"')q=false;continue}
      if(c==='"')q=true;else if(c==='{'||c==='[')st.push(c==='{'?'}':']');else if(c==='}'||c===']')st.pop()}
    let u=t.replace(/,\s*$/,'');if(q)u+='"';u+=st.reverse().join('');
    try{return JSON.parse(u)}catch(e){throw {code:'invalid_json'}}
  }
  async function callAI(input,opts,asJson){
    opts=opts||{};
    const {data:{session}}=await sb.auth.getSession();
    if(!session||session.user.is_anonymous)throw {code:'not_granted'};
    if(window.BMS_aiAllowed&&!window.BMS_aiAllowed())throw {code:'no_consent'};
    let msgs=typeof input==='string'?[{role:'user',content:input}]:JSON.parse(JSON.stringify(input||[]));
    const imgs=Array.from(opts.images||[]);
    if(imgs.length){const last=msgs[msgs.length-1];const blocks=typeof last.content==='string'?[{type:'text',text:last.content}]:last.content;
      for(const b of imgs.slice(0,8))blocks.unshift({type:'image',source:{type:'base64',media_type:/png|webp|gif/.test(b.type||'')?b.type:'image/jpeg',data:await b64(b)}});last.content=blocks}
    let res;
    try{res=await fetch(CFG.url+'/functions/v1/bms-ai',{method:'POST',signal:opts.signal,
      headers:{'Content-Type':'application/json',apikey:CFG.key,Authorization:'Bearer '+session.access_token},
      body:JSON.stringify({input:msgs,json:!!asJson,effort:opts.effort})})}
    catch(e){if(e&&e.name==='AbortError')throw {code:'cancelled'};throw {code:navigator.onLine===false?'network':'ai_setup'}}
    let d={};try{d=await res.json()}catch(e){}
    if(res.status===404)throw {code:'ai_setup'};
    if(res.status===401||res.status===403)throw {code:d.error==='not_trainer'?'not_granted':'ai_auth'};
    if(res.status===429)throw {code:'rate_limited'};
    if(d.error==='no_key'||d.error==='bad_key')throw {code:'ai_key'};
    if(d.error==='refusal')throw {code:'refusal'};
    if(!res.ok||d.error)throw {code:'ai_fail',message:d.detail||d.error};
    if(opts.onText)try{opts.onText({text:d.text})}catch(e){}
    return d.text;
  }
  const sample=(input,opts)=>callAI(input,opts,false);
  sample.json=async(input,opts)=>{const t=await callAI(input,opts,true);try{return jsonFix(t)}catch(e){throw {code:'invalid_json',text:t}}};
  sample.limits=async()=>({});
  OMT.aiMsg=c=>({ai_setup:'AI가 아직 연결되지 않았어요. 지금은 v2에서 "BMS 앱용 복사"한 내용을 붙여넣어 쓸 수 있어요. (말로 바로 쓰려면 Anthropic 충전 + Supabase 연결 필요)',ai_key:'AI 키가 없거나 틀렸어요. Supabase 비밀값 ANTHROPIC_API_KEY를 확인해 주세요.',ai_auth:'AI 함수가 로그인을 확인하지 못했어요. 함수 설정에서 Verify JWT를 꺼 주세요.',no_consent:'이 회원은 AI 분석에 동의하지 않아서 AI를 쓸 수 없어요.',not_granted:'트레이너로 로그인해야 AI를 쓸 수 있어요.',network:'인터넷 연결을 확인해 주세요.',refusal:'AI가 이 요청은 처리하지 않았어요. 표현을 바꿔 다시 적어 주세요.'})[c]||'';

  /* ---------- claude.use 대체 ---------- */
  window.claude={use(name){
    if(!sb)return Promise.resolve(null);
    if(name==='db')return dbReady.then(()=>db);
    if(name==='user')return Promise.resolve({isOwner:async()=>{await first;return role==='trainer'},canEdit:async()=>{await first;return role==='trainer'}});
    if(name==='assets')return dbReady.then(()=>assets);
    if(name==='sample')return Promise.resolve(sample);
    return Promise.resolve(null); // downloads 등은 이 앱에서 쓰지 않음
  }};
})();
