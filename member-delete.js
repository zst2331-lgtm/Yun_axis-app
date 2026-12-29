/* 회원 삭제 창: 기록, 체크인, 사진, 동의 기록, 기기 연결을 한 번에 지웁니다. index.html이 아래 함수를 불러 켭니다. */
window.MemberDeleteInit=function({S,$,saveUI}){
  const esc=BMS_CONSENT.esc,d=$('mdDlg');let busy=false,done=false;
  const own=(o,id)=>Object.values(o||{}).filter(x=>x&&x.ath===id).length;
  d.addEventListener('cancel',e=>{if(busy)e.preventDefault()});
  d.addEventListener('close',()=>{if(done)location.reload()}); // 남아 있던 자동 저장까지 멈추고 새로 불러옴

  function open(id){
    const a=S.athletes.find(x=>x.id===id);if(!a)return;
    const name=a.name.trim(),L=[['투약·보충제',own(S.meds,id)],['복용 체크',own(S.logs,id)],['운동',own(S.wo,id)],['매일 기록',own(S.daily,id)],['주간 체크인',own(S.chk,id)],['코칭 리포트',own(S.coach,id)],['메모',own(S.notes,id)]].filter(x=>x[1]);
    d.innerHTML=`<form method="dialog" onsubmit="return false"><h3>${esc(name)} 회원 삭제</h3>
      <p style="margin:0">이 회원의 모든 기록과 사진을 서버에서 지워요. <b>되돌릴 수 없어요.</b></p>
      <p class="note">${L.length?L.map(x=>x[0]+' '+x[1]+'건').join(' · ')+' · ':''}<span id="mdPh">사진 세는 중…</span></p>
      <p class="note">식단, 회원 코드, 동의 기록, 회원 휴대폰 연결도 함께 없어져요. 따로 저장해 둔 백업 파일이나 인스타그램에 올린 사진은 직접 지워 주세요.</p>
      <label><span>지우려면 회원 이름을 그대로 적어 주세요: <b>${esc(name)}</b></span><input type="text" id="mdName" autocomplete="off" spellcheck="false"></label>
      <p class="cerr" id="mdMsg" role="alert"></p>
      <div class="acts"><button type="button" class="btn" id="mdX">취소</button><button type="button" class="btn del" id="mdGo" disabled>전부 삭제</button></div></form>`;
    $('mdX').onclick=()=>d.close();
    $('mdName').oninput=()=>{$('mdGo').disabled=$('mdName').value.trim()!==name};
    $('mdGo').onclick=()=>run(id,name);
    d.showModal();
    OMT.countPhotos(id).then(n=>'사진 '+n+'장',()=>'사진 수를 확인하지 못했어요').then(t=>{const e=$('mdPh');if(e)e.textContent=t});
  }
  async function run(id,name){
    busy=true;['mdGo','mdX','mdName'].forEach(x=>$(x).disabled=true);$('mdMsg').textContent='';$('mdGo').textContent='지우는 중…';
    try{
      const r=await OMT.deleteMember(id);done=true;if(S.cur===id){S.cur=null;saveUI()}
      d.innerHTML=`<form method="dialog" onsubmit="return false"><h3>삭제했어요</h3><p style="margin:0">${esc(name)} 회원의 기록과 사진 ${r.photos}장을 지웠어요.</p>
        ${r.full?'':'<p class="cerr">회원 휴대폰 연결과 동의 기록은 남아 있어요. Supabase에서 consent.sql을 실행해야 함께 지울 수 있어요.</p>'}
        <div class="acts"><button type="button" class="btn pri" id="mdOk">확인</button></div></form>`;
      $('mdOk').onclick=()=>d.close();
    }catch(e){
      $('mdMsg').textContent=(e&&e.code==='photos'?'사진을 다 지우지 못해서 멈췄어요. 기록은 남아 있어요.':'다 지우지 못했어요.')+' 인터넷을 확인하고 다시 눌러 주세요.';
      ['mdGo','mdX','mdName'].forEach(x=>$(x).disabled=false);$('mdGo').textContent='전부 삭제';
    }
    busy=false;
  }
  window.MemberDelete={open};
};
