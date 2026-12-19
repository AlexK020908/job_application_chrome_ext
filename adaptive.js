// Shared by one-click autofill and review. Learn profile keys, never a copy of the value.
const adaptive=(()=>{
 const normalize=s=>String(s||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'')
  .replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()
  .replace(/\b(git hub|linked in)\b/g,x=>x.replace(' ',''))
 const words=s=>normalize(s).split(' ').filter(w=>w&&!/^(which|where|what|is|the|a|an|are|your|you|please|provide|enter|share|here|do|of|to|in|us|can|required|optional)$/.test(w))
 const vocabulary={
  github:['github'],linkedin:['linkedin'],website:['portfolio','website','homepage','personal site'],
  location:['location','based','reside','live','living','located','residence'],
  city:['city','town'],state:['state','province'],country:['country','nation'],
  school:['university','school','college','institution'],major:['major','discipline','field of study','specialization','concentration'],
  degree:['degree','qualification'],graduationYear:['graduation year','graduation','graduating','graduate'],
  phone:['telephone','phone','mobile'],email:['email','e mail'],company:['employer','company'],
  title:['job title','role title'],source:['hear','heard','source','discovered'],languages:['programming languages','coding languages']
 }
 const protectedText=/\b(consent|terms|certify|signature|attest|confirm|password|code sent|account|passport|tax|birth|nationality|citizen|sponsorship|visa|eligible|authorization|legal|authorized|disability|health|gender|ethnic|race|sexual|veteran|protected|demographic|salary|pay|compensation|reference|referee|guardian|parent|referrer|emergency)\b/
 const eligible=f=>!protectedText.test(normalize(f.q+' '+f.description))&&['text','textarea','url','email','tel','number','select-one','radio'].includes(f.kind)
 const signature=f=>JSON.stringify([normalize(f.q),f.kind,normalize(f.description)])
 const keys=[...Object.keys(vocabulary),'first','last','school2','major2','degree2','graduationYear2','zip']
 const profileValues=p=>({...p,graduationYear:p.graduation?.slice(0,4),graduationYear2:p.graduation2?.slice(0,4)})
 function geo(text){
  return normalize(text).replace(/\b(united states of america|united states|u s a|usa|u s|us)\b/g,'usa')
   .replace(/\b(united kingdom|u k|uk)\b/g,'uk').replace(/\bnew york city\b/g,'new york')
 }
 function choice(f,key,p){
  const value=p[key]
  if(!value)return ''
  if(!f.options.length)return value
  const geographic=['location','city','state','country'].includes(key)
  const clean=geographic?geo:normalize
  const exact=v=>f.options.filter(o=>clean(o)===clean(v))
  const direct=exact(value)
  if(direct.length)return direct.length===1?direct[0]:''
  if(!geographic)return ''
  const {city,state,country}=p
  const possibilities=key==='location'?[[city,state,country],[city,country],[state,country],[city,state],[city],[state],[country]]:
    key==='country'?[]:[[value,country]]
  for(const parts of possibilities){
   if(!parts.every(Boolean))continue
   const hits=exact(parts.join(' '))
   if(hits.length)return hits.length===1?hits[0]:''
  }
  return ''
 }
 function infer(f,raw,mappings={}){
  if(!eligible(f))return null
  const p=profileValues(raw)
  const known=mappings[signature(f)]
  if(keys.includes(known)){
   const value=choice(f,known,p)
   return value?{key:known,value,auto:true,learned:true}:null
  }
  const q=normalize(f.q),text=' '+q+' ',hint=' '+normalize(f.hints)+' '
  if(!q||q.length>145)return null
  const includes=(s,term)=>s.includes(' '+term+' ')
  const ranked=[]
  for(const [name,terms] of Object.entries(vocabulary)){
   const found=terms.filter(t=>includes(text,t))
   if(!found.length)continue
   let key=name
   if(/undergrad|bachelor/.test(q)&&['school','major','degree','graduationYear'].includes(key))key+='2'
   const value=choice(f,key,p)
   if(!value)continue
   const pos=Math.min(...found.map(t=>text.indexOf(' '+t+' ')))
   const score=found.length*2+Number(terms.some(t=>includes(hint,t)))+Number(!!f.options.length)
   ranked.push({key,value,score,pos})
  }
  if(!ranked.length)return null
  const links=['linkedin','github','website']
  const urlOnly=ranked.every(r=>links.includes(r.key))&&
    !/\b(and|both|explain|describe|why|example|specific|post|project|repository|repo|company|team|employer|manager|client|other|additional)\b/.test(q)&&
    words(q).every(w=>/^(github|linkedin|portfolio|website|url|link|or|profile|personal|site|public|homepage|professional|online|page|preferred)$/.test(w))
  ranked.sort((a,b)=>urlOnly?a.pos-b.pos:b.score-a.score)
  const top=ranked[0]
  if(!urlOnly&&ranked[1]?.score===top.score)return null
  const current=/\b(current|currently|present|presently|reside|residence|living|live|based|located|now)\b/.test(q)
  const ambiguous=/\b(prefer|preferred|preference|desired|relocation|relocate|willing|open|future|move|moving|work|travel|office|previous|past|former|other|nearest|campus|job|want|available|interested|hiring|born|outside|not|commute|remote|apply|applying)\b/.test(q)
  const geographic=['location','city','state','country'].includes(top.key)
  const simple=words(q).every(w=>/^(current|currently|present|presently|based|live|living|reside|residence|located|home|location|city|town|state|province|country|nation|now|region|from|select|primary|physical|at)$/.test(w))
  const unique=ranked.length===1
  const auto=!f.description&&(
   urlOnly&&['text','url'].includes(f.kind)&&/^https?:\/\//i.test(top.value)||
   geographic&&current&&!ambiguous&&simple&&unique&&['text','select-one','radio'].includes(f.kind)||
   unique&&!ambiguous&&f.options.length&&['major','degree','school','source','graduationYear'].includes(top.key)&&
    !/undergrad|postgrad|highest|completed|prior|second|first|bachelor/.test(q)&&/\b(study|degree|major|school|college|university|graduation|hear|heard|source)\b/.test(q)
  )
  return {...top,auto}
 }
 return {infer,eligible,choice,keys,signature,profileValues}
})()

async function adaptPage(tabId,documentId,profile){
 const target={tabId,documentIds:[documentId]}
 const {fieldLinks={}}=await chrome.storage.local.get('fieldLinks')
 let filled=0
 const attempted=new Set()
 // A selection may reveal dependent controls. Rescan after each batch.
 for(let pass=0;pass<3;pass++){
  const [{result:page}]=await chrome.scripting.executeScript({target,func:discover})
  let changed=0
  for(const field of page.fields){
   if(attempted.has(field.key))continue
   const guess=adaptive.infer(field,profile,fieldLinks)
   if(!guess?.auto)continue
   attempted.add(field.key)
   const [{result}]=await chrome.scripting.executeScript({target,func:discover,args:[{url:page.url,key:field.key,value:guess.value}]})
   if(result==='Filled'){filled++;changed++}
  }
  if(!changed)break
 }
 return filled
}
