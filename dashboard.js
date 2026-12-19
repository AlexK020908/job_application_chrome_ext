const $=id=>document.getElementById(id)
const fields={first:'First name',last:'Last name',email:'Email',phone:'Phone',address1:'Address line 1',address2:'Address line 2',city:'City',location:'Full location (city, region, country)',state:'State or province',zip:'Postal code',country:'Country',linkedin:'LinkedIn URL',github:'GitHub URL',website:'Portfolio URL',company:'Current company',title:'Current job title',school:'School or university',degree:'Degree',major:'Field of study'}
async function init(){
 const {profile={},resume}=await chrome.storage.local.get(['profile','resume'])
 for(const [key,label] of Object.entries(fields)){
  const wrap=document.createElement('label'), input=document.createElement('input')
  wrap.textContent=label
  input.name=key
  input.type=key==='email'?'email':'text'
  input.value=profile[key]||''
  wrap.append(input)
  $('fields').append(wrap)
 }
 $('resume').textContent=resume?.name||'Optional · PDF, DOC or DOCX up to 5 MB'
 $('profile').onsubmit=async e=>{
  e.preventDefault()
  const data={profile:Object.fromEntries([...new FormData(e.target)].map(([k,v])=>[k,v.trim()]))}
  const file=$('file').files[0]
  try{
   if($('remove').checked)data.resume=null
   else if(file){
    if(file.size>5000000||!file.size||!/[.](pdf|docx?)$/i.test(file.name))throw Error('Choose a PDF or Word file up to 5 MB.')
    const bytes=new Uint8Array(await file.arrayBuffer())
    let binary=''
    for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192))
    data.resume={name:file.name,type:file.type,base64:btoa(binary)}
   }
   await chrome.storage.local.set(data)
   if('resume' in data)$('resume').textContent=data.resume?.name||'No résumé saved'
   $('remove').checked=false
   $('file').value=''
   $('saved').textContent='Profile saved'
  }catch(err){$('saved').textContent=err.message}
 }
 $('profile').oninput=()=>$('saved').textContent='Unsaved changes'
}
async function render(){
 const {jobs=[]}=await chrome.storage.local.get('jobs')
 $('list').replaceChildren()
 for(const job of jobs){
  const row=document.createElement('div'),a=document.createElement('a')
  row.className='row'
  a.href=job.url
  a.textContent=job.url
  a.target='_blank'
  a.rel='noreferrer'
  row.append(a)
  for(const label of [job.done?'Applied ✓ · Undo':'Mark applied','Remove']){
   const button=document.createElement('button')
   button.textContent=label
   button.onclick=async()=>{
    const {jobs=[]}=await chrome.storage.local.get('jobs')
    await chrome.storage.local.set({jobs:label==='Remove'?jobs.filter(j=>j.url!==job.url):jobs.map(j=>j.url===job.url?{...j,done:!j.done}:j)})
   }
   row.append(button)
  }
  $('list').append(row)
 }
}
$('add').onclick=async()=>{
 const {jobs=[]}=await chrome.storage.local.get('jobs')
 const seen=new Set(jobs.map(j=>j.url)),invalid=[]
 let added=0,duplicates=0
 for(const line of $('links').value.split(/\r?\n/).map(s=>s.trim()).filter(Boolean)){
  try{
   const u=new URL(line)
   if(u.protocol!=='https:'||u.username||u.password||/\s/.test(line))throw Error()
   if(seen.has(u.href)){duplicates++;continue}
   jobs.push({url:u.href,done:false})
   seen.add(u.href)
   added++
  }catch{invalid.push(line)}
 }
 await chrome.storage.local.set({jobs})
 $('links').value=invalid.join('\n')
 $('result').textContent=added+' added · '+duplicates+' duplicates · '+invalid.length+' invalid'
}
chrome.storage.onChanged.addListener(changes=>{if(changes.jobs)render()})
init()
render()
