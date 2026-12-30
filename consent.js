/* 개인정보 동의: 회원 동의 화면, 내 동의 창, 트레이너 확인. index.html이 아래 함수를 불러 켭니다. */
window.BMSConsentInit=function({S,$,toast}){
  const T=window.BMS_CONSENT,esc=T.esc,V=T.CFG.version,LS='bms-consent';
  const C={st:'loading',rows:[]}; // loading | ready | missing(표가 아직 없음) | error

  const last=ath=>C.rows.find(r=>r.ath===ath)||null; // rows는 최신순
  const agreed=ath=>{const r=last(ath);return !!(r&&r.kind==='agree'&&r.version===V)};
  const ls={get:()=>{try{return localStorage.getItem(LS)}catch(e){return null}},set:v=>{try{v?localStorage.setItem(LS,v):localStorage.removeItem(LS)}catch(e){}}};

  async function load(){
    const st=await OMT.status();if(!st.role){C.st='ready';return}
    const {data,error}=await OMT.sb.from('consents').select('id,ath,kind,version,items,under14,created_at').order('id',{ascending:false}).limit(1000);
    if(error)C.st=/PGRST205|42P01/.test(error.code||'')?'missing':'error';
    else{C.rows=data||[];C.st='ready'}
  }
  const refresh=()=>load().catch(()=>{C.st='error'}).then(()=>{if(MODE==='m')renderMember(true);board()});
  async function save(kind,items,under14){
    const {error}=await OMT.sb.rpc('save_consent',{p_kind:kind,p_version:V,p_items:items,p_under14:!!under14,p_content:kind==='agree'?T.plain():''});
    if(error)throw error;
    await load();
  }

  /* ---------- 회원: 동의 화면 ---------- */
  const card=(x,i)=>`<div class="mcard"><h2><span>${i+1}. ${esc(x.t)}</span><span class="creq${x.req?'':' opt'}">${x.req?'필수':'선택'}</span></h2><div class="in">${T.rows(x.r)}
    <label class="cck"><input type="checkbox" id="cs_${x.k}" data-cs="${x.k}"><span>${x.req?'동의합니다':'동의합니다 (안 해도 돼요)'}</span></label></div></div>`;
  function formHTML(){
    return `<div class="mcard"><h2 class="dk">시작하기 전에 동의가 필요해요</h2><div class="in">
      <p style="margin:0">코칭에 쓰는 정보를 어떻게 다루는지 읽고 항목마다 체크해 주세요. 필수 3개에 체크하면 시작할 수 있어요.</p>
      <div class="mf"><span>나이</span><div class="mseg" id="csAge" style="--n:2"><button type="button" data-v="0" aria-pressed="false">만 14세 이상</button><button type="button" data-v="1" aria-pressed="false">만 14세 미만</button></div></div>
      <p class="mempty" id="csKid" hidden>만 14세 미만은 보호자가 이 화면을 읽고 동의해야 해요. 먼저 트레이너가 보호자에게 서면이나 전화로 확인받아야 시작할 수 있어요. 문의: ${esc(T.tel())}</p>
    </div></div>${T.items().map(card).join('')}
    <a class="clink" href="privacy.html" target="_blank" rel="noopener">개인정보 처리방침 전체 보기</a>
    <p class="cerr" id="csMsg" role="alert"></p>
    <button type="button" class="btn pri mbig" id="csGo">동의하고 시작하기</button>
    <p class="mempty">동의하지 않으려면 창을 닫으면 돼요. 선택 항목은 나중에 '내 동의'에서 바꿀 수 있어요.</p>`;
  }
  function wire(box,onSave){
    let age=null;const q=s=>box.querySelector(s),msg=t=>{q('#csMsg').textContent=t};
    q('#csAge').onclick=e=>{const b=e.target.closest('button');if(!b)return;age=b.dataset.v;q('#csAge').querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',x===b));q('#csKid').hidden=age!=='1';msg('')};
    q('#csGo').onclick=async()=>{
      if(age===null){msg('맨 위에서 나이를 골라 주세요.');return}
      const it={};box.querySelectorAll('[data-cs]').forEach(c=>it[c.dataset.cs]=c.checked);
      const miss=T.items().map((x,i)=>x.req&&!it[x.k]?i+1:0).filter(Boolean);
      if(miss.length){msg(miss.join(', ')+'번 필수 항목에 체크해 주세요.');q('#cs_'+T.items()[miss[0]-1].k).focus();return}
      const b=q('#csGo');b.disabled=true;msg('');
      try{await onSave(it,age==='1')}
      catch(e){msg(/need_guardian/.test(e&&e.message||'')?'트레이너가 아직 보호자 동의를 확인하지 않았어요. '+T.tel()+'로 연락해 주세요.':'저장하지 못했어요. 인터넷을 확인하고 다시 눌러 주세요.')}
      b.disabled=false;
    };
  }
  // renderMember가 부릅니다. true를 돌려주면 회원 화면 대신 동의 화면을 보여 줍니다.
  function gate(a){
    const box=$('mConsent'),own=T.live()&&!M.preview;box.hidden=true;
    if(!own||C.st==='missing')return false;
    const key=a.id+'|'+V;
    if(C.st==='ready'&&agreed(a.id)){ls.set(key);box.dataset.v='';return false}
    if(C.st!=='ready'&&ls.get()===key)return false; // 이 기기에서 이미 동의함
    const r=C.st==='ready'?last(a.id):null,out=!!(r&&r.kind==='withdraw'&&!C.again),v=C.st==='ready'?(out?'out':'form'):C.st;
    $('mTabs').hidden=true;box.hidden=false;
    if(box.dataset.v===v)return true; // 체크하던 내용을 지우지 않음
    box.dataset.v=v;
    if(v==='loading')box.innerHTML='<p class="mempty">불러오는 중…</p>';
    else if(v==='error'){box.innerHTML='<div class="mwarn"><b>동의 내용을 확인하지 못했어요.</b><span>인터넷 연결을 확인하고 다시 눌러 주세요.</span><button type="button" class="btn sm">다시 시도</button></div>';box.querySelector('button').onclick=refresh}
    else if(v==='out'){box.innerHTML=`<div class="mcard"><h2>동의를 철회했어요</h2><div class="in"><p style="margin:0">이제 앱에 새 기록이 저장되지 않아요. 지금까지의 기록과 사진은 트레이너가 확인하고 지워요.</p><p style="margin:0">문의: <b>${esc(T.tel())}</b></p><button type="button" class="btn mbig">다시 동의하고 시작하기</button></div></div>`;box.querySelector('button').onclick=()=>{C.again=true;renderMember(true);scrollTo(0,0)}}
    else{box.innerHTML=formHTML();wire(box,async(it,kid)=>{await save('agree',it,kid);C.again=false;renderMember(true);scrollTo(0,0)})}
    return true;
  }

  /* ---------- 회원: 내 동의 ---------- */
  const when=t=>{const d=new Date(t);return `${d.getFullYear()}년 ${d.getMonth()+1}월 ${d.getDate()}일`};
  function openMine(){
    const r=last(M.ath),d=$('csDlg');if(!r)return;
    const opt=T.items().filter(x=>!x.req);
    d.innerHTML=`<form method="dialog" onsubmit="return false"><h3>내 동의</h3>
      <p class="note">${when(r.created_at)}에 동의했어요. 선택 항목은 언제든 바꿀 수 있어요.</p>
      ${opt.map(x=>`<label class="cck"><input type="checkbox" id="cm_${x.k}" data-cm="${x.k}" ${r.items[x.k]?'checked':''}><span>${esc(x.t)}</span></label>`).join('')}
      <a class="clink" href="privacy.html" target="_blank" rel="noopener">개인정보 처리방침 전체 보기</a>
      <p class="cerr" id="cmMsg" role="alert"></p>
      <div class="acts"><button type="button" class="btn del" id="cmOut">동의 철회</button><button type="button" class="btn" id="cmX">닫기</button><button type="button" class="btn pri" id="cmGo">바꾼 내용 저장</button></div></form>`;
    const run=async(f,b)=>{b.disabled=true;try{await f();d.close();renderMember(true)}catch(e){$('cmMsg').textContent='저장하지 못했어요. 인터넷을 확인하고 다시 눌러 주세요.'}b.disabled=false};
    $('cmX').onclick=()=>d.close();
    $('cmGo').onclick=e=>run(async()=>{const it={...r.items};d.querySelectorAll('[data-cm]').forEach(c=>it[c.dataset.cm]=c.checked);await save('agree',it,r.under14);toast('저장했어요.')},e.target);
    let sure=false;$('cmOut').onclick=e=>{if(!sure){sure=true;e.target.textContent='한 번 더 눌러 철회';$('cmMsg').textContent='철회하면 앱을 쓸 수 없어요.';return}run(async()=>{await save('withdraw',{},r.under14);ls.set('')},e.target)};
    d.showModal();
  }
  document.addEventListener('click',e=>{if(e.target.id==='mPriv')openMine()});

  /* ---------- 트레이너 ---------- */
  const real=()=>S.athletes.filter(a=>a.id!=='sample1');
  function board(){ // 선수 선택 줄 아래: 확인이 필요한 회원
    const el=$('csBoard');if(!el)return;
    if(!T.live()||MODE!=='t'||C.st==='loading'){el.hidden=true;return}
    let t='';
    if(C.st==='missing')t='동의 기록을 저장할 표가 아직 없어요. Supabase에서 consent.sql을 실행해 주세요. 그 전까지는 회원에게 동의 화면이 뜨지 않아요.';
    else if(C.st==='ready'){
      const out=real().filter(a=>{const r=last(a.id);return r&&r.kind==='withdraw'}),no=real().filter(a=>!agreed(a.id)&&!out.includes(a));
      t=[out.length&&'동의를 철회한 회원: '+out.map(a=>a.name).join(', '),no.length&&'아직 동의하지 않은 회원: '+no.map(a=>a.name).join(', ')].filter(Boolean).join(' · ');
    }
    el.textContent=t;el.hidden=!t;
  }
  function status(ath){ // 선수 정보 창
    if(!T.live()||C.st!=='ready')return '';
    const r=last(ath);if(!r)return '개인정보 동의: 아직 안 했어요.';
    if(r.kind==='withdraw')return '개인정보 동의: '+when(r.created_at)+'에 철회했어요.';
    return '개인정보 동의: '+when(r.created_at)+(r.version===V?'':' (예전 문구, 다시 받아야 해요)')+T.items().filter(x=>!x.req).map(x=>` · ${x.t} ${r.items[x.k]?'동의':'거절'}`).join('');
  }
  // 동의 화면을 켠 뒤에는 AI 분석에 동의한 회원만 AI로 보냅니다.
  const aiOk=ath=>!T.live()||ath==='sample1'||(C.st==='ready'&&agreed(ath)&&!!last(ath).items.ai);
  window.BMS_aiAllowed=()=>!S.cur||aiOk(S.cur);

  window.BMSConsent={gate,board,status,aiOk,formHTML,wire,state:C};
  if(T.live()&&window.OMT&&OMT.ready){refresh();document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&MODE==='t')refresh()})}
};
