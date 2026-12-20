import sys
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
K='https://komatsu.jobs/job/Warrendale-Robotics-Intern-PA-15086/1456400100/'
K2='https://komatsu.jobs/job/Warrendale-Robotics-Intern-PA-15086/37510-en_US/'
W='https://recruiting.paylocity.com/Recruiting/Jobs/Details/4734206'
W2='https://recruiting.paylocity.com/Recruiting/Jobs/Apply/4734206'
J='https://job-boards.greenhouse.io/janestreet/jobs/8611307002'
with sync_playwright() as p:
    b=p.chromium.launch(channel="chrome",headless=True); v=b.new_page(viewport={'width':350,'height':700}); v.set_default_timeout(3000)
    v.add_init_script("""
      window.chrome={runtime:{getURL:p=>'x:'+p,openOptionsPage(){}},
      tabs:{query:async()=>[{id:Number(localStorage.tab||2),url:localStorage.active,windowId:1}],
        create:async({url})=>{localStorage.opened=url;return {id:Number(localStorage.tab||2)+1}},
        update:async id=>{localStorage.tab=id;const r=JSON.parse(localStorage.redirect||'{}');localStorage.active=r[localStorage.opened]||localStorage.opened},
        onUpdated:{addListener(){}},onActivated:{addListener(){}}},
      scripting:{executeScript:async()=>[{result:null}]},
      storage:{onChanged:{addListener(){}},local:{get:async()=>({jobs:JSON.parse(localStorage.jobs||'[]')}),
        set:async d=>{if(d.jobs)localStorage.jobs=JSON.stringify(d.jobs)}},
      session:{set:async o=>{localStorage.tabs=JSON.stringify({...JSON.parse(localStorage.tabs||'{}'),...o})},
        get:async()=>JSON.parse(localStorage.tabs||'{}')}}}""")
    v.goto((root/'popup.html').as_uri())
    st=lambda:v.evaluate("()=>jobStatus.textContent")
    def go(url): v.evaluate("u=>localStorage.active=u",url); v.reload(); v.wait_for_timeout(400)
    # Komatsu: queued link K redirects to K2, which an earlier click saved as its own applied job
    v.evaluate("([a,b,c])=>{localStorage.clear();localStorage.active='https://example.org/x';localStorage.jobs=JSON.stringify([{url:a,done:false},{url:c,done:false},{url:b,done:true}])}",[K,K2,J])
    v.evaluate('([a,b])=>localStorage.redirect=JSON.stringify({[a]:b})',[K,K2])
    v.reload(); v.wait_for_timeout(300); v.click('#next'); v.wait_for_timeout(500)  # Chrome follows the redirect to K2
    assert st()=='Job 1 of 3 · Pending', st()
    v.click('#done'); v.wait_for_timeout(300); v.click('#next'); v.wait_for_timeout(300)
    assert v.evaluate("()=>localStorage.opened")==J
    # Whisker: open Details from the queue, then click Apply on the site
    v.evaluate("([a,c])=>{localStorage.clear();localStorage.active='https://example.org/x';localStorage.jobs=JSON.stringify([{url:a,done:false,answers:[{q:'q1',value:'v'}]},{url:c,done:false}])}",[W,J])
    v.reload(); v.wait_for_timeout(300); v.click('#next'); v.wait_for_timeout(300); go(W)
    go(W2)
    assert st()=='Job 1 of 2 · Pending' and v.evaluate("()=>!fillJob.hidden")
    v.click('#done'); v.wait_for_timeout(300)
    assert [(j['url'],j['done']) for j in v.evaluate("()=>JSON.parse(localStorage.jobs)")]==[(W,True),(J,False)]
    print('Redirected and apply-page links stay on their queued job passed')
    b.close()
