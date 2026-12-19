"""Exercise the review UI in Chrome with an offline test form and mocked extension APIs."""
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
with sync_playwright() as p:
    browser = p.chromium.launch(channel="chrome", headless=True)
    fixture = """      <label>Which college did you attend?<input id=school></label>
      <label>Tell us about a project<textarea id=project></textarea></label>
      <fieldset><legend>Choose a shift</legend>
        <label><input type=radio name=shift>Day</label>
        <label><input type=radio name=shift>Night</label>
      </fieldset>
      <div role=group aria-label="Can you travel?">
        <button aria-pressed=false onclick="this.setAttribute('aria-pressed','true')">Yes</button>
        <button aria-pressed=false>No</button>
      </div>
      <label>Other<input id=other></label>
      <label>Signature<input></label><label>AI Policy<input></label>
      <label>Existing<input value="preserve"></label><input type=password>
      <button type=submit onclick="window.sent=true">Submit</button>"""
    view = browser.new_page()
    view.set_default_timeout(3000)
    def route(req):
        file = req.request.url.split('/')[-1]
        if file=='job':
            return req.fulfill(body=fixture+'<script src="/discover.js"></script>',content_type="text/html")
        if file=='review.html':
            html=(root/file).read_text(encoding='utf8').replace('<main>','<iframe src="/job"></iframe><main>')
            return req.fulfill(body=html,content_type='text/html')
        if file in ['discover.js','adaptive.js','review.js','ui.css']:
            return req.fulfill(path=root/file)
        req.abort()
    view.route("**/*",route)
    view.add_init_script("""
      chrome.storage={local:{
        get:async()=>({profile:{school:'Test U'},...JSON.parse(localStorage.answers||'{}')}),
        set:async data=>localStorage.answers=JSON.stringify({...JSON.parse(localStorage.answers||"{}"),...data}),
        remove:async()=>localStorage.removeItem('answers')
      }}
      const execute=async args=>{
        for(let i=0;i<40&&!frames[0]?.discover;i++)await new Promise(r=>setTimeout(r,25))
        return frames[0].discover(args[0])
      }
      chrome.scripting={executeScript:async({args})=>[{documentId:'test',result:await execute(args||[])}]}
      Object.defineProperty(window,'LanguageModel',{value:{availability:async()=>'available',
        create:async()=>({prompt:async()=> 'Sample draft',destroy:()=>{}})}})
    """)
    view.goto("https://example.org/review.html#1")
    app=view.frames[1]
    cards = view.locator('#rows section')
    cards.first.wait_for()
    assert cards.count()==5
    assert cards.first.locator('textarea').input_value()=='Test U'
    cards.nth(1).get_by_label('Ask in chat').check()
    view.click('summary')
    view.fill('#reply','{"Tell us about a project":"Reviewed draft","Other":"Ignore me"}')
    view.click('#preview')
    assert cards.nth(1).locator('textarea').input_value()=='Reviewed draft'
    assert cards.nth(4).locator('textarea').input_value()==''
    cards.nth(1).locator('textarea').fill('')
    view.click('#ai')
    view.get_by_text('AI draft · verify').first.wait_for()
    assert not app.input_value('#school')
    cards.first.get_by_label('Auto-fill this question across sites').check()
    cards.nth(2).locator('select').first.select_option(label='Day')
    cards.nth(3).locator('select').select_option(label='Yes')
    for i in [0,1,2,3,4]:
        cards.nth(i).get_by_label('Fill',exact=True).check()
    cards.nth(1).get_by_label('Remember').check()
    app.fill('#other','already answered')
    view.click('#apply')
    view.locator('#report').get_by_text('4 of 5').wait_for()
    assert app.input_value('#school')=='Test U' and app.input_value('#project')=='Sample draft'
    assert app.input_value('#other')=='already answered' and app.get_by_label('Day').is_checked()
    assert app.locator('button[aria-pressed=true]').count()==1 and not app.evaluate('Boolean(window.sent)')

    assert 'school' in view.evaluate("Object.values(JSON.parse(localStorage.answers).fieldLinks)")
    view.reload()
    view.get_by_text('Remembered',exact=True).wait_for()
    assert cards.nth(1).locator('textarea').input_value()=='Sample draft'
    assert not cards.nth(1).get_by_label('Fill',exact=True).is_checked()
    print('Discovery, draft review, guarded writes and opt-in recall passed')
    browser.close()

