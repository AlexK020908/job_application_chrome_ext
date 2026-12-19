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
 if(!pageKey||known(pageKey))return pageKey
 const previous=typeof binding==='string'?binding:binding?.key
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
