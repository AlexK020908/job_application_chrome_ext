"""Exercise the second pass on unseen forms without network access."""
from pathlib import Path
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
with sync_playwright() as p:
    browser=p.chromium.launch(channel="chrome",headless=True)
    page=browser.new_page()
    page.set_content("""
    <form>
      <div><div class="application-label">Which location are you currently based in?✱</div>
        <div><select id="where" onchange="extra.hidden=false">
        <option value="">Choose</option><option>Berlin, Germany</option><option>New York, USA</option>
        </select></div></div>
      <label hidden id="extra">Personal site or GitHub URL<input id="revealed"></label>
      <label>Github / Portfolio URL<input id="combined"></label>
      <label>Preferred location<select id="prefer"><option value="">Choose</option><option>New York, USA</option></select></label>
      <label>Current location<select id="ambiguous"><option value="">Choose</option><option>New York, USA</option><option>New York, US</option></select></label>
      <label>Your GitHub URL<input id="existing" value="keep"></label>
      <label>Which college?<select id="school"><option value="">Choose</option><option>Example College</option></select></label>
      <label>Your public profile link<input id="learned"></label>
      <label>Agreement to terms<input type=checkbox id="consent"></label>
      <label>Describe your GitHub project<textarea id="essay"></textarea></label>
    </form>""")
    for filename in ['discover.js','adaptive.js']:
        page.add_script_tag(content=(root/filename).read_text(encoding='utf8'))
    count=page.evaluate("""async()=>{
      const profile={city:'New York',state:'New York',country:'United States',location:'New York, New York, United States',
        github:'https://github.com/example',website:'https://example.org',school:'Example College'}
      const f=(await discover()).fields.find(f=>f.q==='Your public profile link')
      const fieldLinks={[adaptive.signature(f)]:'website'}
      chrome.storage={local:{get:async()=>({fieldLinks})}}
      chrome.scripting={executeScript:async({func,args=[]})=>[{result:await func(...args)}]}
      const n=await adaptPage(1,'doc',profile)
      document.querySelector('#learned').value=''
      await adaptPage(1,'doc',{...profile,website:'https://new.example.org'})
      return n
    }""")
    assert count==5, count
    assert page.input_value('#where')=='New York, USA'
    assert page.input_value('#combined')=='https://github.com/example'
    assert page.input_value('#revealed')=='https://example.org'
    assert page.input_value('#school')=='Example College'
    assert page.input_value('#learned')=='https://new.example.org'
    assert page.input_value('#existing')=='keep'
    assert all(not page.input_value('#'+key) for key in ['essay','prefer','ambiguous'])
    assert not page.is_checked('#consent')
    print('Compound labels, choices, conditional fields, profile links and ambiguity checks passed')
    browser.close()
