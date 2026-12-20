const $=id=>document.getElementById(id)
const fields={first:'First name',last:'Last name',email:'Email',phone:'Phone',phoneCountry:'Phone country (full name)',address1:'Address line 1',address2:'Address line 2',city:'City',location:'Full location (city, region, country)',state:'State or province',zip:'Postal code',country:'Country',linkedin:'LinkedIn URL',github:'GitHub URL',website:'Portfolio URL',company:'Current company',title:'Current job title',school:'School or university',degree:'Degree',major:'Field of study'}

const groups=[
 ['Application questions',{visaChoice:'U.S. sponsorship when H-1B / Canadian is a separate option',officeChoice:'NYC or SF preference'}],
 ['Technical preferences',{languages:'Preferred programming languages'}],
 ['Project highlight',{proudProject:'What are you most proud of building?'}],
 ['Screening answers',{source:'How did you hear about us?',sourceDetail:'Source details',offers:'Outstanding offers or deadlines?',recentGpa:'Current or most recent GPA',gpaScale:'GPA scale for that answer'}],
 ['Contact and education',fields],
 ['Academic details',{educationStart:'School start date',graduation:'Expected graduation',gpa:'Current GPA',undergradGpa:'Undergraduate GPA'}],
 ['Second education',{school2:'School or university',degree2:'Degree',major2:'Field of study',educationStart2:'School start date',graduation2:'Graduation date'}],
 ['Previous work experience',{experience:'Previous experience summary'}],
 ['Application preferences',{workCountry:'Job country for authorization answers',authType:'Work authorization type',authorized:'Authorized to work?',sponsor:'Require visa sponsorship now or later?',relocate:'Willing to relocate?',salary:'Expected hourly rate (USD)',start:'Earliest start date'}]
]
function renderLibrary(){
 $('library').replaceChildren()
 for(const doc of docs){
  const row=document.createElement('div'),label=document.createElement('label')
  const input=document.createElement('input'),remove=document.createElement('button')
  row.className='row'
  label.textContent=doc.name+' · '+Math.ceil(doc.base64.length*.75/1024)+' KB'
  input.value=doc.label
  input.required=true
  input.oninput=()=>doc.label=input.value.trim()
  label.append(input)
  remove.type='button'
  remove.textContent='Remove'
  remove.onclick=()=>{docs=docs.filter(d=>d!==doc);renderLibrary();dirty()}
  row.append(label,remove)
  $('library').append(row)
 }
}
let docs=[]
function dirty(){$('saved').textContent='Unsaved changes'}
function addDocs(items){
 let added=0
 for(const doc of items){
  if(docs.some(d=>d.base64===doc.base64))continue
  const name=doc.label||doc.name
  let label=name,n=2
  while(docs.some(d=>d.label===label))label=name+' ('+(n++)+')'
  docs.push({...doc,label})
  added++
 }
 renderLibrary()
 dirty()
 return added
}
async function readDoc(file){
 if(!file.size||file.size>5000000||!/\.(pdf|docx?)$/i.test(file.name))throw Error('Use PDF or Word files up to 5 MB each.')
 const bytes=new Uint8Array(await file.arrayBuffer())
 let binary=''
 for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192))
 return {name:file.name,type:file.type,base64:btoa(binary)}
}
async function init(){
 const {profile={},resume,resumes,transcript}=await chrome.storage.local.get(['profile','resume','resumes','transcript'])
 function showTranscript(doc){
  $('transcriptName').textContent=doc?'Saved · '+doc.name:'No transcript saved'
  $('clearTranscript').hidden=!doc
  $('transcript').value=''
 }
 showTranscript(transcript)
 $('transcript').onchange=()=>{$('transcriptStatus').textContent=''}
 async function storeTranscript(remove){
  const status=$('transcriptStatus')
  const file=$('transcript').files[0]
  if(!remove&&!file){status.textContent=' Choose a file first.';return}
  $('saveTranscript').disabled=$('clearTranscript').disabled=true
  try{
   const doc=remove?null:await readDoc(file)
   await chrome.storage.local.set({transcript:doc})
   showTranscript(doc)
   status.textContent=doc?' Transcript saved':' Transcript removed'
  }catch(err){status.textContent=err.message}
  finally{$('saveTranscript').disabled=$('clearTranscript').disabled=false}
 }
 $('saveTranscript').onclick=()=>storeTranscript(false)
 $('clearTranscript').onclick=()=>{if(confirm('Remove the saved transcript from ApplyQueue?'))storeTranscript(true)}
 addDocs(resumes??(resume?[resume]:[]))
 $('saved').textContent=''
 const controls={}
 const surveyFields={diGender:'Gender',diHispanic:'Hispanic or Latino? (enter Yes or No)',diOrientation:'Sexual orientation',diDisability:'Disability status',diVeteran:'Veteran status',diRace:'Race & ethnicity'}
 for(const [name,title] of Object.entries(surveyFields)){
  const label=document.createElement('label'),input=document.createElement('input')
  label.textContent=title
  input.name=name
  input.placeholder='Skip this question'
  input.autocomplete='off'
  input.value=profile[name]||''
  controls[name]=input
  label.append(input)
  $('survey').append(label)
 }
 function setSurvey(value){
  for(const input of $('survey').querySelectorAll('input'))input.value=value
  dirty()
 }
 $('declineAll').onclick=()=>setSurvey("I don't wish to answer")
 $('skipAll').onclick=()=>setSurvey('')
 for(const [heading,items] of groups){
  const h=document.createElement('h3'),grid=document.createElement('div')
  h.textContent=heading
  grid.className='grid'
  $('fields').append(h,grid)
  for(const [key,label] of Object.entries(items)){
   const wrap=document.createElement('label')
   const binary=['authorized','sponsor','relocate','offers'].includes(key)
   const choices=binary?['Yes','No']:key==='visaChoice'?['Yes','No',"I'm already on an H1B or I'm a Canadian Citizen"]:key==='officeChoice'?['NYC','SF','Either works']:null
   const longAnswer=['experience','proudProject'].includes(key)
   const input=document.createElement(choices?'select':longAnswer?'textarea':'input')
   if(choices){
    input.add(new Option('Answer manually',''))
    for(const value of choices)input.add(new Option(value,value))
   }else if(!longAnswer)input.type=({email:'email',educationStart:'month',graduation:'month',educationStart2:'month',graduation2:'month',start:'date'})[key]||'text'
   input.name=key
   input.value=profile[key]||''
   controls[key]=input
   wrap.textContent=label
   wrap.append(input)
   grid.append(wrap)
  }
 }
 const note=document.createElement('p')
 note.textContent='Check the source, GPA, deadlines and work eligibility before each application. U.S. sponsorship questions may mention H-1B instead of naming the country.'
 $('fields').append(note)
 $('profile').oninput=dirty
 const save=$('profile').querySelector('.primary')
 $('file').onchange=async e=>{
  save.disabled=true
  try{
   const count=addDocs(await Promise.all([...e.target.files].map(readDoc)))
   $('saved').textContent=count+' new résumés · Save to keep changes'
  }catch(err){$('saved').textContent=err.message}
  finally{e.target.value='';save.disabled=false}
 }
 $('bundle').onchange=async e=>{
  if(!e.target.files.length)return
  save.disabled=true
  try{
   const data=JSON.parse(await e.target.files[0].text())
   if(data.format!=='ApplyQueue-1'||!data.profile||!Array.isArray(data.resumes))throw Error()
   const files=data.resumes.map(d=>{
    if(typeof d.name!=='string'||typeof d.label!=='string'||!/\.(pdf|docx?)$/i.test(d.name)||!d.base64||atob(d.base64).length>5000000)throw Error()
    return {name:d.name,label:d.label,type:d.name.endsWith('.pdf')?'application/pdf':'',base64:d.base64}
   })
   for(const [key,input] of Object.entries(controls)){
    if(!input.value&&typeof data.profile[key]==='string')input.value=data.profile[key]
   }
   const n=addDocs(files)
   $('notice').textContent='Imported empty fields and '+n+' new résumés. Review and save below.'
  }catch{$('notice').textContent='Could not read this ApplyQueue bundle.'}
  finally{e.target.value='';save.disabled=false}
 }
 $('profile').onsubmit=async e=>{
  e.preventDefault()
  if(docs.some(d=>!d.label)||new Set(docs.map(d=>d.label.toLowerCase())).size!==docs.length){
   $('saved').textContent='Give each résumé a unique label.'
   return
  }
  const profile=Object.fromEntries([...new FormData(e.target)].map(([k,v])=>[k,v.trim()]))
  try{
   const data={profile,resumes:docs,resume:null}
   await chrome.storage.local.set(data)
   $('saved').textContent='Profile saved · '+docs.length+' résumés'
   $('notice').textContent=''
  }catch(err){$('saved').textContent=err.message}
 }
}
async function render(){
 const {jobs=[]}=await chrome.storage.local.get('jobs')
 $('list').replaceChildren()
 for(const job of uniqueJobs(jobs)){
  const row=document.createElement('div'),a=document.createElement('a')
  row.className='row'
  a.href=job.url
  a.textContent=job.url
  a.target='_blank'
  a.rel='noreferrer'
  a.onclick=e=>{
   if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return
   e.preventDefault()
   openQueuedJob(job.url)
  }
  row.append(a)
  for(const label of [job.done?'Applied ✓ · Undo':'Mark applied','Remove']){
   const button=document.createElement('button')
   button.textContent=label
   button.onclick=async()=>{
    const {jobs=[]}=await chrome.storage.local.get('jobs')
    const same=j=>jobKey(j.url)===jobKey(job.url)
    await chrome.storage.local.set({jobs:label==='Remove'?jobs.filter(j=>!same(j)):jobs.map(j=>same(j)?{...j,done:!job.done}:j)})
   }
   row.append(button)
  }
  $('list').append(row)
 }
}
$('add').onclick=async()=>{
 const {jobs=[]}=await chrome.storage.local.get('jobs')
 const seen=new Set(jobs.map(j=>jobKey(j.url))),invalid=[]
 let added=0,duplicates=0
 for(const line of $('links').value.split(/\r?\n/).map(s=>s.trim()).filter(Boolean)){
  try{
   const u=new URL(line)
   if(u.protocol!=='https:'||u.username||u.password||/\s/.test(line))throw Error()
   if(seen.has(jobKey(u.href))){duplicates++;continue}
   jobs.push({url:u.href,done:false})
   seen.add(jobKey(u.href))
   added++
  }catch{invalid.push(line)}
 }
 await chrome.storage.local.set({jobs})
 $('links').value=invalid.join('\n')
 $('result').textContent=added+' added · '+duplicates+' duplicates · '+invalid.length+' invalid'
}
async function loadQueueFile(){
 $('loadQueue').disabled=true
 try{
  const res=await fetch(chrome.runtime.getURL('queue.json'))
  if(!res.ok)throw Error('No queue.json in the extension folder yet.')
  const data=await res.json()
  const entries=Array.isArray(data)?data:data.jobs
  if((data.format&&data.format!=='ApplyQueue-queue-1')||!Array.isArray(entries))throw Error('Unrecognized queue file format.')
  const valid=entries.filter(e=>{try{return new URL(e.url).protocol==='https:'}catch{return false}})
  const {jobs=[]}=await chrome.storage.local.get('jobs')
  const {jobs:merged,added,updated}=mergeQueue(jobs,valid)
  await chrome.storage.local.set({jobs:merged})
  $('queueResult').textContent=added+' added · '+updated+' updated · '+(entries.length-valid.length)+' skipped'
 }catch(err){$('queueResult').textContent=err.message||'Could not load queue.json.'}
 finally{$('loadQueue').disabled=false}
}
$('loadQueue').onclick=loadQueueFile
chrome.storage.onChanged.addListener(changes=>{if(changes.jobs)render()})
init()
render()
