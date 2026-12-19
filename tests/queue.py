from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
with sync_playwright() as p:
    browser = p.chromium.launch(channel="chrome", headless=True)
    view = browser.new_page(viewport={"width":350, "height":550})
    view.set_default_timeout(2500)
    view.add_init_script("""
      chrome.tabs={query:async()=>[{id:Number(localStorage.tab||2),url:localStorage.active}],
        create:async({url})=>{localStorage.opened=url;return {id:7}},
        update:async id=>{localStorage.tab=id}}
      chrome.storage={local:{
        get:async()=>({jobs:JSON.parse(localStorage.jobs||'[]')}),
        set:async data=>localStorage.jobs=JSON.stringify(data.jobs)
      },session:{
        set:async obj=>{localStorage.tabs=JSON.stringify(obj)},
        get:async()=>JSON.parse(localStorage.tabs||'{}')
      }}
    """)
    view.goto((root/'popup.html').as_uri())
    base='https://jobs.ashbyhq.com/example/12345678-abcd-4321-1234-aabbccddeeff'
    other='https://example.org/job?id=11'
    def open_page(url,queue):
        view.evaluate("""([url,jobs])=>{
          localStorage.active=url
          localStorage.jobs=JSON.stringify(jobs.map(url=>({url,done:false})))
        }""",[url,queue])
        view.reload()
        view.wait_for_selector('#done:enabled')
        assert view.locator('#done').bounding_box()['y']<120
    def jobs():
        return view.evaluate('JSON.parse(localStorage.jobs)')
    open_page(base+'/application?utm_medium=email',[base,other])
    view.click('#done')
    assert jobs()==[dict(url=base,done=True),dict(url=other,done=False)]
    view.reload()
    view.get_by_text('Applied ✓ · Undo').click()
    assert not jobs()[0]['done']
    open_page(base+'/application',[])
    view.click('#done')
    assert jobs()==[dict(url=base+'/application',done=True)]
    open_page('https://example.org/job?id=12',[other])
    view.select_option('#jobTarget',value=other)
    view.click('#done')
    assert jobs()==[dict(url=other,done=True)]
    view.click('#done')
    assert not jobs()[0]['done']
    board='https://job-boards.greenhouse.io/example/jobs/123456'
    tower='https://example.org/jobs/?gh_jid=123456'
    last='https://example.org/job?id=13'
    open_page(base,[other,base,board,tower,last])
    view.click('#done')
    view.click('#next')
    assert view.evaluate('localStorage.opened')==board
    view.evaluate("localStorage.active='https://example.org/thanks'")
    view.reload()
    view.click('#done')
    assert [j['done'] for j in jobs()]==[False,True,True,True,False]
    view.click('#next')
    assert view.evaluate('localStorage.opened')==last
    view.evaluate('localStorage.active=localStorage.opened')
    view.reload()
    view.click('#done')
    view.click('#next')
    assert view.evaluate('localStorage.opened')==other
    view.evaluate('localStorage.active=localStorage.opened')
    view.reload()
    view.click('#done')
    assert view.is_hidden('#next') and all(j['done'] for j in jobs())
    print('Queue matching, redirects, duplicate links, wraparound and completion passed')
    browser.close()
