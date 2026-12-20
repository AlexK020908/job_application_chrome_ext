// Match a posting and its application without merging different job IDs.
function jobKey(raw){
 try{
  const url=new URL(raw)
  if(url.protocol!=='https:'||url.username||url.password)return ''
  const host=url.hostname
  const path=url.pathname.replace(/\/+$/,'')
  const jid=url.searchParams.get('gh_jid')
  if(/^\d+$/.test(jid))return 'gh-job:'+jid
  if(host==='jobs.ashbyhq.com'||/^jobs(\.eu)?\.lever\.co$/.test(host)){
   const match=path.match(/^\/([^/]+)\/([\da-f]{8}-[\da-f-]{27})(?:\/(?:application|apply|confirmation|thanks|success))?$/i)
   if(match)return host+'/'+match[1]+'/'+match[2]
  }
  if(/^(?:job-boards|boards)(?:\.eu)?\.greenhouse\.(io|eu)$/.test(host)){
   const match=path.match(/^\/([^/]+)\/jobs\/(\d+)(?:\/(?:application|apply|confirmation))?$/)
   if(match)return 'gh-job:'+match[2]
   if(path==='/embed/job_app'&&/^\d+$/.test(url.searchParams.get('token')))return 'gh-job:'+url.searchParams.get('token')
  }
  if(host.endsWith('.myworkdayjobs.com')&&path.includes('/job/')){
   return url.origin+path.replace(/\/apply(?:\/.*)?$/,'')
  }
  for(const key of [...url.searchParams.keys()]){
   if(/^(utm_.*|gh_src|lever-source|gclid|fbclid)$/i.test(key))url.searchParams.delete(key)
  }
  if(/^#(?:apply|application|app)$/i.test(url.hash))url.hash=''
  return url.href
 }catch{return ''}
}

// A receipt can lose the posting ID. Never carry a tab's status onto a new posting.
function queueKey(list,pageKey,binding){
 const known=key=>list.some(j=>jobKey(j.url)===key)
 const previous=typeof binding==='string'?binding:binding?.key
 // A queued link that lands somewhere else is still that job: either a redirect
 // seen on the first visit after opening it (binding is still a plain string), or
 // the same site's apply page for the same posting ID (Details/123 -> Apply/123).
 // This exact page was already linked to a queued job in this tab.
 if(pageKey&&binding?.page===pageKey&&previous&&known(previous))return previous
 if(pageKey&&previous&&previous!==pageKey&&known(previous)&&pageKey.startsWith('https://')){
  const from=list.find(j=>jobKey(j.url)===previous)
  try{
   const a=new URL(from.url),b=new URL(pageKey)
   const site=h=>h.split('.').slice(-2).join('.')
   if(site(a.hostname)===site(b.hostname)){
    if(typeof binding==='string')return previous
    const ids=u=>(u.pathname+u.search).match(/\d{4,}/g)||[]
    if(!known(pageKey)&&ids(a).some(id=>ids(b).includes(id)))return previous
   }
  }catch{}
 }
 if(!pageKey||known(pageKey))return pageKey
 if(!previous||!known(previous))return pageKey
 if(binding.page===pageKey)return previous
 if(!pageKey.startsWith('https://'))return pageKey
 const path=new URL(pageKey).pathname
 return /\/(?:thanks|thank[-_]?you|confirmation|success|application[-_]submitted)\/?$/i.test(path)?previous:pageKey
}

async function openQueuedJob(url){
 const tab=await chrome.tabs.create({url,active:false})
 if(chrome.storage.session)await chrome.storage.session.set({['job:'+tab.id]:jobKey(url)})
 await chrome.tabs.update(tab.id,{active:true})
}
function nextPending(list,key){
 const index=list.findIndex(j=>jobKey(j.url)===key)
 const applied=new Set(list.filter(j=>j.done).map(j=>jobKey(j.url)))
 for(let step=1;step<=list.length;step++){
  const job=list[(index+step)%list.length]
  const candidate=jobKey(job.url)
  if(candidate&&candidate!==key&&!applied.has(candidate))return job
 }
}
function uniqueJobs(list){
 const grouped=new Map()
 for(const item of list){
  const key=jobKey(item.url)
  if(!grouped.has(key)||item.done)grouped.set(key,item)
 }
 return [...grouped.values()]
}

// Merge a queue file's entries into the saved job list, keeping applied status.
// Pure: no chrome APIs, so it is unit-testable. Carries per-job resume, cover
// letter and written answers so autofill can use them later.
function mergeQueue(list,entries){
 const out=list.map(j=>({...j}))
 const meta=['company','role','resume','cover','answers']
 let added=0,updated=0
 for(const entry of entries){
  if(!entry||typeof entry.url!=='string')continue
  const key=jobKey(entry.url)
  if(!key)continue
  const extra={}
  for(const m of meta)if(entry[m]!==undefined)extra[m]=entry[m]
  const existing=out.find(x=>jobKey(x.url)===key)
  if(existing){Object.assign(existing,extra);updated++}
  else{out.push({url:entry.url,done:false,...extra});added++}
 }
 return {jobs:out,added,updated}
}

