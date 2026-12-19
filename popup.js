const $=id=>document.getElementById(id)
$('manage').onclick=()=>chrome.runtime.openOptionsPage()
async function init(){
 const [tab]=await chrome.tabs.query({active:true,currentWindow:true})
 const {jobs=[],profile={},resume}=await chrome.storage.local.get(['jobs','profile','resume'])
 const pending=jobs.filter(j=>!j.done)
 const current=pending.find(j=>j.url===tab.url)
 const next=pending.find(j=>j!==current)
 $('queue').textContent=pending.length+' pending · '+(jobs.length-pending.length)+' applied'
 $('next').hidden=!next
 $('next').onclick=()=>chrome.tabs.create({url:next.url})
 $('done').hidden=!current
 $('done').onclick=async()=>{
  current.done=true
  await chrome.storage.local.set({jobs})
  location.reload()
 }
 const ready=Object.values(profile).some(Boolean)
 $('title').textContent=ready?'Ready to fill':'Set up your profile'
 $('summary').textContent=ready?'Use on trusted job forms only. Check all answers before submitting.':'Save your information once to reuse it across applications.'
 if(!ready)$('fill').textContent='Set up profile'
 $('attach').hidden=!resume
 if(resume)$('attach').textContent='Attach '+resume.name
 async function run(data){
  try{
   if(!tab.url?.startsWith('https://'))throw Error()
   const [{result}]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:applyFields,args:[data]})
   $('message').textContent=result
  }catch{$('message').textContent='Open the application directly in an HTTPS tab and try again. Embedded or restricted pages may require manual entry.'}
 }
 $('fill').onclick=()=>ready?run({profile}):chrome.runtime.openOptionsPage()
 $('attach').onclick=()=>run({resume})
}
init()

function applyFields({profile,resume}){
 const clean=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim().replace(/ (required|optional)$/,'')
 function label(el){
  const ids=(el.getAttribute('aria-labelledby')||'').split(' ')
  const wrapper=el.labels?.[0]?.cloneNode(true)
  wrapper?.querySelectorAll('input,select,textarea,button').forEach(node=>node.remove())
  const explicit=wrapper?.textContent.trim()||el.getAttribute('aria-label')||ids.map(id=>document.getElementById(id)?.innerText).join(' ').trim()
  return clean(explicit||el.name||el.id||el.placeholder)
 }
 function fire(el){
  for(const type of ['input','change'])el.dispatchEvent(new Event(type,{bubbles:true}))
 }
 if(resume){
  const targets=[...document.querySelectorAll('input[type=file]')].filter(el=>!el.disabled&&/^(upload |attach |your )?(resume|cv|resume cv|cv resume|curriculum vitae)( file)?$/.test(label(el)))
  if(targets.length!==1||targets[0].files.length)return 'Choose your résumé manually. No single empty résumé field was identified.'
  const transfer=new DataTransfer()
  transfer.items.add(new File([Uint8Array.from(atob(resume.base64),c=>c.charCodeAt(0))],resume.name,{type:resume.type}))
  targets[0].files=transfer.files
  fire(targets[0])
  return 'Résumé sent to the file field. Check that the site accepted it.'
 }
 const rules={
 first:/^(legal )?(first name|firstname|given name)$/,
 last:/^(legal )?(last name|lastname|family name|surname)$/,
 full:/^(name|full name|legal name|full legal name|your name|candidate name)$/,
 email:/^(e ?mail( address)?|confirm email|personal email)$/,
 phone:/^(phone|telephone|mobile|cell|mobile phone|cell phone|primary phone)( number)?$/,
 city:/^(city|town|current city|city town)$/,
 state:/^(state|province|state province|state or province)$/,
 zip:/^(zip|zip code|postal code|postcode|zip postal code)$/,
 country:/^(country|country of residence|country region)$/,
 linkedin:/^linked ?in( profile)?( link| url)?$/,
 github:/^git ?hub( profile)?( link| url)?$/,
 website:/^(website|personal website|portfolio|portfolio website)( link| url)?$/,
 company:/^current (company|employer)$/,title:/^current (job )?title$/,
 school:/^(school|university|college|school or university|school university)$/,
 degree:/^degree$/,major:/^(major|field of study)$/
 }
 if(profile.first&&profile.last)profile.full=profile.first+' '+profile.last
 let count=0
 const review=new Set()
 for(const el of document.querySelectorAll('input,select,textarea')){
  if(el.matches(':disabled,[readonly],[aria-hidden=true]')||!el.getClientRects().length||getComputedStyle(el).visibility!=='visible')continue
  const key=label(el).replace(/^(job application |applicant |candidate )/,'')
  if(el.required&&!el.validity.valid)review.add(key||'unlabelled field')
  if(el.value.trim()||!['text','tel','email','url','select-one'].includes(el.type)||el.matches('[role=combobox],[list]'))continue
  const k=Object.keys(rules).find(k=>rules[k].test(key))
  if(!k||!profile[k])continue
  let value=profile[k]
  if(el.type==='select-one'){
   const match=[...el.options].filter(o=>!o.disabled&&o.value&&[o.text,o.value].some(v=>clean(v)===clean(value)))
   if(match.length!==1)continue
   value=match[0].value
  }else if(el.maxLength>=0&&value.length>el.maxLength)continue
  const proto=el.type==='select-one'?HTMLSelectElement.prototype:HTMLInputElement.prototype
  const setter=Object.getOwnPropertyDescriptor(proto,'value').set
  setter.call(el,value)
  if(!el.validity.valid){setter.call(el,'');continue}
  fire(el)
  if(el.value){count++;review.delete(key)}
 }
 return 'Filled '+count+' fields. Review all steps and submit manually.'+(review.size?'\nCheck required fields including '+[...review].slice(0,6).join(', ')+'.':'')+(document.querySelector('iframe')?'\nEmbedded forms may need to be opened separately.':'')
}
