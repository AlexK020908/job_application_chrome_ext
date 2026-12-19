// Match a posting and its application without merging different job IDs.
function jobKey(raw){
 try{
  const url=new URL(raw)
  if(url.protocol!=='https:'||url.username||url.password)return ''
  const host=url.hostname
  const path=url.pathname.replace(/\/+$/,'')
  if(host==='jobs.ashbyhq.com'||/^jobs(\.eu)?\.lever\.co$/.test(host)){
   const match=path.match(/^\/([^/]+)\/([\da-f]{8}-[\da-f-]{27})(?:\/(?:application|apply|confirmation|thanks|success))?$/i)
   if(match)return host+'/'+match[1]+'/'+match[2]
  }
  if(/^(?:job-boards|boards)(?:\.eu)?\.greenhouse\.(io|eu)$/.test(host)){
   const match=path.match(/^\/([^/]+)\/jobs\/(\d+)(?:\/(?:application|apply|confirmation))?$/)
   if(match)return 'greenhouse.'+host.split('.').pop()+'/'+match[1]+'/'+match[2]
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
