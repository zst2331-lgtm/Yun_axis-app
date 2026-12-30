/* BMS 업적: 이미 저장된 기록에서 계산합니다. 따로 저장하는 것은 선수 정보의 contests(대회)뿐입니다.
   건강을 해치는 행동을 부추기지 않도록 체중 변화·투약(스텍)·운동 연속일은 조건으로 쓰지 않습니다. */
(function(){
  const pad=n=>String(n).padStart(2,'0');
  const ymd=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
  const parse=s=>{const [y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)};
  const add=(s,n)=>{const d=parse(s);d.setDate(d.getDate()+n);return ymd(d)};
  const diff=(a,b)=>Math.round((parse(b)-parse(a))/864e5);
  const weekOf=s=>add(s,-parse(s).getDay());
  const isDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v);
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const has=v=>String(v??'').trim()!=='';
  const any=a=>Array.isArray(a)&&a.length>0;

  const CH=[
    ['start','첫걸음','flag'],['log','꾸준함','flame'],['work','운동','bar'],['diet','식단과 회복','bowl'],['check','체크인','check'],['stage','대회 여정','trophy']
  ];
  /* [id, 묶음, 이름, 조건 설명, 등급(1 동 · 2 은 · 3 금), 아이콘, 목표, 어떤 날짜 목록을 셀지] */
  const DEF=[
    ['first-log','start','첫 기록','오늘 기록을 처음 남기기',1,'flag',1,'log'],
    ['first-work','start','첫 운동','운동을 처음 완료하기',1,'bar',1,'work'],
    ['first-meal','start','첫 끼','식단을 처음 체크하기',1,'bowl',1,'meal'],
    ['first-mealpic','start','찰칵, 한 접시','식단 사진 처음 올리기',1,'cam',1,'mealpic'],
    ['first-sleep','start','잘 잤나요','수면 시간 처음 적기',1,'moon',1,'sleep'],
    ['first-check','start','첫 보고','주간 체크인 처음 제출하기',1,'check',1,'check'],
    ['first-body','start','출발선 사진','체크인에 정면·측면·후면 사진 모두 올리기',1,'cam',1,'body'],
    ['first-ask','start','질문하는 선수','체크인에서 코치에게 질문하기',1,'chat',1,'ask'],
    ['first-fb','start','코치의 한마디','코치 피드백 처음 읽기',1,'chat',1,'fb'],

    ['streak-3','log','3일의 벽','3일 연속 기록하기',1,'flame',3,'run'],
    ['streak-7','log','일주일 개근','7일 연속 기록하기',1,'flame',7,'run'],
    ['streak-30','log','한 달 개근','30일 연속 기록하기',2,'flame',30,'run'],
    ['streak-100','log','백일의 약속','100일 연속 기록하기',3,'flame',100,'run'],
    ['log-50','log','기록이 습관','기록한 날 모두 50일',2,'flag',50,'log'],
    ['log-200','log','기록이 실력','기록한 날 모두 200일',3,'flag',200,'log'],

    ['work-10','work','몸이 풀린다','운동한 날 10일',1,'bar',10,'work'],
    ['work-50','work','단단해지는 중','운동한 날 50일',2,'bar',50,'work'],
    ['work-100','work','Be More Solid','운동한 날 100일',2,'bar',100,'work'],
    ['work-200','work','철의 시간','운동한 날 200일',3,'bar',200,'work'],
    ['week3-4','work','리듬을 타다','주 3일 이상 운동한 주 4번',1,'bar',4,'week3'],
    ['week3-12','work','흔들리지 않는 루틴','주 3일 이상 운동한 주 12번',2,'bar',12,'week3'],

    ['meal-7','diet','계획대로 먹기','식단 체크한 날 7일',1,'bowl',7,'meal'],
    ['meal-30','diet','식단도 훈련','식단 체크한 날 30일',2,'bowl',30,'meal'],
    ['meal-100','diet','식단 마스터','식단 체크한 날 100일',3,'bowl',100,'meal'],
    ['mealpic-10','diet','접시 위의 기록','식단 사진 올린 날 10일',1,'cam',10,'mealpic'],
    ['sleep-30','diet','회복 전문가','수면 시간 적은 날 30일',2,'moon',30,'sleep'],

    ['check-4','check','한 달의 보고','주간 체크인 4번 제출',1,'check',4,'check'],
    ['check-12','check','12주의 기록','주간 체크인 12번 제출',2,'check',12,'check'],
    ['check-24','check','코치의 파트너','주간 체크인 24번 제출',3,'check',24,'check'],
    ['body-4','check','변화를 찍다','세 방향 사진을 모두 올린 체크인 4번',2,'cam',4,'body'],
    ['fb-10','check','경청하는 선수','코치 피드백 10번 읽기',2,'chat',10,'fb'],

    ['c-enter','stage','출사표','대회 날짜를 정하기',1,'flag',1,'c:enter'],
    ['c-100','stage','긴 싸움의 시작','D-100부터 D-61까지 기록 10일',1,'shield',10,'c:100:61'],
    ['c-60','stage','중반전','D-60부터 D-31까지 기록 10일',1,'shield',10,'c:60:31'],
    ['c-30','stage','마지막 한 달','D-30부터 D-15까지 기록 7일',2,'shield',7,'c:30:15'],
    ['c-14','stage','2주 전','D-14부터 D-8까지 기록 4일',2,'shield',4,'c:14:8'],
    ['c-7','stage','대회 주간','D-7부터 D-1까지 기록 4일',2,'shield',4,'c:7:1'],
    ['c-stage','stage','무대에 서다','대회 무대에 오르기 (코치 확인)',3,'trophy',1,'c:stage'],
    ['c-prize','stage','입상','대회에서 입상하기 (코치 확인)',3,'medal',1,'c:prize'],
    ['c-recover','stage','회복도 실력','대회 뒤 3주 안에 체크인 제출',2,'moon',1,'c:recover'],
    ['c-season','stage','시즌 완주','무대에 서고, 대회 전 100일 동안 체크인 8번',3,'trophy',8,'c:season'],
    ['c-again','stage','다시 무대로','두 번째 대회 무대에 오르기 (코치 확인)',3,'trophy',2,'c:again']
  ];

  const contestsOf=a=>(a&&Array.isArray(a.contests)?a.contests:[]).filter(c=>c&&isDate(c.date)).sort((x,y)=>x.date<y.date?-1:1);
  const onStage=c=>c.result==='stage'||c.result==='prize';

  /* 기록 → 업적 상태 [{id,ch,name,how,tier,icon,goal,v,at,missed}] */
  function calc(S,a,today){
    const ath=a.id,L={log:[],work:new Set(),meal:[],mealpic:[],sleep:[],check:[],body:[],ask:[],fb:[]};
    for(const d of Object.values(S.daily||{})){
      if(!d||d.ath!==ath||!isDate(d.date)||d.date>today)continue;
      const meal=d.meals&&Object.keys(d.meals).length>0,worked=!!d.wdone||has(d.wlog);
      if(worked)L.work.add(d.date);
      if(meal)L.meal.push(d.date);if(any(d.photos))L.mealpic.push(d.date);if(has(d.sleep))L.sleep.push(d.date);
      if(d.by==='member'&&(worked||meal||any(d.photos)||any(d.bphotos)||['w','sleep','fat','eat','memo'].some(k=>has(d[k]))))L.log.push(d.date);
    }
    for(const w of Object.values(S.wo||{}))if(w&&w.ath===ath&&isDate(w.date)&&w.date<=today&&(w.type==='train'||!w.type))L.work.add(w.date);
    for(const c of Object.values(S.chk||{})){
      if(!c||c.ath!==ath)continue;
      if(c.fb&&c.seen)L.fb.push(ymd(new Date(c.seen)));
      if(!c.submitted)continue;const at=ymd(new Date(c.submitted)),p=c.photos||{};L.check.push(at);
      if(p.front&&p.side&&p.back)L.body.push(at);if(has(c.q))L.ask.push(at);
    }
    L.work=[...L.work];for(const k in L)L[k].sort();
    const wk={};L.week3=[];for(const d of L.work){const w=weekOf(d);wk[w]=(wk[w]||0)+1;if(wk[w]===3)L.week3.push(d)}
    const runs=[];let n=0;L.log.forEach((d,i)=>{n=i&&diff(L.log[i-1],d)===1?n+1:1;runs.push(n)});
    const alive=L.log.length&&diff(L.log[L.log.length-1],today)<=1?n:0;
    const C=contestsOf(a),shown=C.filter(onStage);
    const cnt=(list,goal)=>({v:Math.min(list.length,goal),at:list[goal-1]||''});

    function one(goal,src){
      if(src==='run'){const i=runs.findIndex(x=>x>=goal);return i>=0?{v:goal,at:L.log[i]}:{v:alive,at:''}}
      if(!src.startsWith('c:'))return cnt(L[src],goal);
      const [,k,to]=src.split(':');
      if(k==='enter')return C.length?{v:1,at:C.map(c=>c.set||c.date).sort()[0]}:{v:0,at:''};
      if(k==='stage'||k==='again')return cnt(shown.map(c=>c.date),goal);
      if(k==='prize')return cnt(C.filter(c=>c.result==='prize').map(c=>c.date),goal);
      /* 대회마다 따로 세고, 이룬 대회가 있으면 그것을, 없으면 가장 가까운 다음 대회를 보여 줍니다 */
      let cur={v:0,at:'',missed:C.length>0};
      for(const c of C){
        let from,end,list=L.log;
        if(k==='recover'){if(!onStage(c))continue;from=add(c.date,1);end=add(c.date,21);list=L.check}
        else if(k==='season'){from=add(c.date,-100);end=c.date;list=L.check}
        else{from=add(c.date,-k);end=add(c.date,-to)}
        const r=cnt(list.filter(d=>d>=from&&d<=end),goal);
        if(r.at&&(k!=='season'||onStage(c)))return k==='season'?{v:goal,at:c.date}:r;
        const open=end>=today||(k==='season'&&!c.result&&r.at);
        if(open&&cur.missed)cur={v:r.v,at:'',missed:false};
      }
      if(k==='recover'&&!shown.length)cur.missed=false;
      return cur;
    }
    return DEF.filter(d=>d[1]!=='stage'||C.length).map(([id,ch,name,how,tier,icon,goal,src])=>({id,ch,name,how,tier,icon,goal,...one(goal,src)}));
  }

  const IC={
    flag:'<path d="M7 21V4M7 5h10l-2.5 3.5L17 12H7"/>',
    flame:'<path d="M12 3c1 4 5 5.5 5 10.5a5 5 0 0 1-10 0C7 11 8.5 10 9 8c1.5 1 2 2 2 3 1.5-2 1.5-5 1-8z"/>',
    bar:'<path d="M8 12h8M8 7v10M16 7v10M5 9v6M19 9v6"/>',
    bowl:'<path d="M4 11h16a8 8 0 0 1-16 0zM9 7c0-1.5 1-1.5 1-3M14 7c0-1.5 1-1.5 1-3"/>',
    cam:'<path d="M4 8h4l1.5-2.5h5L16 8h4v11H4z"/><circle cx="12" cy="13" r="3"/>',
    moon:'<path d="M19 14.5A8 8 0 0 1 9.5 5a8 8 0 1 0 9.5 9.5z"/>',
    check:'<path d="M6 4h12v17H6zM9 12.5l2 2 4-4.5"/>',
    chat:'<path d="M4 5h16v11h-9l-4 4v-4H4z"/>',
    shield:'<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/>',
    trophy:'<path d="M8 4h8v6a4 4 0 0 1-8 0zM8 6H4c0 3 1.5 5 4 5M16 6h4c0 3-1.5 5-4 5M12 14v4M8 20h8"/>',
    medal:'<path d="M8 3l4 7 4-7"/><circle cx="12" cy="15" r="5"/>'
  };
  const badge=(x,on)=>`<span class="ach-b ${on?'t'+x.tier:'off'}" aria-hidden="true"><svg viewBox="0 0 24 24">${IC[x.icon]}</svg></span>`;
  const dot=s=>s.replace(/-/g,'.');
  const dday=n=>n===0?'D-DAY':n>0?'D-'+n:'D+'+(-n);

  let X=null;            // index.html이 넘겨 주는 것들
  const now=()=>ymd(new Date());
  const key=a=>'bms-ach-'+a.id;
  const readSeen=a=>{try{const v=JSON.parse(localStorage.getItem(key(a)));return Array.isArray(v)?v:null}catch(e){return null}};
  const writeSeen=(a,v)=>{try{localStorage.setItem(key(a),JSON.stringify(v))}catch(e){}};
  let fresh=new Set();   // 업적 탭을 열기 전까지 '새 업적'으로 표시

  function row(x){
    const on=!!x.at,pct=Math.round(x.v/x.goal*100);
    const st=on?`<small class="ach-at">${dot(x.at)} 달성</small>`:x.missed?'<small>이번 구간은 지났어요. 다음 대회에서 도전해요.</small>'
      :x.goal>1?`<span class="ach-p"><i><i style="width:${pct}%"></i></i><small>${x.v} / ${x.goal}</small></span>`:'';
    return `<li class="${on?'on':''}">${badge(x,on)}<div><b>${esc(x.name)}${fresh.has(x.id)?' <span class="ach-new">새 업적</span>':''}</b><span>${esc(x.how)}</span>${st}</div></li>`;
  }
  function render(a){
    const L=calc(X.S,a,now()),got=L.filter(x=>x.at),C=contestsOf(a),next=C.find(c=>c.date>=now());
    const near=L.filter(x=>!x.at&&!x.missed&&x.v>0).sort((p,q)=>q.v/q.goal-p.v/p.goal).slice(0,3);
    let h=`<div class="mcard"><h2 class="dk"><span>내 업적</span><span>${got.length} / ${L.length}</span></h2><div class="in">
      <span class="ach-p big"><i><i style="width:${Math.round(got.length/L.length*100)}%"></i></i></span>
      ${next?`<p class="ach-dd"><b>${dday(diff(now(),next.date))}</b><span>${esc(next.name||'대회')} · ${dot(next.date)}</span></p>`:''}
      ${near.length?`<p class="mgrp">곧 열리는 업적</p><ul class="ach-l">${near.map(row).join('')}</ul>`:got.length?'':'<p class="mempty">오늘 탭에서 첫 기록을 남기면 첫 업적이 열려요.</p>'}</div></div>`;
    for(const [k,t] of CH){const c=L.filter(x=>x.ch===k);if(!c.length)continue;
      h+=`<div class="mcard"><h2><span>${t}</span><span class="mbadge ${c.every(x=>x.at)?'ok':''}">${c.filter(x=>x.at).length} / ${c.length}</span></h2><div class="in"><ul class="ach-l">${c.map(row).join('')}</ul></div></div>`}
    X.$('mAch').innerHTML=h;
  }

  /* 달성 알림 (스팀처럼 한 개씩) */
  const Q=[];let busy=false;
  function pop(){
    if(busy||!Q.length)return;busy=true;const q=Q.shift(),el=document.createElement('button');
    el.type='button';el.className='ach-pop';el.innerHTML=`${badge(q.x,true)}<span><small>${q.top}</small><b>${esc(q.text)}</b></span>`;
    const end=()=>{clearTimeout(t);el.remove();busy=false;pop()},t=setTimeout(end,4500);
    el.onclick=()=>{Q.length=0;end();X.open()};
    X.$('achLive').append(el);
  }
  /* 회원 화면이 그려질 때마다 새로 열린 업적이 있는지 봅니다 */
  function check(a,tab){
    const btn=document.querySelector('#mTabs [data-mt=ach]');
    if(X.ready()&&!X.preview()){
      const got=calc(X.S,a,now()).filter(x=>x.at),seen=readSeen(a);
      const add=got.filter(x=>!seen||!seen.includes(x.id));
      if(!seen||add.length)writeSeen(a,[...(seen||[]),...add.map(x=>x.id)]);
      if(seen)add.forEach(x=>fresh.add(x.id)); // 처음 켠 날 한꺼번에 열린 업적에는 '새 업적' 표시를 붙이지 않음
      if(add.length>3)Q.push({x:add.reduce((p,q)=>q.tier>p.tier?q:p),top:'업적 달성',text:`지금까지의 기록으로 업적 ${add.length}개가 열렸어요`});
      else add.forEach(x=>Q.push({x,top:'업적 달성',text:x.name}));
      if(add.length)pop();
    }
    btn.innerHTML='업적'+(fresh.size&&tab!=='ach'?'<span class="dot" aria-label="새 업적"></span>':'');
    if(tab==='ach')render(a);
  }

  /* ---------- 트레이너: 대회 일정·결과 ---------- */
  const RES=[['','아직 / 대회 전'],['stage','무대에 섰어요'],['prize','입상했어요'],['skip','출전하지 않았어요']];
  let cAth=null;
  const cRow=c=>`<fieldset class="ach-c" data-set="${esc(c.set||'')}"><label>대회 이름<input type="text" data-c="name" maxlength="40" value="${esc(c.name||'')}" placeholder="예: 미스터코리아"></label>
    <div class="row"><label>대회 날짜<input type="date" data-c="date" value="${esc(c.date||'')}"></label><label>결과<select data-c="result">${RES.map(([v,t])=>`<option value="${v}" ${v===(c.result||'')?'selected':''}>${t}</option>`).join('')}</select></label></div>
    <button type="button" class="btn sm" data-crm>이 대회 빼기</button></fieldset>`;
  function openContests(){
    const a=X.S.athletes.find(x=>x.id===X.S.cur);if(!a)return;cAth=a.id;const C=contestsOf(a);
    X.$('cmpT').textContent=a.name+' · 대회 일정';X.$('cmpL').innerHTML=(C.length?C:[{}]).map(cRow).join('');X.$('cmpM').textContent='';X.$('cmpDlg').showModal();
  }
  async function saveContests(){
    const out=[];
    for(const f of X.$('cmpL').children){const g=k=>f.querySelector(`[data-c=${k}]`).value.trim(),c={name:g('name'),date:g('date'),result:g('result'),set:f.dataset.set||now()};
      if(!c.date){if(!c.name&&!c.result)continue;X.$('cmpM').textContent='대회 날짜를 넣어 주세요.';return}
      if(c.date>now()&&(c.result==='stage'||c.result==='prize')){X.$('cmpM').textContent='아직 지나지 않은 대회예요. 결과는 대회가 끝난 뒤 골라 주세요.';return}
      out.push(c)}
    const a=X.S.athletes.find(x=>x.id===cAth);if(!a)return;
    const {id,...rest}=a;X.$('cmpDlg').close();await X.put('athletes',id,{...rest,contests:out});
  }
  function chip(){
    const a=X.S.athletes.find(x=>x.id===X.S.cur);if(!a)return '';const n=contestsOf(a).find(c=>c.date>=now());
    return `<button class="chip add" id="cmpBtn">대회 일정${n?' · '+dday(diff(now(),n.date)):''}</button>`;
  }

  function init(x){
    X=x;
    document.body.insertAdjacentHTML('beforeend',`<div id="achLive" role="status"></div><dialog id="cmpDlg"><form method="dialog" onsubmit="return false"><h3 id="cmpT"></h3>
      <p class="note">대회 날짜를 넣으면 회원 업적에 ‘대회 여정’이 열려요. 대회가 끝나면 결과를 골라 주세요.</p><div id="cmpL"></div>
      <button type="button" class="btn" id="cmpAdd">+ 대회 추가</button><p class="note" id="cmpM" aria-live="polite"></p>
      <div class="acts"><button type="button" class="btn" id="cmpX">취소</button><button type="button" class="btn pri" id="cmpOk">저장</button></div></form></dialog>`);
    document.addEventListener('click',e=>{if(e.target.closest('#cmpBtn'))openContests();const r=e.target.closest('[data-crm]');if(r)r.closest('fieldset').remove()});
    X.$('cmpAdd').onclick=()=>X.$('cmpL').insertAdjacentHTML('beforeend',cRow({}));
    X.$('cmpX').onclick=()=>X.$('cmpDlg').close();X.$('cmpOk').onclick=saveContests;
  }
  window.BMSAch={init,check,chip,calc,leave:()=>fresh.clear()};
})();
