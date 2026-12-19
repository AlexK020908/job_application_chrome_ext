// Serialized into the isolated world. Return only empty fields and visible labels.
async function discover(request){
 const norm=s=>String(s||'').replace(/\s+/g,' ').replace(/[\s*✱]+$/,'').trim()
 const shown=e=>e&&e.getClientRects().length&&getComputedStyle(e).visibility==='visible'&&!e.closest('[hidden],[aria-hidden=true],[inert],form:has(input[type=password])')
 const title=e=>norm(e?.innerText||e?.textContent)
 const accessible=e=>norm(e.getAttribute('aria-label')||e.getAttribute('aria-labelledby')?.split(' ').map(id=>title(document.getElementById(id))).join(' '))
 const caption=e=>{
  const copy=e.labels?.[0]?.cloneNode(true)
  copy?.querySelectorAll('input,textarea,button,select,script,style,svg,[aria-hidden=true]').forEach(n=>n.remove())
  return title(copy)||accessible(e)
 }
 // Some form builders render the prompt and its control in sibling wrappers.
 // Stop before crossing a second question.
 function nearby(e){
  for(let node=e.parentElement,depth=0;node&&depth<5&&node!==document.body;node=node.parentElement,depth++){
   if(node.querySelectorAll('input:not([type=hidden]),textarea,select').length>1)break
   const headings=[...node.querySelectorAll('label,legend,[class*="label" i],[class*="question-title" i],h3,h4,p,strong')].filter(n=>shown(n)&&!n.contains(e)&&!n.closest('[role=listbox]'))
   const unique=[...new Set(headings.map(title).filter(Boolean))]
   if(unique.length===1)return unique[0]
   if(unique.length>1)break
  }
  return norm(e.placeholder).match(/^(type|select|enter|search|choose|start)\b/i)?'':norm(e.placeholder)
 }
 const found=[],seen=new Set()
 const blocked=/\b(consent|policy|agree|acknowledge|certify|signature|declare|password|passcode|social security|ssn|captcha|privacy|terms|attest|verification code|credit card)\b/i
 for(const el of document.querySelectorAll('input,textarea,select,button[aria-pressed]')){
  if(!shown(el)||el.matches(':disabled,[readonly],[aria-disabled=true]'))continue
  const group=el.closest('fieldset,[role=radiogroup],[role=group],.ashby-application-form-field-entry')
  const heading=group?.querySelector('legend,.ashby-application-form-question-title,:scope > label')
  const section=title(heading)||group&&accessible(group)
  const localHeading=el.parentElement?.parentElement?.querySelector(':scope > .ashby-application-form-question-title')
  let q=caption(el)||title(localHeading)||nearby(el)||section,kind=el.type,peers=[],options=[]
  const description=title(group?.querySelector('.ashby-application-form-question-description')).slice(0,450)
  if(el.matches('button[aria-pressed]')){
   if(!group||seen.has(group))continue
   peers=[...group.querySelectorAll('button[aria-pressed]')].filter(shown)
   if(peers.length!==2||peers.some(n=>n.getAttribute('aria-pressed')!=='false'||n.disabled||n.type==='submit'&&n.form))continue
   options=peers.map(title)
   if(!options.every(v=>/^(yes|no)$/i.test(v)))continue
   seen.add(group);kind='buttons';q=section
  }else if(kind==='radio'||kind==='checkbox'){
   if(!group||seen.has(group))continue
   peers=[...group.querySelectorAll('input[type='+kind+']')]
   if(peers.length<2||peers.some(n=>n.checked||n.disabled))continue
   seen.add(group);options=peers.map(caption);q=section
  }else{
   if(!['text','url','tel','number','email','date','month','textarea','select-one'].includes(kind))continue
   if(el.value.trim()&&!(kind==='select-one'&&el.selectedOptions[0]?.disabled&&/^select|^choose/i.test(el.selectedOptions[0].text)))continue
   if(el.matches('[role=combobox]')){
    if(el.closest('.select__control')?.querySelector('.select__single-value,.select__multi-value'))continue
    kind='search'
   }
   if(kind==='select-one')options=[...el.options].filter(o=>o.value&&!o.disabled).map(o=>norm(o.text))
  }
  if(!q||blocked.test(q)||q.length>500||options.length>250||options.some(o=>!o)||new Set(options).size!==options.length)continue
  const id=el.id||group?.getAttribute('data-field-entry-id')||el.name||''
  const key=JSON.stringify([q,kind,options,description,id])
  const hints=norm([el.autocomplete,el.name,el.id].filter(Boolean).join(' ')).slice(0,160)
  found.push({key,q,kind,options,description,hints,el,peers})
 }
 if(!request)return {url:location.href,title:document.title,fields:found.filter(f=>found.filter(x=>x.key===f.key).length===1).map(({el,peers,...f})=>f)}
 if(location.href!==request.url)return 'Page changed'
 const hits=found.filter(f=>f.key===request.key)
 if(hits.length!==1)return 'Already answered or changed'
 const {el,kind,options,peers,q}=hits[0],value=request.value.trim()
 if(!value||options.length&&!options.includes(value))return 'Check answer'
 if(peers.length){
  const target=peers[options.indexOf(value)]
  target.click()
  await new Promise(r=>setTimeout(r,120))
  return target.checked||target.getAttribute('aria-pressed')==='true'?'Filled':'Check on page'
 }
 const proto=kind==='select-one'?HTMLSelectElement.prototype:kind==='textarea'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype
 const set=v=>Object.getOwnPropertyDescriptor(proto,'value').set.call(el,v)
 if(el.maxLength>0&&value.length>el.maxLength)return 'Too long'
 if(kind==='search'){
  el.focus()
  for(const type of ['mousedown','mouseup'])el.dispatchEvent(new MouseEvent(type,{bubbles:true,cancelable:true}))
 }
 set(kind==='select-one'?[...el.options].find(o=>!o.disabled&&o.value&&norm(o.text)===value).value:value)
 const decimal=kind==='number'&&!el.hasAttribute('step')&&el.validity.stepMismatch&&!el.validity.rangeOverflow&&!el.validity.rangeUnderflow
 if(!el.value||!el.validity.valid&&!decimal){set('');return 'Check format'}
 el.dispatchEvent(new Event('input',{bubbles:true}))
 if(kind==='search'){
  for(let i=0;i<40;i++){
   await new Promise(r=>setTimeout(r,100))
   const list=document.getElementById(el.getAttribute('aria-controls')||el.getAttribute('aria-owns')||'')||el.parentElement.querySelector('[role=listbox]')
   if(!list)continue
   const choices=[...list.querySelectorAll('[role=option]')].filter(n=>shown(n)&&!n.matches('[aria-disabled=true]'))
   const name=n=>norm(n.innerText.split('\n')[0]).toLowerCase()
   let matches=choices.filter(n=>name(n)===value.toLowerCase())
   if(!matches.length&&/field of study|discipline|major/i.test(q)&&value.length>=4){
    matches=choices.filter(n=>/^stem\b/.test(name(n))&&name(n).includes(value.toLowerCase()))
   }
   if(matches.length===1){
    const expected=name(matches[0])
    matches[0].click()
    await new Promise(r=>setTimeout(r,200))
    if(el.matches('.ashby-application-form-input-autocomplete')){
     el.blur()
     await new Promise(r=>setTimeout(r,100))
     return el.value.toLowerCase()===expected?'Filled':'Check on page'
    }
    return 'Verify selection'
   }
  }
  if(el.value===value){set('');el.dispatchEvent(new Event('input',{bubbles:true}))}
  el.blur()
  return 'Select manually'
 }
 el.dispatchEvent(new Event('change',{bubbles:true}))
 await new Promise(r=>setTimeout(r,100))
 if(decimal&&el.value&&!el.validity.valid)return 'Check decimal on page'
 return el.value?'Filled':'Check on page'
}
