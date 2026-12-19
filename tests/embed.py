"""Offline popup integration with a simulated Chrome permission prompt."""
from pathlib import Path
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
with sync_playwright() as p:
    b=p.chromium.launch(channel="chrome",headless=True)
    page=b.new_page()
    page.set_default_timeout(3000)
    page.add_init_script("""
      const outer='https://example.org/jobs?gh_jid=123'
      const inner='https://job-boards.greenhouse.io/embed/job_app?for=example&token=123'
      chrome.tabs={query:async()=>[{id:1,url:outer}],create:async o=>{window.opened=o.url;return {id:2}},update:async()=>{}}
      chrome.runtime={getURL:x=>x}
      chrome.storage={local:{get:async()=>({profile:{first:'Test',major:'Math',languages:'C',educationStart:'2026-09',graduation:'2027-05'}})}}
      chrome.permissions={contains:async()=>!!window.granted,request:async()=>window.granted=true}
      chrome.scripting={executeScript:async({target,func,args=[]})=>{
        if(document.readyState!=='complete')await new Promise(r=>window.addEventListener('load',r,{once:true}))
        const run=(frame,id)=>({documentId:id,result:frame.eval('('+func.toString()+')')(...args)})
        if(target.allFrames)return [run(top.frames[0],'parent'),run(top.frames[1],'job')]
        if(target.documentIds){
          if(target.documentIds.join()!=='job'||!window.granted)throw Error('Wrong destination')
          const item=run(top.frames[1],'job')
          item.result=await item.result
          return [item]
        }
        return [run(top.frames[0],'parent')]
      }}
    """)
    def route(r):
        url=r.request.url
        if '/jobs?' in url:
            return r.fulfill(content_type='text/html',body='<iframe id="grnhse_iframe" src="https://job-boards.greenhouse.io/embed/job_app?for=example&token=123"></iframe>')
        if '/embed/' in url:
            return r.fulfill(content_type='text/html',body='<form class="application--form"><input id="first_name"><label>Major(s)*<input></label><label>Preferred Programming Language(s)*<input></label><label>Start month/year of university and end month/year of university*<textarea></textarea></label></form>')
        if url.endswith('popup.html'):
            html=(root/'popup.html').read_text(encoding='utf8').replace('<script src="jobs.js">','<iframe src="/jobs?gh_jid=123"></iframe><iframe src="/embed/job_app?for=example&token=123"></iframe><script src="jobs.js">')
            return r.fulfill(content_type='text/html',body=html)
        if url.split('/')[-1] in ['popup.js','jobs.js','ui.css','adaptive.js','discover.js']:
            return r.fulfill(path=root/url.split('/')[-1])
        r.abort()
    page.route('**/*',route)
    page.goto('https://job-boards.greenhouse.io/popup.html')
    page.click('#standalone')
    page.wait_for_function("window.opened==='https://job-boards.greenhouse.io/embed/job_app?for=example&token=123'")
    page.click('#enableFrame')
    page.click('#fill')
    page.get_by_text('Filled 4 fields',exact=False).wait_for()
    page.click('#review')
    page.wait_for_function("window.opened==='review.html#1:job'")
    print("Embedded form routing passed")
    b.close()
