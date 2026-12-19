const $=id=>document.getElementById(id)
$('manage').onclick=()=>chrome.runtime.openOptionsPage()
async function init(){
 const [tab]=await chrome.tabs.query({active:true,currentWindow:true})
 // Rebuild the whole popup so fill and attachment actions follow the queue too.
 async function stillCurrent(){
  const [active]=await chrome.tabs.query({active:true,currentWindow:true})
  if(active?.id===tab.id&&active.url===tab.url&&!active.pendingUrl)return true
  location.reload()
  return false
 }
 chrome.tabs.onActivated?.addListener(info=>{
  if(info.windowId===tab.windowId&&info.tabId!==tab.id)location.reload()
 })
 chrome.tabs.onUpdated?.addListener((id,change)=>{
  if(id===tab.id&&(change.url||change.status==='complete'))stillCurrent()
 })
 const {jobs=[],profile={},resume,resumes,transcript}=await chrome.storage.local.get(['jobs','profile','resume','resumes','transcript'])
 $('review').onclick=async()=>{
  if(!tab.url?.startsWith('https://')){$('message').textContent='Open an HTTPS application first.';return}
  try{
   const dest=await destination()
   chrome.tabs.create({url:chrome.runtime.getURL('review.html#'+tab.id+(dest.documentIds?':'+dest.documentIds[0]:''))})
  }catch(err){frameHelp(err)}
 }
 const target=$('jobTarget'),done=$('done')
 const pageKey=jobKey(tab.url)
 const slot='job:'+tab.id
 let binding=(await chrome.storage.session?.get(slot))?.[slot]
 async function remember(key){
  binding=key?{key,page:pageKey}:null
  await chrome.storage.session?.set({[slot]:binding})
 }
 const initial=queueKey(jobs,pageKey,binding)
 if(pageKey)await remember(jobs.some(j=>jobKey(j.url)===initial)?initial:null)
 function renderQueue(list,selected=queueKey(list,pageKey,binding)){
  list=uniqueJobs(list)
  const currentKey=queueKey(list,pageKey,binding)
  const redirected=currentKey!==pageKey
  const pending=list.filter(j=>!j.done)
  const current=list.find(j=>jobKey(j.url)===currentKey)
  const chosen=list.find(j=>jobKey(j.url)===selected)
  const next=nextPending(list,selected)
  $('next').hidden=!next
  $('next').disabled=false
  $('next').onclick=async()=>{
   $('next').disabled=true
   done.disabled=true
   try{
    if(!await stillCurrent())return
    const {jobs:latest=[]}=await chrome.storage.local.get('jobs')
    const job=nextPending(latest,selected)
    if(job){
     await openQueuedJob(job.url)
     await stillCurrent()
    }
    else renderQueue(latest,selected)
   }catch{
    $('queue').textContent='Could not open the next job. Try again.'
    $('next').disabled=false
    done.disabled=!selected
   }
  }
  target.hidden=(!redirected&&!!current)||(!pending.length&&!chosen)
  target.replaceChildren(new Option(pageKey?'Add this page as applied':'Choose a queued job',pageKey))
  for(const job of pending)target.add(new Option(job.url,jobKey(job.url)))
  if(chosen?.done)target.add(new Option(chosen.url,selected))
  target.value=selected
  target.onchange=()=>renderQueue(list,target.value)
  done.disabled=!selected
  done.classList.toggle('applied',!!chosen?.done)
  done.textContent=chosen?.done?'Applied ✓ · Undo':'Mark applied'
  $('jobStatus').textContent=chosen
   ?'Job '+(list.indexOf(chosen)+1)+' of '+list.length+' · '+(chosen.done?'Applied ✓':'Pending')
   :pageKey?'This page is outside your queue':'Choose a queued job'
  $('jobStatus').title=chosen?.url||tab.url||''
  $('queue').textContent=pending.length+' pending · '+(list.length-pending.length)+' applied'+
   (!current&&currentKey&&!pending.length?' · Adds this page to your queue':'')
  done.onclick=async()=>{
   done.disabled=true
   $('next').disabled=true
   try{
    if(!await stillCurrent())return
    const {jobs:latest=[]}=await chrome.storage.local.get('jobs')
    const matches=latest.filter(j=>jobKey(j.url)===selected)
    if(matches.length){
     for(const item of matches)item.done=!chosen?.done
    }else if(selected===pageKey&&pageKey&&!chosen){
     latest.push({url:tab.url,done:true})
    }else return renderQueue(latest)
    await chrome.storage.local.set({jobs:latest})
    if(pageKey)await remember(selected)
    renderQueue(latest,selected)
   }catch{
    $('queue').textContent='Could not save. Try again.'
    done.disabled=false
    $('next').disabled=false
   }
  }
 }
 renderQueue(jobs)
 chrome.storage.onChanged?.addListener((changes,area)=>{
  if(area==='local'&&changes.jobs)renderQueue(changes.jobs.newValue||[])
 })
 const ready=Object.values(profile).some(Boolean)
 $('title').textContent=ready?'Ready to fill':'Set up your profile'
 $('summary').textContent=ready?'Use on trusted job forms only. Check all answers before submitting.':'Save your information once to reuse it across applications.'
 const permission={origins:['https://job-boards.greenhouse.io/*']}
 const enable=$('enableFrame')
 const direct=$('standalone')
 function offerDirect(frame){
  if(!frame||!/^\d+$/.test(frame.id)||!/^[-\w]+$/.test(frame.board))return
  const url=new URL('https://job-boards.greenhouse.io/embed/job_app')
  url.searchParams.set('for',frame.board)
  url.searchParams.set('token',frame.id)
  direct.hidden=false
  direct.onclick=()=>openQueuedJob(url.href)
 }
 const activeUrl=new URL(tab.url||'about:blank')
 if(['tower-research.com','www.tower-research.com'].includes(activeUrl.hostname)){
  offerDirect({board:'towerresearchcapital',id:activeUrl.searchParams.get('gh_jid')})
 }
 const inspect=async()=>{
  if(!tab.url?.startsWith('https://')||!chrome.permissions)return null
  const [top]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>{
   const frame=document.querySelector('iframe#grnhse_iframe,iframe[src^="https://job-boards.greenhouse.io/embed/job_app"]')
   if(!frame){
    const id=new URL(location.href).searchParams.get('gh_jid')
    const script=document.querySelector('script[src*="greenhouse.io/embed/job_board/js"]')
    if(id&&script)return {id,board:new URL(script.src).searchParams.get('for'),loading:true}
    return document.querySelector('#grnhse_app')&&id?'loading':null
   }
   const u=new URL(frame.src,location.href)
   if(u.origin!=='https://job-boards.greenhouse.io'||u.pathname!=='/embed/job_app')return null
   const id=u.searchParams.get('token'),board=u.searchParams.get('for')
   const expected=new URL(location.href).searchParams.get('gh_jid')
   if(!board||!id||expected&&id!==expected)return 'loading'
   return {id,board}
  }})
  return top.result
 }
 function frameHelp(err){
  const reason=err?.message||'The form did not respond.'
  $('message').textContent=reason+(!direct.hidden?' Use “Open form in a new tab”, then click Fill this page there.':'')
 }
 async function destination(){
  const frame=await inspect()
  if(!frame)return {tabId:tab.id}
  offerDirect(frame)
  if(frame==='loading'||frame.loading)throw Error('The embedded form is still loading.')
  if(!await chrome.permissions.contains(permission)){enable.hidden=false;throw Error('Greenhouse access is off.')}
  // Probe metadata only. Profile data and files go to exactly one matching document.
  const probes=await chrome.scripting.executeScript({target:{tabId:tab.id,allFrames:true},func:(id,board)=>{
   const u=new URL(location.href)
   return window!==top&&u.origin==='https://job-boards.greenhouse.io'&&u.pathname==='/embed/job_app'&&
    u.searchParams.get('token')===id&&u.searchParams.get('for')===board&&!!document.querySelector('form.application--form')
  },args:[frame.id,frame.board]})
  const hits=probes.filter(p=>p.result===true&&p.documentId)
  if(hits.length!==1)throw Error('Chrome could not identify one accessible application frame.')
  return {tabId:tab.id,documentIds:[hits[0].documentId]}
 }
 enable.onclick=async()=>{
  if(await chrome.permissions.request(permission)){
   enable.hidden=true
   $('message').textContent='Enabled. Click Fill this page.'
  }else $('message').textContent='Chrome needs Greenhouse access to fill this embedded form.'
 }
 inspect().then(async frame=>{
  if(!frame)return
  offerDirect(frame)
  if(frame==='loading'||frame.loading)return frameHelp(Error('The embedded form is still loading.'))
  enable.hidden=await chrome.permissions.contains(permission)
  $('summary').textContent=enable.hidden?'Embedded Greenhouse application · '+frame.board:'Open the form separately and use Fill this page there, or enable access to fill it here.'
 }).catch(frameHelp)
 if(!ready)$('fill').textContent='Set up profile'
 const docs=resumes??(resume?[resume]:[])
 $('picker').hidden=!docs.length
 $('choice').add(new Option('Choose a résumé…',''))
 docs.forEach((d,i)=>$('choice').add(new Option(d.label||d.name,String(i))))
 $('choice').onchange=()=>{
  $('attach').disabled=$('choice').value===''
  $('message').textContent=''
 }
 async function run(data){
  $('message').textContent=data.profile?'Filling fields and checking dropdowns…':'Checking file field…'
  $('fill').disabled=true
  try{
   if(!tab.url?.startsWith('https://'))throw Error()
   const dest=await destination()
   const [{result,documentId}]=await chrome.scripting.executeScript({target:dest,func:applyFields,args:[data]})
   if(!result)throw Error('Autofill stopped before returning a result.')
   $('message').textContent=result
   if(data.profile&&documentId){
    try{
     const extra=await adaptPage(tab.id,documentId,data.profile)
     if(extra){
      const base=Number(result.match(/Filled (\d+)/)?.[1]||0)
      $('message').textContent='Filled '+(base+extra)+' fields, including '+extra+' adaptive matches. Check remaining questions before submitting.'
     }
    }catch{$('message').textContent=result+' Additional matching stopped. Try Review remaining questions.'}
   }
  }catch(err){frameHelp(err)}
  finally{$('fill').disabled=false}
 }
 $('fill').onclick=()=>{
  if(!ready)return chrome.runtime.openOptionsPage()
  const values={...profile}
  if(!/^https:\/\/(?:[a-z0-9-]+\.)*greenhouse\.(io|eu)\//i.test(tab.url||'')){
   for(const key of ['diGender','diOrientation','diDisability','diRace'])delete values[key]
  }
  return run({profile:values})
 }
 $('transcriptSetup').onclick=()=>chrome.tabs.create({url:chrome.runtime.getURL('dashboard.html#academic')})
 if(transcript){
  $('transcriptSetup').textContent='Manage transcript'
  $('attachTranscript').hidden=false
  $('attachTranscript').textContent='Attach transcript · '+transcript.name
  $('attachTranscript').onclick=()=>run({transcript})
 }
 $('attach').onclick=()=>{const selected=docs[$('choice').value];if(selected)run({resume:selected})}
}
init()

async function applyFields({profile,resume,transcript}){
 // Chrome serializes this function. Keep the adapters inside it.
 const host=location.hostname
 const domain=d=>host===d||host.endsWith('.'+d)
 const wd=domain('myworkdayjobs.com')||domain('myworkdaysite.com')||
   !!document.querySelector('[data-automation-id="legalNameSection_firstName"],[data-automation-id="jobApplicationPage"]')
 const gh=domain('greenhouse.io')||domain('greenhouse.eu')||
   !!document.querySelector('#grnhse_app form,form#application_form [name="job_application[first_name]"]')
 const lever=domain('lever.co')||!!document.querySelector('form#application-form .application-question input[name="org"]')
 const platform=wd?'Workday':gh?'Greenhouse':lever?'Lever':domain('ashbyhq.com')?'Ashby':''
 const prefix=platform?platform+' · ':''
 const automation=el=>el.getAttribute('data-automation-id')||''
 const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
 const visible=el=>el.isConnected&&!el.matches(':disabled,[readonly],[aria-disabled=true]')&&
   !el.closest('[hidden],[aria-hidden=true],[inert]')&&el.getClientRects().length&&getComputedStyle(el).visibility==='visible'
 const workday={
  legalNameSection_firstName:'first',legalNameSection_lastName:'last',
  email:'email',emailAddress:'email',phoneNumber:'phone',
  addressSection_addressLine1:'address1',addressSection_addressLine2:'address2',
  addressSection_city:'city',addressSection_postalCode:'zip',addressSection_countryRegion:'state',
  countryDropdown:'country',addressSection_country:'country'
 }
 const greenhouse={first_name:'first',last_name:'last',email:'email',phone:'phone',location:'location',
   job_application_location:'location',applicant_location:'location',candidate_location:'location'}
 const leverKeys={name:'full',email:'email',phone:'phone',org:'company',location:'location',current_location:'location',
  'urls[LinkedIn]':'linkedin','urls[GitHub]':'github','urls[Portfolio]':'website','urls[Other website]':'website'}
 // Fallback for single-school forms without a Greenhouse education container.
 const education={'school--0':'school','degree--0':'degree','discipline--0':'major',
  'start-month--0':'eduStartMonth','start-year--0':'eduStartYear',
  'end-month--0':'eduEndMonth','end-year--0':'eduEndYear'}
 function mapped(el){
  if(wd){
   const id=automation(el)
   if(/^workExperience(?:-?1)?--(company|jobTitle)$/.test(id)){
    const suffix=id.split('--')[1]
    const current=document.querySelector('input[data-automation-id="'+id.split('--')[0]+'--currentlyWorkHere"]:checked')
    if(current&&document.querySelectorAll('input[data-automation-id$="--'+suffix+'"]').length===1)
     return suffix==='company'?'company':'title'
   }
   if(Object.hasOwn(workday,id))return workday[id]
  }
  if(gh){
   if(Object.hasOwn(education,el.id))return education[el.id]
   if(el.id==='country'&&el.getAttribute('role')==='combobox'&&document.querySelector('#phone'))return 'phoneCountry'
   if(el.id==='candidate-location')return 'location'
   const name=el.name.match(/^job_application\[(\w+)\]$/)?.[1]||el.name
   for(const id of [el.id,name])if(Object.hasOwn(greenhouse,id))return greenhouse[id]
  }
  if(lever&&Object.hasOwn(leverKeys,el.name))return leverKeys[el.name]
 }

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
 function isResume(el){
  if(gh&&[el.id,el.name].some(s=>['resume','job_application_resume','job_application[resume]'].includes(s)))return true
  if(lever&&el.name==='resume')return true
  if(wd&&el.closest('[data-automation-id="resumeUpload"],[data-automation-id="resumeSection"],[data-automation-id="resumeUploadSection"]')&&!/cover|letter/.test(label(el)))return true
  return /^(upload |attach |your )?(resume|cv|resume cv|cv resume|curriculum vitae)( file)?$/.test(label(el))
 }
 function uploadLabel(el){
  const group=el.closest('.file-upload,[role=group],fieldset')
  const id=group?.getAttribute('aria-labelledby')
  return clean((id&&document.getElementById(id)?.textContent)||group?.querySelector('.upload-label,legend')?.textContent||label(el))
 }
 if(resume||transcript){
  const doc=transcript||resume
  const kind=transcript?'Transcript':'Résumé'
  const targets=[...document.querySelectorAll('input[type=file]')].filter(el=>{
   if(el.matches(':disabled'))return false
   const text=uploadLabel(el)
   if(transcript)return /^(?:(?:upload|attach|your|academic|college|university|unofficial|school|latest|most recent) )*transcripts?(?: file| pdf)?$/.test(text)&&!/resume|cover|cv\b/.test(clean(el.id+' '+el.name+' '+label(el)))
   return !/transcript/.test(text)&&isResume(el)
  })
  if(targets.length!==1||targets[0].files.length)return kind+' must be attached manually. No single empty matching field was identified.'
  const transfer=new DataTransfer()
  transfer.items.add(new File([Uint8Array.from(atob(doc.base64),c=>c.charCodeAt(0))],doc.name,{type:doc.type}))
  targets[0].files=transfer.files
  fire(targets[0])
  return prefix+kind+' sent to the file field. Check that the site accepted it.'
 }
 function screening(key){
  const normalize=s=>clean(s).replace(/\b(u s a|u s|usa|us|united states of america)\b/g,'united states')
  const question=normalize(key)
  const country=normalize(profile.workCountry)
  if(country==='united states'&&/^will you now or in the future require sponsorship for employment visa status e g h ?1 ?b status$/.test(question))return 'sponsor'
  if(country){
   const suffix=' in the '+country
   const q=question.replace(' in '+country,suffix)
   if(q.endsWith(suffix)){
    const prompt=q.slice(0,-suffix.length)
    if(/^are you (currently )?(legally )?authorized to work$/.test(prompt))return 'authorized'
    if(/^(do|will) you (now or in the future )?(require|need) (employment |visa |employment visa |immigration )?sponsorship( now or in the future)?( to work)?$/.test(prompt))return 'sponsor'
    if(/^(what is your )?(current )?work authorization type$/.test(prompt))return 'authType'
   }
  }
 }
 const rules={
 universityDates:/^start month year of university and end month year of university$/,
 languages:/^preferred programming languages?( s)?$/,
 location:/^where are you currently located$/,
 noOffer:/^do you currently have an offer if so what is your deadline to make a decision by$/,
 source:/^how did you hear about (us|this (job|role|position|opportunity)|[a-z0-9 ]{1,75})$/,
 sourceDetail:/^please share additional detail for each option you selected above$/,
 offers:/^do you have any outstanding offers or deadlines$/,
 recentGpa:/^(please list your )?current or most recent gpa$/,
 gpaScale:/^(please specify the )?gpa scale$/,
 graduation:/^(expected |anticipated )?(graduation date|date of graduation|graduation month year)$/,
 graduationYear:/^(expected |anticipated )?(graduation year|year of graduation)$/,
 undergradGpa:/^(undergraduate|undergrad|bachelor s) gpa$/,
 gpa:/^(current |cumulative )?gpa$/,
 experience:/^(previous work experience|prior work experience|work experience summary|professional experience summary)$/,
 relocate:/^(are you (willing|open) to relocate|willing to relocate|willingness to relocate)$/,
 salary:/^(expected |desired |minimum )?hourly (rate|pay|wage|compensation)( usd)?$/,
 start:/^(earliest (possible )?start date|available start date|date available to start|when can you start)$/,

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
 github:/^(your )?git ?hub( profile)?( link| url)?$/,
 proudProject:/^what are you most proud of building( feel free to share a link or demo)?$/,
 website:/^(website|personal website|portfolio|portfolio website)( link| url)?$/,
 company:/^current (company|employer)$/,title:/^current (job )?title$/,
 school:/^(school|university|college|school or university|school university|current university)$/,
 degree:/^degree$/,major:/^(major|majors|major s|field of study)$/
 }
 if(profile.first&&profile.last)profile.full=profile.first+' '+profile.last
 // Only choose a single exact match in a list belonging to the current control.
 const survey=new Map([['gender','diGender'],['sexual orientation','diOrientation'],
  ['disability','diDisability'],['race ethnicity','diRace'],['race and ethnicity','diRace']])
 const surveyFields=new Set(survey.values())
 const decline=/^(i )?(don t wish to answer|do not wish to answer|prefer not to (say|answer|disclose)|decline to (answer|self identify|disclose))$/
 function matchesOption(text,value,k){
  const a=clean(text),b=clean(value)
  if(surveyFields.has(k))return a===b||(decline.test(b)&&decline.test(a))
  if(a===b)return true
  if(k==='source'&&/^linked ?in$/.test(b))return /^(online )?linked ?in( specify whether job post employee post or direct message| job post| jobs)?$/.test(a)
  if(k==='school'&&b.endsWith(' university')&&profile.city&&a===b+' in the city of '+clean(profile.city))return true
  if(k==='phoneCountry')return clean(text.split('+')[0])===b
  if(k==='location'&&profile.city&&profile.state&&profile.country){
   const parts=text.split(',').map(clean)
   const sameCity=parts[0]===clean(profile.city)||parts[0]===clean(profile.city)+' city'
   return parts.length===3&&sameCity&&parts[1]===clean(profile.state)&&
    (parts[2]===clean(profile.country)||(clean(profile.country)==='united states'&&['united states of america','usa'].includes(parts[2])))
  }
  return false
 }
 async function choose(el,value,k){
  const button=el.tagName==='BUTTON'
  if(button){
   if(el.type==='submit'||!['','select','select one','choose one'].includes(clean(el.innerText)))return false
   el.click()
  }else{
   const box=el.closest('[class*="control"],[class*="Control"]')
   if(!box||box.querySelector('[class*="singleValue"],[class*="single-value"],[class*="multiValue"],[class*="multi-value"]')||
      !box.querySelector('[class*="placeholder"],[class*="Placeholder"]'))return false
   el.scrollIntoView({block:'center'})
   el.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,cancelable:true,button:0}))
   el.focus()
   el.dispatchEvent(new MouseEvent('mouseup',{bubbles:true,cancelable:true,button:0}))
   await wait(150)
   if(!surveyFields.has(k)){
    const query=k==='degree'?value.replace(/’/g,"'"):value
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,query)
    el.dispatchEvent(new Event('input',{bubbles:true}))
   }
  }
  for(let i=0;i<35;i++){
   await wait(100)
   const id=el.getAttribute('aria-controls')||el.getAttribute('aria-owns')
   const list=id?document.getElementById(id):el.parentElement?.querySelector('[role=listbox]')
   if(!list)continue
   const matches=[...list.querySelectorAll('[role=option]')].filter(o=>visible(o)&&matchesOption(o.innerText,value,k))
   const exact=matches.filter(o=>clean(o.innerText)===clean(value))
   const options=exact.length?exact:matches
   if(options.length===1){
    options[0].click()
    await wait(100)
    if(button)return clean(el.innerText)===clean(value)
    const control=el.closest('[class*="control"],[class*="Control"]')
    const selected=control?.querySelector('[class*="singleValue"],[class*="single-value"],[class*="multiValue"],[class*="multi-value"]')
    if(k==='source'&&selected)el.blur()
    return !!selected&&(!surveyFields.has(k)||matchesOption(selected.innerText,value,k))
   }
  }
  if(button&&el.getAttribute('aria-expanded')==='true')el.click()
  else if(!button){
   if(el.value===value||(k==='degree'&&el.value===value.replace(/’/g,"'"))){
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'')
    el.dispatchEvent(new Event('input',{bubbles:true}))
   }
   el.blur()
  }
  return false
 }
 function addDates(record){
 for(const [date,key] of [[record.educationStart,'eduStart'],[record.graduation,'eduEnd']]){
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(date))continue
  record[key+'Year']=date.slice(0,4)
  record[key+'Month']=new Date(date+'-01T12:00:00Z').toLocaleString('en-US',{month:'long',timeZone:'UTC'})
 }
 }
 addDates(profile)
 if(profile.eduStartYear&&profile.eduEndYear)profile.universityDates=profile.educationStart.split('-').reverse().join('/')+' – '+profile.graduation.split('-').reverse().join('/')
 if(profile.offers==='No')profile.noOffer='No'
 if(profile.graduation)profile.graduationYear=profile.graduation.slice(0,4)
 let count=0
 const review=new Set()
 const ashby=domain('ashbyhq.com')
 const ashbyRow='.ashby-application-form-input-education-entry'
 function schoolName(s){
  return clean(s).replace(/^the /,'').replace(/ in the city of new york$/,'')
 }
 function ashMatch(text,value,type){
  const a=clean(text),b=clean(value)
  if(type==='school')return schoolName(text)===schoolName(value)
  if(a===b)return true
  if(type==='major')return b.length>=4&&(' '+a+' ').includes(' '+b+' ')&&/^(stem|science technology|engineering) /.test(a)
  if(type==='location')return a.replace(/^new york city /,'new york ')===b.replace(/^new york city /,'new york ')
  return false
 }
 async function ashSearch(input,value,type){
  if(!value||!visible(input)||input.value.trim())return false
  const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set
  input.focus()
  setter.call(input,value)
  input.dispatchEvent(new Event('input',{bubbles:true}))
  for(let i=0;i<40;i++){
   await wait(100)
   const list=document.getElementById(input.getAttribute('aria-controls')||'')
   if(!list)continue
   const options=[...list.querySelectorAll('[role=option]')].filter(o=>visible(o)&&!o.matches('[aria-disabled=true]'))
   const name=o=>o.innerText.split('\n')[0].trim()
   const exact=options.filter(o=>clean(name(o))===clean(value))
   const matches=exact.length?exact:options.filter(o=>ashMatch(name(o),value,type))
   if(matches.length!==1)continue
   const selected=name(matches[0])
   matches[0].click()
   await wait(160)
   input.blur()
   await wait(80)
   return input.getAttribute('aria-expanded')!=='true'&&clean(input.value)===clean(selected)
  }
  if(input.value===value){
   setter.call(input,'')
   input.dispatchEvent(new Event('input',{bubbles:true}))
  }
  input.blur()
  return false
 }
 if(ashby){
  const educationBox=document.querySelector('[data-field-path="_systemfield_education_history"]')
  if(educationBox){
   const entries=()=>[...educationBox.querySelectorAll(ashbyRow)].filter(visible)
   const school=row=>row.querySelector('input[role=combobox]')
   const degree=row=>row.querySelector('input[id$="-degree"]')
   const records=[profile,{school:profile.school2,degree:profile.degree2}]
   for(const record of records){
    if(!record.school)continue
    let row=entries().find(r=>schoolName(school(r)?.value)===schoolName(record.school))
    if(!row){
     row=entries().find(r=>school(r)&&!school(r).value&&(!degree(r)?.value||clean(degree(r).value)===clean(record.degree)))
     if(!row){
      const add=[...educationBox.querySelectorAll('button')].find(b=>visible(b)&&clean(b.innerText)==='add education')
      const size=entries().length
      if(!add||entries().some(r=>!school(r)?.value)){review.add('education');break}
      add.click()
      for(let i=0;i<25&&entries().length===size;i++)await wait(80)
      row=entries().find(r=>school(r)&&!school(r).value&&!degree(r)?.value)
     }
     if(!row||!await ashSearch(school(row),record.school,'school')){review.add('school');break}
     count++
    }
    const field=degree(row)
    if(field&&visible(field)&&!field.value&&record.degree){
     Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(field,record.degree)
     fire(field)
     if(field.value===record.degree)count++
    }
   }
  }
  for(const input of document.querySelectorAll('input[role=combobox]')){
   if(!visible(input)||input.value||input.closest(ashbyRow))continue
   const group=input.closest('fieldset,.ashby-application-form-field-entry')
   const prompt=clean(group?.querySelector('legend,.ashby-application-form-question-title')?.innerText||label(input))
   let value,type
   if(group?.dataset.fieldPath==='_systemfield_location'||/^(current )?location$/.test(prompt)){
    type='location'
    value=profile.location||(profile.city&&[profile.city,profile.state,profile.country].filter(Boolean).join(', '))
   }else if(/field of study|academic discipline|^major$/.test(prompt)){
    type='major'
    value=/undergraduate|bachelor/.test(prompt)?profile.major2:profile.major
   }else if(rules.graduationYear.test(prompt)){
    type='year'
    value=profile.graduationYear
   }else continue
   if(await ashSearch(input,value,type))count++
   else review.add(prompt)
  }
 }
 const section=gh&&document.querySelector('.education--container input[id^="school--"][role=combobox]')?.closest('.education--container')
 const rowData=new Map()
 if(section){
  const second={school:profile.school2,degree:profile.degree2,major:profile.major2,
   educationStart:profile.educationStart2,graduation:profile.graduation2}
  addDates(second)
  const schools=()=>[...section.querySelectorAll('input[id^="school--"][role=combobox]')].filter(visible)
  const selection=el=>el.closest('.select__control')?.querySelector('.select__single-value,[class*="singleValue"]')?.innerText.trim()
  function emptyRow(el){
   const row=el.closest('.education--form')
   return row&&!rowData.has(el.id.split('--')[1])&&
    !row.querySelector('.select__single-value,[class*="singleValue"]')&&
    ![...row.querySelectorAll('input:not([type=hidden])')].some(input=>input.value)
  }
  const unassigned=[]
  const records=[profile,second].filter((r,i)=>r.school&&(!i||clean(r.school)!==clean(profile.school)))
  // Reserve existing matches first, even when schools appear in reverse order.
  for(const record of records){
   const row=schools().find(el=>selection(el)&&matchesOption(selection(el),record.school,'school'))
   if(row)rowData.set(row.id.split('--')[1],record)
   else unassigned.push(record)
  }
  for(const record of unassigned){
   let row=schools().find(emptyRow)
   if(!row){
    const add=section.querySelector('button.add-another-button[type=button]')
    const before=schools()
    if(!before.length||before.some(el=>!selection(el))||!add||!visible(add)||clean(add.innerText)!=='add another'){
     review.add('education');break
    }
    add.click()
    for(let i=0;i<30&&!row;i++){
     await wait(80)
     row=schools().find(el=>!before.some(old=>old.id===el.id)&&!selection(el)&&!el.value)
    }
   }
   if(!row||!await choose(row,record.school,'school')||!matchesOption(selection(row),record.school,'school')){
    review.add('school');break
   }
   rowData.set(row.id.split('--')[1],record)
   count++
  }
 }
 // Match the question and the entire option set. Never tick an unrelated
 // checkbox, or add a second answer to a choice the applicant already made.
 const groups=[
  {question:/^do you require (us|u s|united states) visa sponsorship$/,key:'visaChoice',
   options:['no','yes','i m already on an h1b or i m a canadian citizen']},
  {question:/^do you have a location preference$/,key:'officeChoice',
   options:['nyc','sf','either works']}
 ]
 const canonical=text=>clean(text).replace(/h 1 ?b|h1 b/g,'h1b')
 for(const box of document.querySelectorAll('fieldset,[role=group],[role=radiogroup]')){
  if(!visible(box)||box.closest('form:has(input[type=password])'))continue
  const header=box.querySelector('legend,.ashby-application-form-question-title,:scope > label')
  const question=clean(header?.textContent||box.getAttribute('aria-label'))
  const spec=groups.find(g=>g.question.test(question))
  if(!spec)continue
  const peers=[...box.querySelectorAll('input[type=checkbox],input[type=radio]')]
  if(peers.some(n=>n.checked))continue
  const names=peers.map(n=>canonical(n.labels?.[0]?.innerText||n.getAttribute('aria-label')||n.parentElement?.innerText))
  const target=peers[names.indexOf(canonical(profile[spec.key]))]
  if(peers.length!==spec.options.length||!spec.options.every(name=>names.includes(name))||
     !target||!visible(target)){
   review.add(question)
   continue
  }
  target.click()
  if(target.checked)count++
  else review.add(question)
 }
 let sourceMatched=false,recentMatched=false
 for(const el of document.querySelectorAll('input,select,textarea,button[data-automation-id]')){
  if(ashby&&el.closest(ashbyRow))continue
  if(!visible(el)||el.closest('form:has(input[type=password])'))continue
  const key=label(el).replace(/^(job application |applicant |candidate )/,'')
  if(el.closest('.demographic--container')){
   const field=survey.get(key)
   if(!gh||!field||!profile[field]||!el.matches('input[role=combobox]')||el.value.trim())continue
   const box=el.closest('.select__control')
   if(!box||box.querySelector('.select__single-value,.select__multi-value'))continue
   if(await choose(el,profile[field],field))count++
   else review.add(key)
   continue
  }
  if(el.required&&!el.validity.valid)review.add(key||'unlabelled field')
  const button=el.tagName==='BUTTON'
  if(el.type==='radio'&&el.name){
   const group=el.closest('fieldset,[role=radiogroup]')
   if(!group)continue
   const question=clean(group.querySelector('legend')?.innerText||group.getAttribute('aria-label'))
   const k=screening(question)||(rules.relocate.test(question)?'relocate':'')
   const peers=[...group.querySelectorAll('input[type=radio]')].filter(r=>r.name===el.name)
   if(!['authorized','sponsor','relocate','offers'].includes(k)||!profile[k]||peers.some(r=>r.checked))continue
   if(clean(profile[k])===key&&peers.filter(r=>label(r)===key).length===1){
    el.click()
    if(el.checked)count++
   }
   continue
  }
  if(el.value.trim()||(!button&&!['text','tel','email','url','select-one','number','date','month','textarea'].includes(el.type)))continue
  if(wd&&/^(workExperience|education)/.test(automation(el))&&!mapped(el))continue
  const edu=gh&&el.id.match(/^(school|degree|discipline|start-month|start-year|end-month|end-year)--(\d+)$/)
  let record=profile
  if(edu&&section&&section.contains(el)){
   record=rowData.get(edu[2])
   if(!record||edu[1]==='school'||el.closest('.select__control')?.querySelector('.select__single-value,[class*="singleValue"]'))continue
  }else if(edu&&edu[2]!=='0')continue
  let k=edu?education[edu[1]+'--0']:screening(key)||mapped(el)
  if(!k&&(gh||lever)&&['current location','location city'].includes(key))k='location'
  if(!k&&!button)k=Object.keys(rules).find(k=>rules[k].test(key))
  if(!k)continue
  if(k==='sourceDetail'&&!sourceMatched)continue
  if(k==='gpaScale'&&!recentMatched)continue
  if(el.type==='textarea'&&!['experience','sourceDetail','source','proudProject','github','sponsor','universityDates','languages'].includes(k))continue
  if(el.type==='number'&&!['recentGpa','gpaScale','gpa','undergradGpa','graduationYear','eduStartYear','eduEndYear','salary'].includes(k))continue
  if(el.type==='date'&&k!=='start')continue
  if(el.type==='month'&&k!=='graduation')continue
  if(gh&&k==='country'&&el.closest('[class*="phone"],[class*="Phone"]'))continue
  let value=record[k]||(k==='location'?profile.city:'')
  if(!value){
   if(gh&&(Object.hasOwn(education,el.id)||['phoneCountry','location'].includes(k)))review.add(key)
   continue
  }
  if(button||el.matches('input[role=combobox],input[list]')){
   if((wd&&button&&['country','state'].includes(k))||
      (gh&&!button&&['phoneCountry','eduStartMonth','eduEndMonth','location','school','degree','major','relocate','authorized','sponsor','offers','source','gpaScale'].includes(k))){
    if(await choose(el,value,k)){count++;review.delete(key);if(k==='source')sourceMatched=true}
    else review.add(key||k)
   }else review.add(key||k)
   continue
  }
  if(el.type==='select-one'){
   const binary=['authorized','sponsor','relocate','offers'].includes(k)
   const match=[...el.options].filter(o=>!o.disabled&&o.value&&(binary?[o.text]:[o.text,o.value]).some(v=>matchesOption(v,value,k)))
   if(match.length!==1)continue
   value=match[0].value
  }else if(el.maxLength>=0&&value.length>el.maxLength)continue
  const proto=el.type==='textarea'?HTMLTextAreaElement.prototype:el.type==='select-one'?HTMLSelectElement.prototype:HTMLInputElement.prototype
  const setter=Object.getOwnPropertyDescriptor(proto,'value').set
  setter.call(el,value)
  if(!el.validity.valid){setter.call(el,'');continue}
  fire(el)
  if(el.value){
   count++;review.delete(key)
   if(k==='source')sourceMatched=true
   if(k==='recentGpa')recentMatched=true
  }
 }
 return prefix+'Filled '+count+' fields. Review all steps and submit manually.'+(wd?' Run again on each step.':'')+(review.size?'\nReview fields including '+[...review].slice(0,6).join(', ')+'.':'')+(!gh&&document.querySelector('iframe')?'\nEmbedded forms may need to be opened separately.':'')
}
